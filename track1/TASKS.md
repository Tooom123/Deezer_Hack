# Piste 1 (Deezy) : répartition des tâches à deux

> Contexte complet : [CLAUDE.md](CLAUDE.md). Lancer le projet : `cd track1 && make install && make dev`, puis ouvrir http://localhost:8080.
> Cochez au fur et à mesure (`- [x]`) et poussez souvent.
>
> **Nuit du 28 au 29/11 : plan démo et business en cours → [PLAN_DEMO.md](PLAN_DEMO.md)** (5 lots sur des branches séparées, qui fait quoi, quels fichiers sont pris, suivi à jour).

## Recentrage Shaker Live (29/11) : prioritaire sur tout le reste

> Cap détaillé : [CLAUDE.md](CLAUDE.md) § 00. Tout ce qui n'est pas listé ici est gelé (en particulier Souvenirs / Space : on finit ce qui est en cours sans l'ajouter au pitch).

1. [ ] **Vrais iPhones** (Talal) : arrivée par QR via le tunnel, mouvement reçu, indice qui bouge, calibration ; session de démo réelle enregistrée. *Sans ça, pas de démo.*
2. [ ] **Mix Shaker de départ** (affiché dans `/app/shaker/[groupe]` ; reste à semer le pool de la soirée avec le groupe) (Tom) : la soirée démarre d'une liste « groupe Shaker » (favoris du compte de la Scène + artistes similaires, jusqu'à 70 titres) affichée comme telle ; le DJ la réordonne en direct (Flair) et l'écran montre que l'ordre change à cause de la salle.
3. [ ] **Compatibilité mesurée** (fait sur le pilotage hôte `/app/live/[code]` ; reste la Scène) (Talal) : sur la Scène, la compatibilité du groupe en direct (l'unisson renommé côté texte), à côté de la compatibilité « sur le papier » du mix.
4. [x] **Écran de fin invité** (fait : feuille de fin sur la télécommande → `/app/welcome/[code]` → compte gratuit → Favoris) (Tom + Talal) : sur le téléphone, « Retrouve Notre soirée sur Deezer » (lien vers la playlist créée) + story à partager. C'est le moment de conversion.
5. [x] **Arrivée invité** : QR → prénom → **intention en un geste** (« Ce soir, tu viens pour… », `StepIntent`) → goûts (profil Deezer ou import) → perso → capteurs.
5 bis. [x] **Contexte en héritage** (vision « la soirée est le cold start de Deezer ») : la courbe de soirée part de l'intention d'arrivée de la salle (`party_curve.intent_offset`) ; le replay donne à chaque invité son décollage et ses titres (`ReplayService.guest_context`) ; carte « Ton Deezer démarre avec ta soirée » sur `/app/welcome/[code]`. Tests : `tests/test_guest_context.py`.
6. [ ] **Pitch et slides** (Tom) : fil rouge « La soirée est le cold start de Deezer » (CLAUDE.md § 00, Vision) ; ouverture sur les chiffres du brief (gratuit < 1 M, en baisse), Shaker s'arrête avant la soirée, la boucle en 4 temps, démo, honnêteté (pas d'API Shaker, limite Spotify à 5 comptes), slide « et ensuite » (Shaker Pass, rapport artistes).
7. [ ] **Scénario de démo** (5 min) : jurés au QR → le mix démarre → « levez vos téléphones », la compatibilité monte et l'ordre change → blind test court → fin : playlist sur Deezer + story sur les téléphones des jurés.
8. [ ] Bonus seulement si 1 à 7 sont faits : une paire révélée à l'écran.

## Le principe : une frontière nette entre les deux rôles

| | **A — Voix et musique** (Tom) | **B — Salle et écran** (Talal) |
|---|---|---|
| En une phrase | Tout ce que Deezy **dit, entend et joue** | Tout ce que Deezy **mesure et montre** |
| Branchements externes | SDK Deezer (lecture, playlist), Gradium (TTS, STT), LLM | Téléphones (capteurs, HTTPS, partage de connexion) |
| Backend (`apps/api/deezy_api/`) | `adapters/gradium.py`, `adapters/llm.py`, `adapters/catalog_*.py`, `services/player.py`, `dj_voice.py`, `intents.py`, `blindtest.py`, `taste.py`, `catalog.py` | `services/sensors.py`, `signal.py`, `unisson_index.py`, `recommender.py` (le Flair), `dropout.py`, `ambiance.py`, `party_curve.py`, `replay.py`, `recorder.py` |
| Front (`apps/web/src/`) | `lib/audio/`, `lib/voice/` | `lib/sensors/`, `app/join/`, `app/stage/`, `components/stage/`, `components/remote/`, `components/replay/` |
| Features | F2 (blind test), F3 côté transitions, F4 côté playlist Deezer | F1 (indice + Flair), F3 côté courbe et ambiance, F4 côté carte et courbe, F5 (qui décroche) |

Pourquoi ce découpage : chacun a son propre ensemble de fichiers, donc très peu de conflits git. A a les accès du portail Deezer (SDK, JFrog), B a les téléphones en main.

**Fichiers partagés, à toucher en se prévenant :**
- `apps/api/deezy_api/protocol.py` : contrat des messages WebSocket. Après chaque modification : `make gen-protocol`, commit immédiat, et on prévient l'autre.
- `services/wiring.py`, `party.py`, `.env.example`.

## Les points de contact (où le travail de l'un dépend de l'autre)

1. **Bouton « parler au DJ »** : B fait le bouton sur la page invité et l'envoi de l'audio ; A fait le pipeline (Gradium STT, puis le LLM qui route l'intention, puis l'action). ✅ **Contrat fixé** (`protocol.py`, sur `main`) :
   - le téléphone envoie `voice.audio` : `{utterance: "<id unique>", purpose: "command" | "answer" | "taste", seq: 0, 1, 2…, sampleRate: 24000, pcm: "<base64 PCM 16 bits LE mono>", ts: <début de parole, temps serveur>}`, morceaux d'environ 80 à 500 ms, puis un dernier message `{utterance, purpose, seq, final: true}` ;
   - **24 kHz obligatoire** : rééchantillonner côté navigateur (l'`AudioContext` iPhone est en 48 kHz) ; 15 s au maximum ;
   - le serveur répond `voice.transcript` : `{utterance, purpose, text, ok, engine, error}`. Si `ok` est faux et `engine` vaut `"none"` (pas de clé Gradium), le téléphone garde la reconnaissance du navigateur et envoie `intent.text` comme aujourd'hui ;
   - `purpose` : `command` pour le bouton parler au DJ, `answer` pendant une manche de blind test, `taste` pour l'onboarding des goûts.
2. **Choix du titre suivant** : B fournit l'indice et la prédiction du Flair ; A fournit le pool de goûts et les caractéristiques des titres (catalogue, BPM, sections). `recommender.py` appartient à B, et A n'y touche pas.
3. **Le DJ commente** : B publie les événements (« indice en hausse », « Inès décroche », « le Flair a compris X ») ; A les transforme en répliques Gradium.

## Tâches de A (Tom) : voix et musique

**Avant 13 h : débloquer les accès**
- [x] Doc des kits lue, SDK installé via JFrog, réponses dans `CLAUDE.md` §6 et `docs/DEEZER_SDK.md` (lecteur seul, playlist OK, `bpm`/`gain` OK, pas de drapeau IA).
- [x] Gradium testé en vrai ; voix du DJ passée en **hybride** : ElevenLabs (Simon) pour le DJ, Gradium pour l'écoute et en secours.
- [x] Voice Design : voix FR « A » créée (Gradium) ; casting mesuré ; PT : Caio gardé (aucune voix plus expressive).

**13 h – 18 h : le socle voix**
- [x] `STT=gradium` : transcription Gradium côté serveur (`services/voice_input.py`), règle de fin de tour prête. *Reste : tester avec la vraie clé.*
- [x] `adapters/llm.py` : `AnthropicLLM.complete_json` (sortie structurée), routage d'intention regex puis Claude. *Reste : tester avec la vraie clé.*
- [x] Pipeline serveur du bouton « parler au DJ » : `voice.audio`, puis Gradium, puis `voice.transcript`, puis `intent.text` ou `game.answer`.
- [x] Onboarding vocal des goûts côté serveur (`purpose: "taste"`, extraction par Claude ou par règles, puis `apply_tastes`).
- [x] Ducking : -12 dB quand le DJ parle (durée réelle du WAV Gradium).

**18 h – 2 h : la musique et le blind test**
- [x] `PLAYER=sdk` : connexion Deezer PKCE + lecteur SDK (`deezer_auth.py`, `lib/audio/sdkPlayer.ts`). ✅ testé en vrai (titres complets, transitions, relais CDN).
- [x] **Décision sur les transitions** : pas d'audio brut ni de vitesse avec le SDK → fondu de volume à l'heure du cue (fait). *Reste : entrer au début d'une section (`seek`).*
- [x] F2, blind test : buzzer vocal Gradium (Talal + Tom), mots-clés de la manche, repli phonétique (« Mysterio » = Mister You) ; avec titres complets : manches au cœur du titre, intro éclair réellement coupée ; testé en vrai.
- [x] F4 : playlist « Notre soirée » enregistrée sur Deezer depuis le replay (testé en vrai), top 3 genres, podium, story « Wrapped ».
- [ ] Bonus si tout tourne : « Hé Deezy » en mode calme.

## Tâches de B (Talal) : salle et écran

**Avant 13 h : les vrais téléphones**
- [ ] `make tunnel` (ou `make certs`) et partage de connexion : les 3 iPhones rejoignent via le QR en HTTPS. *Tunnel prêt et testé (HTTPS + WebSocket, QR de la Scène) ; sous Windows : `scripts/tunnel.ps1`. Reste : faire rejoindre les 3 iPhones.*
- [ ] Page invité : permission DeviceMotion sur iPhone (bouton « Je rejoins la soirée »), **Wake Lock** (`navigator.wakeLock.request("screen")`), reconnexion automatique de la WebSocket. *Code prêt (reconnexion immédiate au retour au premier plan, l'invité garde son identité après une coupure ou un rechargement, bouton pour réactiver le mouvement). Reste : vérifier sur iPhone.*
- [ ] Vérifier que le mouvement des 3 iPhones arrive bien dans `sensors.py` et que l'indice bouge sur la Scène.

**13 h – 18 h : l'indice et le Flair**
- [x] **Retirer le pouls** : `HR=ble` et `lib/sensors/hr.ts` désactivés, poids de l'indice réglés sur mouvement + voix (`0.6 / 0.3 / 0.1`), plus aucune mention du pouls à l'écran.
- [ ] Calibrer l'indice sur de vrais mouvements : 3 personnes qui dansent ensemble, puis chacune de son côté. L'écart doit sauter aux yeux. *Fait en simulation : porte de bruit (téléphones immobiles = 0), correction du hasard (salle qui discute ≈ 5-15, salle en rythme ≈ 85-90). Reste : confirmer les seuils sur les 3 iPhones.*
- [x] **Le Flair** : renommer le bandit LinUCB de `recommender.py` en « Flair » dans l'interface, et ajouter l'encart sur la Scène (« Le Flair de Deezy : ce soir, les refrains rapides vous font bouger ensemble »). Publier un événement pour que le DJ le dise. *Phrase stable (hystérésis), masquée pendant le blind test, dite par le DJ quand elle change ; événement `flair.insight` publié.*
- [x] Bouton « parler au DJ » sur la page invité (appui maintenu), qui envoie l'audio au format fixé avec A. *Reste : tester sur iPhone.*

**18 h – 2 h : la soirée et le replay**
- [x] F3 : courbe de soirée et ambiance fusionnées (apéro ou piste, hystérésis d'environ 30 s), puis publier l'énergie cible pour le choix du titre. *Vérifié au simulateur. Pour la démo de 5 min, mettre `PARTY_CURVE_MINUTES=8` dans `.env`, sinon la courbe reste en échauffement.*
- [x] F5, qui décroche : avatar qui pâlit, puis événement « dédicace à X ». *Vérifié au simulateur (scénario `ines_decroche`).*
- [x] F4 : replay, avec la courbe de la soirée, les 5 meilleurs moments et la carte story 1080×1920. *Story vérifiée : PNG de 1080×1920 exactement.*
- [x] Scène côté blind test : buzz, scores, plateau télé (A fournit les événements de jeu). *Vérifié avec les joueurs simulés (scénario `blindtest_4_joueurs`). Buzzer du téléphone : appui maintenu = réponse à la voix transcrite par Gradium (`voice.audio`, `purpose: answer`), testée de bout en bout ; le clavier reste en secours. Le DJ commente le jeu (`dj.request` enfin branché dans `dj_voice.py`).*
- [ ] Enregistrer une **session de démo rejouable** (`data/sessions/demo_*.jsonl`) avec de vrais mouvements. *Filet de sécurité simulé enregistré : `data/sessions/demo_sim_apero_ines.jsonl`. Reste : la vraie session avec les iPhones.*

## Ensemble

- **20 h** : point d'étape, puis feu vert ou rouge sur les transitions. Rien de la feuille de route avant que F1 à F5 tournent.
- **2 h – 8 h** : sommeil en relève (A dort de 2 h à 5 h, B de 5 h à 8 h, par exemple), corrections.
- **8 h – 11 h** : 3 répétitions du scénario de démo (`CLAUDE.md` §4.7), vidéo de secours, slides (Tom : pitch et 3 arguments de §2.4 ; Talal : captures et vidéo).
- **11 h – 12 h** : gel du code, soumission dans `soumissions` avant midi.

## Règles git

- Une branche par personne : `track1/voix` (A) et `track1/salle` (B). Merge vers `main` à chaque tâche qui marche (au moins toutes les 2 h), après `make test`.
- Avant chaque commit : `git status`, aucun `.env` ni fichier de données.
- Commits en français, code en anglais (conventions de `CLAUDE.md` §7).

## Fait le 28/11 (après-midi) : fonctionnalités P1 et tests

- [x] Playlist « Notre soirée » enregistrée sur Deezer depuis le replay (testé en vrai, puis supprimée).
- [x] Lumières au BPM officiel du titre (GraphQL `track.bpm`) avec le lecteur SDK.
- [x] Titres et artistes **bannis des recommandations** Deezer écartés par le DJ (pas de drapeau « IA » dans l'API).
- [x] Session Deezer persistée (`data/secrets/`, 0600, hors git) : plus de reconnexion après un redémarrage.
- [x] QR code joignable quand la Scène est sur `localhost:3000` (repli sur l'IP locale du proxy).
- [x] Gradium : limite de **3 transcriptions simultanées** découverte → file d'attente (6/6 réussies).
- [ ] ~~Entrer dans un titre au bon moment~~ : impossible sans accès à l'audio du titre complet (ni SDK ni GraphQL).
- [x] Voix PT : 3 voix Voice Design testées, aucune meilleure que Caio → Caio gardé.

## Fait le 28/11 (soir) : Souvenirs (profil, historique des soirées, Space)

- [x] Historique : chaque invité réel est inscrit à la soirée (`night_id` stable), bilan sauvegardé chaque minute et à l'arrêt.
- [x] Écrans : profil (`/deezy`, `/u/[id]`), page d'une soirée (`/night/[id]`), fil (`/deezy/feed`), amis, soirées, Wrapped en stories.
- [x] Space : photos (appareil photo ou galerie), titres épinglés, mots, stickers, réactions, mode édition.
- [x] Moment photo : pic d'Unisson ou bouton Console → compte à rebours sur la Télécommande et la Scène, photo affichée sur la Scène.
- [x] `/deezy` et la Télécommande partagent enfin le même profil (une seule clé de stockage).
- [ ] À vérifier sur iPhone : ouverture de l'appareil photo depuis la Télécommande, reconnexion au retour.
- [ ] `mypy` non lancé sur ces fichiers (absent du venv Windows) : à passer avec `make lint`.

**Fichiers partagés touchés (Tom, à relire) :** `protocol.py` (`photo.prompt`, `photo.added`, commande `photo.prompt`, `PartyInfo.nightId`, `StateSnapshot.photoPrompt`), `wiring.py`, `main.py`, `store/party.ts`. Le protocole est régénéré.

Pour donner un historique à un téléphone de l'équipe avant la démo : `cd apps/api && uv run python scripts/seed_memories.py <deezyId>`.

### Relancer les tests

| Test | Commande (serveur `make dev` lancé quand il le faut) |
|---|---|
| Unitaires API (154) | `cd apps/api && uv run pytest -q` |
| Unitaires front (38) | `pnpm --filter web exec vitest run` |
| E2E arrivée (code, collage, goûts) | `cd apps/web && E2E_BASE_URL=http://localhost:3000 npx playwright test e2e/join.spec.ts` |
| Deezer réel (titre complet, ducking, 2e titre) | `node apps/web/scripts/deezer-live-login.mjs .env <captures> <profil>` puis `deezer-live-check.mjs <profil>` |
| Charge Gradium | `cd apps/api && uv run python scripts/gradium_load.py 3 6` |
| Latence | `cd apps/api && uv run python scripts/latency.py` |
| Flair réel | `cd apps/api && uv run python scripts/flair_live.py 110` |

Mesures du 28/11 : capteur → écran ≈ 125 ms ✅ ; bouton parler → transcription 1,36 s, → réplique du DJ 2,45 s ❌ (objectif 1 s).

## Fait le 28/11 (soir)

- [x] **Voix du DJ hybride** : ElevenLabs v4 (Simon) + Gradium (écoute, secours) ; balises `[excited]` / `[shouting]` ; mots qui durent (« Bliiiind teeeest ») ; plancher d'énergie 0,7 ; répliques style club ; 268 répliques pré-générées (`scripts/pregen_dj.py fr`).
- [x] **Jamais de musique coupée par un invité** : « passe » vocal et veto → le titre va jusqu'au bout, le suivant arrive à sa fin (`Player.request_next`) ; titres complets par défaut (`SDK_TRACK_SECONDS=0`).
- [x] **Blind test avec titres complets** : manches au cœur du titre (35 %), intro éclair coupée (1 s → 3 s → 5 s), chrono quand le titre est audible.
- [x] **Onboarding en 3 étapes** (prénom → Deezy → capteurs), goûts = favoris Deezer ; codes à 4 chiffres.
- [x] **Récap « Wrapped »** : top 3 genres, podium avec Deezy, story 9:16.
- [x] Points de la note de Talal (voir `CLAUDE.md` §0).

## Reste à faire

- [ ] **Thème de la Scène selon la musique** (demandé par Tom le 29/11, à reprendre par qui a du temps) : le BPM fait déjà danser les persos plus ou moins vite, mais le **décor** doit aussi suivre le style. Toutes les soirées ne se prêtent pas à une piste LED qui clignote. Trois thèmes pour la démo :
  1. **Disco** (l'actuel : pop, dance, funk, BPM 110-130) : dalles LED au tempo, boule à facettes, faisceaux colorés.
  2. **Jazz club** (jazz, soul, blues, BPM < 100) : mur de briques au fond, parquet sombre ou damier noir et blanc à la place des dalles LED, une poursuite chaude (ambre) sur les persos, fumée légère, petite scène avec un micro sur pied. Rien ne clignote ; la lumière respire lentement sur la mesure.
  3. **Block party** (rap, hip-hop : c'est ce que joue le catalogue de démo, Ninho, GIMS, Bekar…) : mur tagué en béton, sol en asphalte avec flaques qui reflètent, néons verts et violets, lampadaires, lumière qui tape sur les caisses claires.
  - **Données** : `TrackInfo` a `bpm` et `energy` (protocol.py) mais **pas de genre** → ajouter `genre` (genre de l'album, API publique Deezer, déjà dans le cache du catalogue) puis `make gen-protocol`.
  - **Choix du thème** : une fonction pure `themeFor(track)` (genre d'abord, BPM en repli), testée en vitest, avec hystérésis (ne pas changer de décor à chaque titre : au moins 2 titres du même style, ou le changement d'ambiance de la courbe).
  - **Où coder** : la piste 3D est partagée (`components/club/ClubFloor.tsx` : `LedFloor`, `MirrorBall` ; utilisée par l'accueil `ClubScene3D.tsx` et la Scène `stage/Stage3D.tsx`). Ajouter un `JazzFloor` / `StreetFloor` et un mur de fond 3D (briques, béton) à la place du décor DOM (`stage/StageBackdrop.tsx`) ; les lumières de `Scene` dans `Stage3D.tsx` passent par le thème. Fondu de 2 s entre deux décors au changement de titre.
  - **Démo** : un forçage `?theme=jazz|disco|street` sur `/stage/[code]` pour montrer les trois au jury sans attendre le bon titre.

- [ ] **Latence du bouton parler** (≈ 2,5 s jusqu'à la réplique du DJ) : transcrire pendant l'appui (streaming Gradium).
- [ ] **Clé Claude** → `LLM=anthropic` (commandes en langage libre).
- [ ] **Voix PT ElevenLabs** (aujourd'hui Gradium pour le portugais).
- [ ] **Connexion Deezer par invité** : demander aux organisateurs d'ajouter l'adresse du tunnel comme callback.
- [ ] **À trancher** : ne plus suivre `data/cache/catalog.json` dans git ; `PARTY_CURVE_MINUTES` pour la démo.
- [ ] Ménage : `HR=ble` du `.env` ; voix de test ElevenLabs inutilisées (Lucas, Basti Boom, Léo, Tony).
- [ ] Vrais iPhones (Talal) : rejoindre via le tunnel, calibrer l'indice, session de démo réelle.
- [x] **Test final de bout en bout** : **25/25 réussies** le 28/11 au soir (102 s, 0 erreur). Rejouer :
  `PW_CHROMIUM=<chrome> node apps/web/scripts/final-check.mjs <profil> <dossier audio> [captures]` (Deezer connecté dans le profil via `deezer-live-login.mjs` ; 3 fichiers PCM 24 kHz `cmd_skip`, `cmd_blindtest`, `answer`).
- [ ] **Crédit Anthropic** : clé Haiku branchée (`LLM=anthropic`), mais compte sans crédit → repli regex en attendant.
