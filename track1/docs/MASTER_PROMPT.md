> **Document historique** : cahier des charges d'origine de Deezy (avant le hackathon). L'état réel est dans [../CLAUDE.md](../CLAUDE.md) §0 et [INTEGRATIONS.md](INTEGRATIONS.md) ; en cas d'écart, ce sont eux qui font foi (pas de pouls, voix hybride ElevenLabs + Gradium, goûts via Deezer…).

# MASTER PROMPT — Deezy (Hackathon Deezer × Unaite × Gradium)

> Colle ce prompt tel quel dans ton agent de code (Claude Code recommandé), à la racine d'un repo vide.
> Objectif de la nuit : un **produit fini, carré, responsive**, qui tourne de bout en bout **sans aucune clé API** (versions factices propres), avec toutes les features présentes au moins en version de base. Demain, l'équipe ne fait que brancher les vraies intégrations, polir le design et répéter la démo.

---

## 0. Ton rôle et tes règles de travail

Tu es lead engineer et product designer d'une équipe de hackathon. Tu construis **Deezy**, une app que Deezer pourrait réellement intégrer. Tu travailles en autonomie, par étapes, et tu ne t'arrêtes pas à « ça compile » : chaque étape doit être **utilisable, testée et belle**.

Règles non négociables :

1. **Design : invoque le skill `frontend-designer` avant d'écrire la moindre ligne d'UI**, et suis ses règles pour toute l'interface. La section 9 (charte Deezer + brief) est l'entrée que tu lui donnes. Si une règle du skill entre en conflit avec ce prompt, la charte Deezer de la section 9 l'emporte sur les couleurs et l'identité, et le skill l'emporte sur tout le reste (composition, typographie, mouvement, qualité).
2. **Tout tourne sans clé.** Chaque intégration externe (Gradium, LLM, lecteur Deezer complet, capteurs) passe par une interface avec **une implémentation factice réaliste** et une implémentation réelle (squelette prêt à brancher). Le choix se fait par variable d'environnement. L'API publique Deezer (api.deezer.com) ne demande pas de clé : branche-la **en vrai dès ce soir**, avec des données de secours en cache local si le réseau tombe.
3. **Pas de faux-semblant visible.** Pas de lorem ipsum ni de « TODO » à l'écran. Les données factices sont crédibles : vrais artistes Deezer, vrais extraits, prénoms réalistes. Le mode factice est signalé discrètement dans la Console seulement.
4. **Qualité produit** : états vides, de chargement et d'erreur soignés sur chaque écran. Responsive du téléphone (360 px) à la TV (1920 px et plus). Accessibilité de base (contrastes AA, focus visibles, `prefers-reduced-motion` respecté, textes alternatifs). 60 images/s sur la Scène.
5. **Travaille par jalons (section 13).** À la fin de chaque jalon : tests verts, lint propre, commit Git avec un message clair, et un court résumé de ce qui marche et de ce qui reste.
6. **Crée un `CLAUDE.md`** à la racine dès le début : résumé du projet, commandes, architecture, conventions, et lien vers ce prompt (copie-le dans `docs/MASTER_PROMPT.md`). Tiens-le à jour.
7. En cas de doute sur une API externe (Gradium, SDK Deezer des kits), **n'invente pas** : code l'interface, l'adaptateur factice, et un adaptateur réel avec des `NotImplementedError` explicites qui citent la doc à lire. Note-le dans `docs/INTEGRATIONS.md`.

---

## 1. Le produit en une phrase

**Deezy est un DJ de soirée vocal qui écoute la salle** : il mesure à quel point les invités vibrent ensemble (mouvement, pouls, voix), choisit la suite avec les goûts de tous, se pilote en disant « Hé Deezy », et donne à chaque invité un **Deezy**, un petit avatar 3D qui vit avec sa musique et danse avec les autres sur la Scène.

Le nom de la mesure reste **l'indice Unisson** : « vos Deezy dansent à l'unisson ».

Fil rouge du pitch : **100 % de vrais artistes, mixés et animés par une IA**, l'inverse de la musique générée que Deezer combat. Plus de lien social, plus de contrôle. Marchés France et Brésil (interface et DJ en français, bascule en portugais).

Principe scientifique à respecter dans les textes et le code : **on ne prétend jamais que le cœur se cale sur le tempo.** On mesure si les corps réagissent *au même moment* (synchronie entre invités).

---

## 2. Les surfaces (routes) et ce qu'elles font

| Route | Appareil | Rôle |
|---|---|---|
| `/` | tous | Accueil : créer une soirée, rejoindre par code, accès à « Mon Deezy » |
| `/stage/[code]` | TV / laptop | **La Scène** : les Deezy qui dansent en 3D, l'indice Unisson géant, le titre en cours, la courbe de soirée, les sous-titres du DJ, le QR code pour rejoindre, les overlays des modes (blind test, statues, dédicace) |
| `/join/[code]` | téléphone | **La Télécommande invité** : onboarding (prénom, goûts à la voix, création du Deezy), consentement capteurs, appairage cardio, bouton « parler au DJ » (push-to-talk), buzzer du blind test, jokers veto, dédicaces, son Deezy en direct |
| `/console/[code]` | laptop | **Console DJ / régie** : interrupteurs de features, simulateur d'invités et scénarios, état du système (capteurs, latence WebSocket, quotas, adaptateurs actifs), forçage du mode et du titre, journal des événements, enregistrement et rejeu de session |
| `/radio/[code]` | tous | **Radio Deezy** : écoute synchronisée à distance, Deezy de chacun, réactions emoji |
| `/replay/[id]` | tous | **My Deezer Night** : replay partageable, carte au format story 9:16 |
| `/deezy` | tous | **Mon Deezy** : profil, ADN musical, niveau, accessoires, personnalisation |

Navigation et transitions entre écrans soignées. La Scène est pensée pour être lue à 4 mètres.

---

## 3. Architecture

Monorepo :

```
deezy/
  apps/
    web/            # Next.js 15 (App Router) + TypeScript strict + Tailwind + React Three Fiber
    api/            # FastAPI (Python 3.11+), WebSocket, signal, reco, voix, jeux
  packages/
    protocol/       # Schémas des messages : source de vérité en Pydantic (api), JSON Schema exporté,
                    # types TS générés (script `pnpm gen:protocol`)
  data/
    cache/          # cache catalogue Deezer + caractéristiques audio précalculées (JSON/Parquet)
    sessions/       # sessions enregistrées (pour le rejeu)
  docs/             # MASTER_PROMPT.md, ARCHITECTURE.md, INTEGRATIONS.md, DEMO.md, DESIGN.md
  Makefile          # make dev | make test | make precompute | make tunnel
  .env.example
```

**Front (`apps/web`)** : Next.js App Router, TypeScript strict, Tailwind (tokens de la section 9), `@react-three/fiber`, `@react-three/drei`, `@react-three/postprocessing` (léger), Zustand pour l'état temps réel, Framer Motion pour l'UI 2D, `qrcode.react`, `@ricky0123/vad-web` (Silero VAD dans le navigateur), `html-to-image` pour la carte story. Installable comme une app (manifest + service worker minimal) pour la Télécommande.

**Back (`apps/api`)** : FastAPI + uvicorn, WebSocket natif, Pydantic v2, `numpy`, `scipy`, `librosa` (précalcul audio), `rapidfuzz`, `httpx` (Deezer), SQLite via SQLModel (Deezy, replays, sessions). Bus d'événements interne asyncio (pub/sub) entre services. Une boucle de **tick à 4 Hz** par soirée calcule et diffuse l'état.

**Services back** (un module chacun, testés unitairement) :
`session` · `clock` (synchro horloges) · `sensors` (ingestion) · `signal` (traitement) · `unisson_index` · `taste` (goûts) · `catalog` (adaptateur Deezer) · `audio_features` · `recommender` (bandit + règles) · `party_curve` · `ambiance` · `dropout` · `dj_voice` (texte du DJ + TTS) · `intents` (mot d'activation + routage) · `blindtest` · `games` (statues, veto, dédicaces) · `radio_sync` · `replay` · `deezy` · `simulator` · `recorder` (enregistrement et rejeu).

**HTTPS obligatoire sur téléphone** (capteurs de mouvement, micro, Web Bluetooth) : fournis `make tunnel` (cloudflared, URL publique HTTPS) et une option mkcert pour le réseau local. Le QR code de la Scène affiche toujours l'URL joignable.

---

## 4. Le protocole temps réel

Un seul WebSocket par client : `wss://…/ws/[code]?role=stage|guest|console|radio&guestId=…`. Messages JSON `{ "v": 1, "type": "...", "ts": <ms serveur>, "data": {...} }`, validés des deux côtés.

Client vers serveur (exemples) : `hello`, `clock.ping`, `sensor.motion` (lots de 5 Hz contenant des échantillons à 20 Hz), `sensor.hr` (bpm + intervalles RR), `voice.vad` (début et fin de parole, horodatés dans l'horloge serveur), `voice.audio` (morceaux audio pour la transcription quand le push-to-talk est actif), `intent.text` (repli texte), `taste.submit`, `deezy.update`, `game.buzz`, `veto.use`, `reaction.emoji`.

Serveur vers clients : `state.snapshot` (à la connexion), `state.tick` (4 Hz : indice global et par invité, mode, position de lecture), `player.load` / `player.play` (avec `startAtServerTs`), `dj.say` (texte + audio ou instruction TTS + durée, pour le ducking), `dj.caption`, `mode.change`, `game.*`, `guest.joined/left`, `dropout.alert`, `replay.ready`.

Synchronisation des horloges : 8 pings façon NTP à la connexion puis toutes les 30 s ; on garde la médiane des décalages des 4 pings au plus court aller-retour. Toute horodatation métier se fait en temps serveur.

---

## 5. Intégrations (adaptateurs)

Chaque adaptateur a une interface, une version factice (`mock`) et une version réelle (`real`). Choix par `.env` : `CATALOG=deezer_public|fixtures`, `PLAYER=preview|sdk`, `TTS=gradium|browser`, `STT=gradium|browser|text`, `LLM=anthropic|openai|mistral|rules`, `HR=ble|sim`, `MOTION=device|sim`.

- **Catalogue Deezer (réel dès ce soir)** : `GET /search/artist`, `/artist/{id}/related`, `/artist/{id}/top?limit=…`, `/track/{id}` (champs `bpm`, `gain`, `preview`, `release_date`), `/chart`. Appels **depuis le back** (pas de CORS côté navigateur). Les URL d'extraits expirent : on rafraîchit via `/track/{id}` avant lecture. Proxy back `/api/audio/preview/{trackId}` avec cache disque, pour pouvoir analyser l'audio et l'utiliser dans WebAudio. `bpm` vaut souvent 0 : repli sur librosa.
- **Lecteur** : `preview` (extraits de 30 s, WebAudio, fondus calés sur le temps) par défaut ; `sdk` = squelette pour le SDK des kits (lecture complète), à brancher demain.
- **Gradium** (voix du DJ, transcription, mot-clé boosté « Deezy », fin de tour sémantique, alternance FR/EN dans une phrase, portugais) : adaptateur réel en squelette à partir de la doc officielle (lire https://gradium.ai/llm.txt et la doc développeur ; ne rien inventer). Versions factices : TTS = `speechSynthesis` du navigateur avec une voix française énergique ; STT = Web Speech API si disponible, sinon saisie texte.
- **LLM** (routage des commandes, répliques du DJ, validation des cas limites du blind test, récit du replay) : interface `complete_json(schema, prompt)`. Version factice `rules` : regex et gabarits de phrases variés (au moins 15 gabarits par type d'événement), suffisants pour toute la démo.
- **Pouls** : Web Bluetooth, service standard Heart Rate `0x180D`, caractéristique `0x2A37` (lire le drapeau de format uint8/uint16 et les intervalles RR en 1/1024 s). Disponible sur Chrome Android et desktop, **pas sur iOS Safari** : le dire clairement dans l'UI et proposer le simulateur. Niveaux A (ceinture) et B (montre qui diffuse son pouls) seulement ; le reste est hors périmètre.
- **Mouvement** : `DeviceMotionEvent` (sur iOS, `requestPermission()` après un geste de l'utilisateur), échantillonné à 20 Hz côté client.

---

## 6. Le cœur : l'indice Unisson

Calcul côté back (module `signal` + `unisson_index`), testé avec des signaux synthétiques.

**Mouvement (poids 0,55)** — le plus solide.
- Par invité : norme de l'accélération sans la gravité (passe-haut si seule `accelerationIncludingGravity` existe), enveloppe lissée.
- Énergie individuelle = RMS sur 4 s, normalisée par la ligne de base de l'invité.
- Calage sur le temps = cohérence de phase (PLV) entre les pics de mouvement et la grille de temps du titre (`beat_times` issus de l'analyse audio).
- Synchronie de groupe = moyenne des corrélations deux à deux des enveloppes sur une fenêtre glissante de 8 s, avec un décalage toléré de ±250 ms.
- M = 0,6 × synchronie de groupe + 0,4 × PLV moyen.

**Pouls (poids 0,30)**.
- Rééchantillonnage à 1 Hz, écart à la ligne de base de chacun (médiane glissante sur 60 s), puis z-score.
- Corrélation de Pearson deux à deux sur une fenêtre glissante de 25 s, moyennée par transformée de Fisher.
- H = moyenne ramenée à [0, 1]. Pendant les 25 premières secondes, H est « en chauffe » et son poids est redistribué.

**Voix de la salle (poids 0,15, bonus)**.
- Niveau sonore et part de parole sur le micro de la Scène ; détection des chants en chœur et des cris (énergie + VAD + mots-clés du refrain si la transcription est disponible).

**Indice** U = combinaison pondérée **renormalisée selon les signaux disponibles**, lissée (moyenne mobile exponentielle, τ = 3 s), affichée de 0 à 100. Un indice par invité (contribution à la synchronie) sert aux Deezy et à la détection de décrochage. Exposer aussi les sous-scores (M, H, V) dans la Console.

---

## 7. Les features (toutes présentes ce soir, au moins en version de base)

**Indispensables**

1. **DJ synchronie** — le morceau suivant maximise l'indice sans sacrifier personne.
   - Pool de goûts : chaque invité donne 3 artistes aimés et 1 détesté (à la voix, avec repli texte et chips cliquables). On étend avec les artistes similaires et leurs tops. Affinité par invité : artiste aimé 1,0 ; similaire 0,7 ; même genre 0,4 ; artiste détesté = exclu.
   - Score de groupe = **minimum** des affinités (règle de la « moindre misère »), départage par la moyenne.
   - Caractéristiques par titre (précalculées par `make precompute`, cache) : BPM, gain, énergie, nombre de frontières de sections, grille de temps, répétitions (matrice d'auto-similarité).
   - Bandit contextuel **LinUCB** qui prédit l'indice du titre suivant, avec des a priori tirés de la littérature (tempos rapides, frontières de sections et répétitions augmentent la synchronie). Récompense = indice moyen mesuré pendant le titre.
   - Score final = α · indice prédit + β · affinité minimale − γ · |énergie − énergie cible de la courbe| − pénalité de répétition + bonus de dédicace ou de rattrapage.
   - Le DJ commente (« vous êtes à l'unisson depuis le refrain »).
2. **Mode Blindé (blind test)** — « Hé Deezy, lance un blind test ».
   - Qui a répondu en premier : VAD Silero sur chaque téléphone, horodatage en temps serveur ; **le premier qui donne une réponse juste gagne**.
   - Validation : mots-clés injectés (titre, artiste, leurres), correspondance approximative rapidfuzz, LLM ou règles pour les cas limites. Buzzer tactile en repli.
   - Manches : Classique, Intro éclair (1, 3, 5 s), À qui est ce son ?, L'année, Duel.
   - Points : 100 + bonus de vitesse décroissant sur 10 s ; série de 3 = ×1,5 ; vol si un joueur rate un titre de ses favoris ; −20 par mauvaise réponse.
   - Overlay plateau télé sur la Scène, scores animés, le DJ chambre les joueurs à partir de leurs goûts.
3. **Mode ambiance** — passage automatique apéro ↔ piste selon le bruit de conversation, la part de parole et le mouvement moyen. Volume, énergie et choix des titres s'adaptent. Changement annoncé par le DJ.
4. **Courbe de soirée et transitions** — courbe planifiée (échauffement, montée, pic, redescente) qui fixe l'énergie cible, corrigée en direct par l'indice. Transitions calées sur le temps et les fins de phrase : tempo ajusté de ±4 % au maximum et fondu sur 8 ou 16 temps (avec les extraits : fondus courts entre extraits). Visualisée dans la Console et en petit sur la Scène.
5. **Replay « My Deezer Night »** — courbe de l'indice sur toute la soirée, les 5 moments les plus synchronisés, le titre le plus chanté, le vainqueur du blind test, l'invité le plus dans le rythme, récap vocal du DJ, carte story 9:16 téléchargeable, playlist « Notre soirée » (adaptateur : sauvegarde Deezer réelle si les kits le permettent, sinon lien de partage).
6. **Qui décroche** — mouvement et pouls d'un invité sous le groupe (plus d'un écart type en dessous) pendant plus de 2 titres (20 s en mode démo) : le titre suivant est choisi dans ses goûts, le DJ le dit (« celui-là, c'est pour Inès »), et son Deezy pâlit puis se rallume quand il revient.

**Bonus (présents en version de base, derrière des interrupteurs)** : Statues musicales (l'accéléromètre repère qui bouge encore) · Dédicaces vocales façon radio · Veto démocratique (2 jokers par invité, un « next » demande plusieurs voix) · La chorale (bonus quand la salle chante en chœur, moment gardé pour le replay) · Manche « Fredonne-le » · Soirée bilingue FR/PT · Rapport pour les artistes (courbe de synchronie d'un public sur un titre, page simple).

**Mot d'activation « Hé Deezy »** : transcription continue du micro de la Scène avec « Deezy » en mot-clé boosté, puis routage de la commande par LLM (schéma JSON : `blindtest`, `skip`, `calmer`, `danser`, `dedicace{to}`, `statues`, `langue{fr|pt}`, `replay`…). **Le push-to-talk sur le téléphone est le chemin fiable de la démo** ; le mot d'activation est un plus. Prévoir un emplacement pour openWakeWord plus tard.

**Voix du DJ** : persona « animateur de soirée énergique, chaleureux, un peu taquin ». Répliques courtes (12 mots maximum), jamais deux fois la même d'affilée. La musique baisse pendant qu'il parle (ducking WebAudio −10 dB, 150 ms) ; il peut être interrompu ; sous-titres sur la Scène.

---

## 8. Les Deezy (3D, React Three Fiber)

Les Deezy sont la signature visuelle de Deezy : **ils rendent la synchronie visible sans graphique.**

**Création et ADN musical**
- Créé à l'onboarding en 20 s : prénom, quelques choix rapides (forme du corps parmi 3 silhouettes, une couleur dominante), le reste vient des goûts.
- ADN déterministe (graine = guestId + goûts) : palette tirée des genres écoutés (mappée sur les couleurs secondaires de la charte), silhouette (rondeur, taille, rebond) tirée de l'énergie moyenne des titres aimés, « signature de danse » (préférences de mouvements).
- Évolution : XP par soirée (temps passé synchro, chorale, blind test), niveaux, accessoires débloqués (couronne pour le vainqueur du blind test, casque pour « le plus dans le rythme », lunettes pour la meilleure dédicace…). Persistance en SQLite + `localStorage`.

**Rendu**
- Personnages **procéduraux** construits à partir de formes arrondies inspirées des « beats » du logo cœur Deezer (capsules, blobs doux), matériau doux et brillant (toon ou physique léger), grands yeux expressifs qui clignent, pas d'asset externe obligatoire.
- Bibliothèque de mouvements procéduraux : rebond, balancement, bras en l'air, tourne, saut, headbang doux, assis (décroché). Tous pilotés par une **horloge de temps** partagée : phase = (t − premier temps) / durée d'un temps, issue de la grille de temps du titre en cours.

**La règle qui fait la démo**
- Indice de groupe élevé : tous les Deezy font **le même mouvement, sur la même phase**. C'est une chorégraphie de groupe, la Scène s'illumine, les lumières pulsent sur le temps.
- Indice faible : chaque Deezy danse à sa manière, avec un décalage de phase proportionnel à (1 − synchronie de l'invité).
- Invité qui décroche : son Deezy ralentit, se désature, finit par s'asseoir ; il se relève quand l'invité revient.
- Le Deezy d'un invité suit son énergie de mouvement en direct.

**Scène**
- Une piste circulaire, les Deezy en arc de cercle face caméra, une caméra qui orbite doucement, des projecteurs instanciés calés sur le temps, un bloom léger. Le prénom de chacun flotte sous son Deezy.
- Performance : 60 images/s sur un laptop avec 8 Deezy, 30 images/s sur téléphone (niveau de détail réduit), chargement différé du canvas. **Repli 2D automatique** si WebGL est indisponible ou trop lent.
- Sur la Télécommande, l'invité voit son propre Deezy danser en direct.

**Radio Deezy** : la playlist de groupe issue des goûts des Deezy présents, diffusée sur `/radio/[code]`. Lecture synchronisée par `startAtServerTs` et correction de dérive (`playbackRate` ±2 % si l'écart dépasse 80 ms). Les auditeurs à distance ont leur Deezy sur la Scène, dans un cercle « en ligne ».

---

## 9. Charte et direction artistique (entrée du skill `frontend-designer`)

Produit **« imaginé pour Deezer »** : il doit avoir l'air d'une fonctionnalité Deezer crédible, pas d'un projet de hackathon.

- Identité Deezer 2023 (studio Koto) : logo cœur qui bat, système graphique construit sur les **« beats »**, les formes arrondies qui composent le cœur ; personnalité **bold, fresh, quirky** ; **Deezer Purple** au centre, entouré de couleurs secondaires vives et contrastées, avec du noir et du blanc.
- **Deezer Purple : `#A238FF`. À vérifier sur https://deezerbrand.com** avant de figer les tokens. Les couleurs secondaires sont à reprendre depuis le site de la marque ; en attendant, dérive une palette vive cohérente et documente-la dans `docs/DESIGN.md`.
- Typographie : la police officielle Deezer Sans n'est pas distribuée publiquement. Choisis une police de remplacement libre aux formes arrondies et géométriques, cohérente avec les « beats », et isole-la dans un token pour la remplacer facilement.
- Logo : n'utilise pas, ne redessine pas et ne modifie pas le logo Deezer. Signature texte : « Deezy — imaginé pour Deezer ».
- Thème sombre par défaut (soirée), thème clair pour Replay et Mon Deezy.
- Le mouvement fait partie de la marque : pulsations calées sur le temps, transitions élastiques mais courtes, et toujours une alternative quand `prefers-reduced-motion` est actif.
- La Scène se lit à 4 m (indice en très grand, typographie énorme, peu d'éléments). La Télécommande s'utilise d'une main, dans le noir, en dansant (grandes zones tactiles, contrastes forts, retour haptique `navigator.vibrate` quand c'est possible).
- Tokens (couleurs, typographie, rayons, ombres, durées) dans un seul fichier, exposés à Tailwind et à la 3D (couleurs des Deezy et des lumières).

---

## 10. Simulateur d'invités, enregistrement et rejeu

Indispensable pour développer cette nuit et pour la démo de secours.

- La Console peut ajouter de 1 à 8 invités simulés, chacun avec un prénom, des goûts, un Deezy, et des flux de mouvement, de pouls et de voix générés.
- **Scénarios scriptés** (fichiers YAML dans `apps/api/scenarios/`) : `refrain_synchro` (convergence sur le refrain), `ines_decroche`, `apero_vers_piste`, `blindtest_4_joueurs`, `chorale`. Chaque scénario se lance en un clic et pilote toute l'app comme de vrais téléphones.
- Les invités réels et simulés peuvent coexister.
- `recorder` enregistre toute session (messages entrants horodatés) dans `data/sessions/` ; la Console peut rejouer une session à vitesse réelle ou accélérée.

---

## 11. Données et précalcul

- `make precompute` : à partir d'une liste de graines (≈ 40 artistes variés FR, BR, international, tous genres), récupère via l'API publique Deezer les artistes similaires et les tops (≈ 600 titres), télécharge les extraits, calcule avec librosa la grille de temps, le BPM, l'énergie, les frontières de sections et les répétitions, puis enregistre le tout dans `data/cache/`.
- L'app fonctionne hors ligne avec ce cache (repli si le réseau tombe en démo).
- Aucune donnée de santé stockée : le pouls n'est gardé en mémoire que pendant la soirée, seuls les indices agrégés vont dans le replay. Écran de consentement explicite avant l'activation des capteurs.

---

## 12. Qualité, tests et confort de développement

- `make dev` lance le front et le back avec rechargement à chaud ; `make test` lance pytest (signal, indice, reco, scores du blind test, synchro des horloges) + vitest (utilitaires front) + un test Playwright de bout en bout (créer une soirée → 3 invités simulés → l'indice monte → blind test → replay).
- Typage strict des deux côtés, lint (ruff, eslint), formatage (black ou ruff format, prettier).
- Journaux structurés côté back ; écran « État du système » dans la Console.
- Interrupteurs de features modifiables à chaud depuis la Console.
- `docs/DEMO.md` : le scénario de démo de 5 min pas à pas, avec les replis prévus (scénario simulé, session enregistrée).

---

## 13. Ordre de construction de la nuit (jalons)

Chaque jalon se termine par des tests verts, un commit et un court bilan. Ne passe pas au suivant tant que le précédent n'est pas propre.

1. **Squelette** : monorepo, `CLAUDE.md`, Makefile, `.env.example`, protocole, WebSocket, synchro des horloges, routes vides mais stylées, tokens de design (après avoir invoqué `frontend-designer`).
2. **Session et Télécommande** : créer et rejoindre une soirée par QR code, onboarding (prénom, goûts en texte et chips, création du Deezy), capteurs mouvement et pouls (réels et simulés), consentement.
3. **Simulateur et indice Unisson** : invités simulés et scénarios, calcul de l'indice complet, affichage en direct sur la Scène et dans la Console.
4. **Catalogue et lecture** : API publique Deezer, précalcul, lecteur d'extraits avec fondus calés sur le temps, ducking.
5. **Deezy 3D** : personnages procéduraux, bibliothèque de mouvements, règle de chorégraphie selon la synchronie, décrochage, scène, repli 2D.
6. **DJ synchronie** : pool de goûts, moindre misère, LinUCB avec a priori, courbe de soirée, mode ambiance, qui décroche.
7. **Voix et commandes** : DJ (TTS factice dans le navigateur, squelette Gradium), sous-titres, push-to-talk, routage des intentions (règles + squelette LLM), mot d'activation.
8. **Blindé** : VAD par téléphone, arbitrage du premier, validation, les 5 manches, overlay plateau télé.
9. **Replay, Radio Deezy, Mon Deezy** : page replay et carte story, radio synchronisée, profil, XP et accessoires.
10. **Bonus** derrière interrupteurs, puis **passe de finition** : responsive sur 360 / 768 / 1280 / 1920 px, états vides, chargement et erreur, accessibilité, performance 3D, test de bout en bout.

À la fin : `docs/ARCHITECTURE.md` à jour, `docs/INTEGRATIONS.md` (ce qui est réel, ce qui est factice, comment brancher Gradium, le LLM et le SDK Deezer demain), et une liste courte des points à polir demain.

---

## 14. Définition de « fini » pour ce soir

- Sur un laptop, `make dev`, ouvrir la Scène, lancer le scénario `refrain_synchro` : les Deezy passent d'une danse désordonnée à une chorégraphie commune, l'indice monte, le DJ le dit, le titre suivant est choisi et enchaîné proprement.
- Un vrai téléphone rejoint par QR code (via `make tunnel`), crée son Deezy, l'accéléromètre fait bouger son Deezy sur la Scène.
- « Lance un blind test » par push-to-talk ou saisie texte : une partie complète se joue avec des invités simulés et un réel.
- Le replay s'affiche et la carte story se télécharge.
- Tout est beau et cohérent avec la charte sur téléphone, laptop et TV, sans aucune clé API.
