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

1. `sensors.py` — ingestion mouvement (20 Hz), pouls BLE / simulé, audio salle.
2. `taste.py` — pool de goûts par soirée (affinités `1.0 / 0.7 / 0.4` et artistes exclus).
3. `deezy.py` — ADN musical déterministe des Deezy, profils SQLite persistants, XP, niveaux et accessoires.
4. `timeline.py` — grille rythmique du morceau courant (`bpm`, `first_beat`, `beat_period`, `sections`).
5. `unisson_index.py` — calcul temps réel (4 Hz) de l'indice **Unisson** `U ∈ [0, 100]` (mouvement, synchronie cardiaque entre invités, voix/chorale) + contributions individuelles.
6. `dropout.py` — détection de décrochage (> 1 écart type sous le groupe pendant 20 s en `DEMO_MODE`), expose `is_dropped(guest_id)` et file de rattrapage.
7. `ambiance.py` — bascule `apéro ↔ piste` avec hystérésis et pilotage progressif du volume (`tick.volume`).
8. `party_curve.py` — courbe de soirée (`échauffement → montée → pic → redescente`) corrigée par l'indice Unisson.
9. `player.py` — lecteur serveur calé sur les mesures (±4 % tempo, fondu 8 temps), diffuse `player.cue`.
10. `recommender.py` — sélection du titre suivant : moindre misère (min puis moyenne), bandit contextuel **LinUCB** (6 dimensions) récompensé sur `track.ended`, rattrapage des décrocheurs et dédicaces.
11. `dj_voice.py` — banque ≥ 15 répliques FR et PT (≤ 12 mots, sans répétition consécutive), diffuse `dj.say` + `dj.caption`.
12. `blindtest.py` — Mode Blindé complet (5 manches : Classique, Intro éclair 1/3/5 s, À qui est ce son ?, L'année, Duel + Fredonne-le), validation `rapidfuzz` avec leurres, arbitrage temps serveur sur fenêtre de 1,2 s, réponses des invités simulés.
13. `bonus.py` — interrupteurs `statues`, `dedications`, `veto`, `chorale` + agrégation pour le rapport artiste.
14. `replay.py` — collecte des pics d'Unisson, playlist « Notre soirée », distinctions et persistance JSON.
15. `intents.py` — parseur d'intentions vocales/texte FR & PT (`blindtest`, `skip`, `calmer`, `danser`, `dedicace`, `statues`, `langue`, `replay`, `veto`).
16. `simulator.py` & `recorder.py` — oscillateurs couplés, 5 scénarios YAML, enregistrement et rejeu.
17. `memories.py` — souvenirs de soirée (branché juste après `replay.py`) : inscrit chaque invité réel à la soirée sous un `night_id` stable, diffuse et compte les réactions emoji, lance le « moment photo » (pic d'Unisson ≥ 75 tenu 3 s, ou commande Console `photo.prompt`), sauvegarde le bilan chaque minute et à l'arrêt.

Persistance des souvenirs : `memories_db.py` (tables `night`, `nightattendance`, `spacecard`, `cardreaction`, `profileextra`, créées au démarrage sans migration) et photos dans `data/media/photos/` (hors git). Routes REST dans `routes_memories.py` : `GET /api/deezy/{id}/feed`, `GET /api/nights/{id}`, `POST /api/parties/{code}/photos` (JPEG, PNG ou WebP brut, 6 Mo au plus), `POST /api/cards`, `PATCH`/`DELETE /api/cards/{id}`, `POST /api/cards/{id}/reactions`, `PUT /api/deezy/{id}/stickers`. Pas de comptes : l'identité est le `deezyId` gardé par le téléphone ; écrire dans une soirée exige d'y avoir participé.

## Écrans front-end (`apps/web/src/app/`)

| Route | Thème | Rôle |
| --- | --- | --- |
| `/` | Sombre | Accueil, création de soirée, lien Mon Deezy |
| `/stage/[code]` | Sombre | Scène 3D R3F (60 i/s, 8 Deezy, garde FPS → repli 2D), sous-titres DJ teal, plateau Blindé, Statues, Dédicaces, courbe compacte |
| `/join/[code]` | Sombre | Télécommande à une main : onboarding 20 s, Deezy 3D solo, capteurs, push-to-talk + texte, buzzer Blindé + VAD |
| `/console/[code]` | Sombre | Régie : scénarios, courbe de soirée, lecteur, adaptateurs actifs, interrupteurs bonus, logs |
| `/radio/[code]` | Sombre | Radio Deezy synchronisée (`startAtServerTs`), réactions emoji |
| `/replay/[id]` | Clair | My Deezer Night : carte Story 9:16 PNG (`html-to-image`), top 5 moments, distinctions, playlist Deezer |
| `/deezy`, `/u/[id]` | Sombre | Profil : Deezy et stickers, titre en écoute, RÉCENT (soirées, favoris), SPACE (photos, titres, mots), réglages du Deezy |
| `/night/[id]` | Sombre | Page d'une soirée : participants, titres écoutés, Space commun, invitation |
| `/night/[id]/wrapped` | Sombre | Wrapped de la soirée en stories, carte 9:16 et playlist Deezer |
| `/deezy/feed` | Sombre | Fil des moments (cartes empilées Titre / Le mot / Photo, roue de réactions) |
| `/deezy/friends`, `/deezy/nights` | Sombre | Amis croisés en soirée, historique des soirées |
| `/artist-report/[trackId]` | Clair | Rapport Artiste : courbe d'Unisson agrégée, pic, vetos |
