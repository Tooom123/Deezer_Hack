# Architecture Deezy

Deezy est un monorepo réunissant un back-end temps réel Python/FastAPI (`apps/api`) et un front-end Next.js 15 / React Three Fiber (`apps/web`), exposés derrière un proxy unique (`scripts/edge-proxy.mjs` sur `:8080`).

## Vue d'ensemble

```
Téléphones (/join/[code]) ─┐
Scène 3D/2D (/stage/[code])├──▶ Edge Proxy (:8080) ──▶ FastAPI (:8000, REST + WS)
Console (/console/[code])  │                       └──▶ Next.js (:3000, SSR + CSR)
Radio (/radio/[code])     ─┘
```

- **Enveloppe WebSocket unique** : `{ v: 1, type, ts, data }` en camelCase.
- **Source de vérité du protocole** : `apps/api/deezy_api/protocol.py` → `packages/protocol/schema.json` → `apps/web/src/protocol/messages.ts` (`make gen-protocol`).
- **Horloge métier temps serveur** : synchronisation NTP légère (8 pings, médiane des 4 meilleurs RTT, rafraîchie toutes les 30 s).
- **Même chemin d'ingestion** : téléphones réels, invités simulés (`simulator.py`) et sessions rejouées (`recorder.py`) passent tous par `Party.dispatch`.

## Services back-end (`apps/api/deezy_api/services/`)

Les services sont branchés dans un ordre déterministe par `wiring.py` :

1. `sensors.py` — ingestion mouvement (20 Hz) et audio salle (le pouls n'est plus utilisé).
2. `taste.py` — pool de goûts : **favoris du compte Deezer de la Scène** (GraphQL), repli suggestions ; extraction d'artistes d'une phrase (LLM ou règles).
3. `deezy.py` — ADN musical déterministe des Deezy, profils SQLite persistants, XP, niveaux et accessoires.
4. `timeline.py` — grille rythmique du morceau courant (`bpm`, `first_beat`, `beat_period`, `sections`).
5. `unisson_index.py` — calcul temps réel (4 Hz) de l'indice **Unisson** `U ∈ [0, 100]` (mouvement de groupe 0,6, mouvement en rythme 0,3, voix/chorale 0,1) + contributions individuelles.
6. `dropout.py` — détection de décrochage (> 1 écart type sous le groupe pendant 20 s en `DEMO_MODE`), expose `is_dropped(guest_id)` et file de rattrapage.
7. `ambiance.py` — bascule `apéro ↔ piste` avec hystérésis et pilotage progressif du volume (`tick.volume`).
8. `party_curve.py` — courbe de soirée (`échauffement → montée → pic → redescente`) corrigée par l'indice Unisson.
9. `player.py` — lecteur serveur : titres complets avec `PLAYER=sdk`, transitions en fondu, départ en cours de titre (`offset_ms`), **jamais de coupure par un invité** (`request_next` : le suivant arrive à la fin du titre), titres bannis des recommandations Deezer écartés.
10. `recommender.py` — sélection du titre suivant : moindre misère (min puis moyenne), **le Flair** (bandit contextuel LinUCB) récompensé sur `track.ended`, annoncé par le DJ, rattrapage des décrocheurs et dédicaces.
11. `dj_voice.py` + `dj_lines.py` + `dj_takes.py` — voix du DJ : répliques style club (`dj_lines`), énergie liée à l'ambiance (plancher 0,7), chaîne ElevenLabs → Gradium → navigateur, meilleure prise sur N et cache des prises pré-générées ; diffuse `dj.say` (+ `audioUrl`) et `dj.caption`.
12. `blindtest.py` — Mode Blindé : avec le lecteur SDK, manches classiques au cœur du titre (35 %), intro éclair réellement coupée (1 s → 3 s → 5 s), chrono lancé quand le titre est audible ; (5 manches : Classique, Intro éclair 1/3/5 s, À qui est ce son ?, L'année, Duel + Fredonne-le), validation `rapidfuzz` avec leurres, arbitrage temps serveur sur fenêtre de 1,2 s, réponses des invités simulés.
13. `bonus.py` — interrupteurs `statues`, `dedications`, `veto`, `chorale` + agrégation pour le rapport artiste.
14. `replay.py` + `deezer_playlist.py` — pics d'unisson, **top 3 des genres**, **podium des plus impliqués**, distinctions, playlist « Notre soirée » enregistrée sur Deezer ; persistance JSON.
15. `intents.py` — parseur d'intentions vocales/texte FR & PT (`blindtest`, `skip`, `calmer`, `danser`, `dedicace`, `statues`, `langue`, `replay`, `veto`).
16. `simulator.py` & `recorder.py` — oscillateurs couplés, 5 scénarios YAML, enregistrement et rejeu.
17. `voice_input.py` — bouton « parler au DJ » et buzzer : `voice.audio` → Gradium ASR (file de 3 sessions) → `intent.text` / `game.answer`.

Hors `services/` : `deezer_auth.py` (connexion PKCE, relais Pipe / CDN, sessions persistées), `adapters/elevenlabs.py`, `adapters/gradium.py`, `adapters/llm.py`.

## Écrans front-end (`apps/web/src/app/`)

| Route | Thème | Rôle |
| --- | --- | --- |
| `/stage/[code]` | Sombre | Scène (à ouvrir sur `http://localhost:3000`) : bouton « Connecter Deezer », Scène 3D R3F (60 i/s, 8 Deezy, garde FPS → repli 2D), sous-titres DJ teal, plateau Blindé, Statues, Dédicaces, courbe compacte |
| `/` | Sombre | Accueil : code à 4 chiffres (curseur prêt, collage, entrée automatique) |
| `/join/[code]` | Sombre | Télécommande : onboarding en 3 étapes (prénom → Deezy → capteurs), push-to-talk Gradium, buzzer vocal Blindé |
| `/console/[code]` | Sombre | Régie : scénarios, courbe de soirée, lecteur, adaptateurs actifs, interrupteurs bonus, logs |
| `/radio/[code]` | Sombre | Radio Deezy synchronisée (`startAtServerTs`), réactions emoji |
| `/replay/[id]` | Clair | My Deezer Night : story « Wrapped » 9:16 (PNG 1080×1920) avec genres et podium, top 5 moments, distinctions, playlist (enregistrable sur Deezer) |
| `/deezy` | Clair | Mon Deezy : profil persistant, 3D, XP, niveau, accessoires |
| `/artist-report/[trackId]` | Clair | Rapport Artiste : courbe d'Unisson agrégée, pic, vetos |
