# CLAUDE.md — Piste 1 : Deezy (new-gen audio experience)

> Contexte propre à la piste 1. Les règles, le planning et l'organisation communs sont dans [../CLAUDE.md](../CLAUDE.md).
> **Répartition des tâches (Tom : voix et musique, Talal : salle et écran) : [TASKS.md](TASKS.md).**
> Ne jamais inventer d'API : SDK Deezer et protocole Gradium à vérifier dans leur doc.

---

## 00. Cap produit (29/11) : Shaker Live — prime sur tout le reste du fichier

> Décision d'équipe après lecture du brief marché Deezer. Toute feature, slide ou réplique qui ne sert pas cette boucle est gelée.

**Phrase du pitch** : *« Shaker prépare la soirée, Shaker Live la joue. »*

**Vision (29/11, après autocritique jury) : « La soirée est le cold start de Deezer. »** Version longue : *« Deezer connaît vos goûts. Shaker Live connaît votre soirée, et la soirée recrute le prochain utilisateur Deezer. »* Le contexte de l'invité n'est pas une feature de plus : c'est **ce que la soirée transmet à son compte Deezer gratuit** (intention d'arrivée, titres où il a décollé, ce qui marche pour lui en groupe). Les goûts, Deezer les a déjà ; le contexte vécu, non. Spotify Jam fidélise des abonnés ; Shaker Live en crée. On ne prétend jamais mesurer l'émotion : on mesure des réactions simultanées et une intention déclarée. Un seul nom (Shaker Live), on dit « animateur » plutôt que « DJ » dans le pitch.

**Pain point visé (brief marché)** : en France, Deezer a environ 4 M d'abonnés payants (≈ 30 % des payants Deezer + Spotify) mais **moins d'1 M d'utilisateurs gratuits** (moins de 10 % des gratuits des deux services, environ 10 fois moins que Spotify), et cette audience gratuite baisse en France comme au Brésil. Deux fois moins de gens envisagent de payer pour Deezer, faute de contact via le gratuit. Priorités écrites de Deezer : plus d'inscriptions gratuites, garder les nouveaux gratuits actifs le premier mois, croître par le parrainage des payants. Cible : 18-34 ans, France et Brésil.

**Pourquoi Shaker** : Shaker (groupe de 15 par lien, import de la bibliothèque depuis Spotify, Apple Music, YouTube Music…, mix de 70 titres, compatibilité) est déjà la porte d'entrée de Deezer vers les non-abonnés. Mais il **s'arrête avant la soirée** : playlist figée, rien pendant, rien qui ramène l'invité vers Deezer après.

**La boucle Shaker Live (le seul produit présenté)**
1. **Avant** : un abonné Deezer lance la soirée à partir de son groupe Shaker. Le mix sert de **point de départ**, pas de liste figée.
2. **Arrivée** : les invités scannent le QR, donnent leur prénom, c'est tout. **Pas de goûts à la voix, pas de file d'attente, pas de vote.** Les goûts viennent de Shaker (import déjà fait par Deezer) ; sans profil, Deezy apprend de la salle.
3. **Pendant** : le DJ réordonne le mix en direct selon la salle (unisson + Flair). **La compatibilité que Shaker calcule sur le papier devient mesurée en vrai** et bouge à l'écran. Un temps fort de démo : le blind test.
4. **Après** : chaque invité repart avec « Notre soirée » et sa story. Pour la retrouver : **Deezer gratuit** (inscription = conversion ; écoute le premier mois = rétention). Son compte ne part pas vide : **« Ton Deezer démarre avec ta soirée »** (Flow du lendemain, échauffement du vendredi, tirés de ce qu'il a vécu).

**Ce qu'on dit honnêtement au jury**
- Pas d'API Shaker : Shaker Live est une extension **imaginée pour** Shaker, avec notre propre groupe et notre propre mix.
- Import Spotify : l'API Spotify en mode développement est limitée à **5 utilisateurs inscrits à l'avance** (depuis février 2026). Démo possible avec nos comptes seulement ; en production, on réutilise l'import de Shaker.
- Face à Spotify Jam et aux jukebox à votes (Festify, TopSpot, PartyJam, Juke…) : eux donnent un contrôle **explicite** qui crée des conflits (file écrasée, « playlist hogs ») ; Shaker Live lit un signal **implicite**.

**Garder / geler**

| Statut | Élément |
|---|---|
| Cœur | QR sans compte, DJ vocal, unisson à l'écran, mix réordonné par le Flair, playlist « Notre soirée » + story, écran de fin invité vers Deezer |
| Un seul temps de démo | Blind test |
| Invisible (tourne, on n'en parle pas) | Courbe de soirée, ambiance |
| Bonus si les vrais iPhones le permettent | Une paire révélée à l'écran (« Inès et Tom bougent ensemble sur… ») |
| Gelé, hors démo et hors pitch | Souvenirs (profil, fil, amis, Space, stickers, moment photo), qui décroche, portugais, « Hé Deezy », onboarding vocal des goûts |
| Slide « et ensuite » | Accès gratuit lié à la soirée (Shaker Pass), rapport de synchronie pour les artistes |

**Priorités jusqu'à midi** : voir [TASKS.md](TASKS.md) § Recentrage Shaker Live.

**Parcours implémenté (28/11, 21 h) : onglet « Soirée » dans l'app Deezer reconstituée**
Structure relevée sur deezer.com avec REA (`rea-agents` 6.10.1, captures CDP du lecteur web, d'Explorer, d'une playlist et de shaker.deezer.com) et sur les captures de l'app mobile. Depuis le 29/11 à 11 h, le logo et les icônes de la barre latérale sont ceux de deezer.com (`components/deezer/deezerWeb.tsx`, relevés dans Chrome) ; avant, aucun logo Deezer. L'import des goûts reprend le parcours de l'**import officiel de Deezer (Tune My Music)**.

| Étape | Qui | Route | Ce qui se passe |
|---|---|---|---|
| 1 | Hôte (Léa, Premium) | `/app` | App Deezer : Accueil · Explorer · **Soirée** (onglet retiré le 29/11 à 11 h : l'entrée est la carte « Nouveau » de l'accueil) · Favoris · Recherche ; carte « Ce soir, c'est toi le DJ ? » |
| 2 | Hôte | `/app/party` | **Lancer ma soirée** (nom), rejoindre par code, « Tes soirées » (historique Souvenirs → récaps) |
| 3 | Hôte | `/app/party/[code]` | Salon : QR + code + lien, **invités et leurs goûts en direct**, « le mix de la salle » (artistes partagés ×N), « Lancer la musique sur la TV » (`/stage/[code]`), unisson, titre en cours, blind test, **Terminer** (`replay.build`) |
| 4 | Invités | `/join/[code]` | Prénom → **« Ce soir, tu viens pour… »** (décompresser / voir les potes / rencontrer du monde / me lâcher, un geste, `deezy.update {intent}` → `GuestPublic.intent` ; la courbe de soirée part de l'énergie d'arrivée de la salle et l'écart s'efface à mi-soirée, principe iso, `party_curve.intent_offset`) → **« Ta musique dans la soirée »** : barre de recherche d'artistes (catalogue Deezer) + en bas **Importer depuis Spotify / Apple Music** (parcours Tune My Music simulé) → `taste.submit` → capteurs |
| 5 | Invités | fin | Feuille « C'est fini, Inès ! » → **Voir le wrap-up** (`/night/[id]/wrapped`, stories) ; « Garder ma soirée sur Deezer » |
| 6 | Invité | fin du wrap-up | Carte story + **Garder ma soirée sur Deezer** (si le téléphone n'a pas Deezer) ; fermer → **récap de la soirée** (`/night/[id]` : titres, Space, moments, photos) |
| 7 | Invité | `/app/welcome/[code]` | Sa soirée → carte **« Ton Deezer démarre avec ta soirée »** (son intention, l'heure et le titre où il a décollé, « Ton Flow du lendemain » et « Ton échauffement » ; données réelles du replay : `guests[].intent`, `takeoff`, `topTracks` calculés par `ReplayService.guest_context`) → compte gratuit (maquette) → Favoris avec « Notre soirée » (+ wrap-up et récap) → onglet Soirée : il lance la prochaine (boucle) |
| 7 bis | Hôte | fin | « C'était une sacrée soirée » : wrap-up, récap, playlist, enregistrer sur son compte Deezer (réel) |

Code : `apps/web/src/app/app/` (pages), `apps/web/src/components/deezer/` (cadre, données, feuille de fin), `components/remote/StepTastes.tsx` (goûts). Branchements : `RemoteScreen.tsx` (étapes prénom → goûts → capteurs, feuille de fin), `Onboarding.tsx` (bandeau Shaker Live), `NightWrapped.tsx` (bouton « Garder ma soirée sur Deezer » pour l'invité). Aucun changement du back (`taste.submit` existait). **Revient sur la décision du 28/11 « plus de choix d'artistes sur le téléphone »** : les goûts de chacun sont de retour, en une étape, avec import.
Limites assumées : import Spotify / Apple Music simulé (artistes tirés du catalogue Deezer ; en production : Tune My Music) ; compte gratuit en maquette (stockage local). Testé de bout en bout : `.tmp-shaker/flow2.mjs` (hôte + invité, 0 erreur console) et `e2e/join.spec.ts` (4/4). Entre deux répétitions : `/app?reset=1` remet le téléphone en « Léa, Premium ».

**Entrée unique : l'app Deezer, hôte sur PC / TV (29/11, 11 h)**
- `/` redirige vers `/app` : plus de landing dans le parcours (l'ancienne reste en secours sur `/landing`, non liée).
- **Démo** : accueil Deezer sur le PC / TV de l'hôte → carte « Nouveau » de l'accueil, **Lancer ma soirée** (pas d'onglet Soirée dans la navigation) → salon `/app/party/[code]` (QR et code en grand) → les invités scannent → **Lancer la musique sur la TV** (Scène) → **Terminer la soirée** en bas à droite de la Scène (deux appuis) → écran de fin de l'hôte (`/app/party/[code]?night=<id>` : wrap-up, récap, playlist) → la soirée apparaît dans le profil.
- **Écran large (1024 px et plus)** : la disposition du lecteur web de deezer.com, mesurée dans le Chrome local (`AppShell` : `SideNav` de 243 px avec les playlists, `TopBar` avec la recherche et le profil, `PlayerBar` sur toute la largeur) ; en dessous, cadre téléphone et onglets inchangés.
- **Tout est relié** : `/app/profile` (compte, « Mes soirées », « Mes playlists », réinitialiser la démo) ; `/app/mix/[slug]` (Flow, mixes, playlists, univers, « 100 % artiste » : titres réels du catalogue ; le titre touché passe dans le mini-lecteur, sans son hors soirée). Données : `components/deezer/data.ts` (`MADE_FOR_YOU`, `MY_PLAYLISTS`, `UNIVERS`, `resolveMix`), `MyNights.tsx` (`useMyNights`).
- **Space dans l'app (29/11, 11 h 30)** : le profil Souvenirs et le récap d'une soirée (`/deezy`, `/u/[id]`, `/night/[id]`) s'affichent dans le cadre Deezer (`components/deezer/SpaceFrame.tsx` : navigation de l'app, sans la barre d'onglets ni la pastille « Deezy » du Space, contexte `InDeezerApp`). **Le profil du compte et le Space ne font qu'un** : `/app/profile` affiche `ProfileScreen` (perso et stickers sous le nom et la formule du compte ; « Récent » = soirées vécues, soirées organisées et playlists ; « Space » = souvenirs) et `/deezy` y renvoie. On y entre par l'avatar, sans onglet dédié. Limite : un Space déjà créé sous « Invité Deezy » garde ce nom côté serveur (seul l'affichage dans l'app prend le nom du compte). Sur le téléphone d'un invité qui n'a pas encore ouvert Deezer, ces pages restent seules à l'écran (`hasDeezerAccount`).
- Vérifié : `e2e/app.spec.ts` (4/4) et le parcours PC + téléphone `cd apps/web ; node ../../.tmp-shaker/flow-stage.mjs <captures>` (back en `PLAYER=preview`, 0 erreur console). **Pas rejoué avec `PLAYER=sdk` ni sur de vrais téléphones.**

---

## 0. État actuel (28/11, 20 h) : cette section fait foi

> Le reste du fichier garde le raisonnement d'origine ; en cas d'écart, **cette section l'emporte**. Détail technique : [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md), [docs/DEEZER_SDK.md](docs/DEEZER_SDK.md), [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Tâches : [TASKS.md](TASKS.md).

**Configuration de la soirée (`track1/.env`)** : `PLAYER=sdk`, `TTS=elevenlabs`, `STT=gradium`, `LLM=ollama` (petit modèle local gratuit `qwen2.5:1.5b` : `ollama pull qwen2.5:1.5b` ; 12/12 phrases libres, 1,3 s), `MOTION=device`, `SDK_TRACK_SECONDS=0`. Clés : Gradium, ElevenLabs, Deezer (application PKCE), JFrog.

**Positionnement (28/11, 20 h, après le retour du mentor)** : Deezy est **le facilitateur de soirée**. Slogan : *« Vous faites la fête. Deezy fait le reste. »* Le mot « Unisson » disparaît de l'interface et des répliques : on parle d'**ambiance** (le calcul ne change pas). Benchmark Shaker et Tune My Music : [docs/BENCHMARK.md](docs/BENCHMARK.md). Shaker prépare la playlist en amont, Deezy anime la soirée dans la pièce, et l'invité ne se connecte à rien.

**Front refait (28/11, 20 h)**
- **Accueil** : le code au centre, le slogan, Brume et Rouge qui dansent.
- **Tempo partout** : `components/ui/SiteBeat.tsx` écrit `--beat` et `--bar` (classes `beat-*` dans `globals.css`) et pose un fond violet qui respire sur chaque temps.
- **Scène** : nouveau décor `StageBackdrop.tsx` (ciel violet, disque-vinyle sur l'horizon, faisceaux, égaliseur, piste néon au BPM). Le canevas 3D est transparent par-dessus, sans bloom. Le même décor sert au rendu 2D.

**Accueil et visages (29/11, 1 h)**
- **Accueil** (`app/landing/page.tsx` depuis le 29/11 à 11 h, hors parcours : `/` ouvre l'app Deezer) : un seul écran sans défilement : logo « Deezy », slogan, troupe des 5 persos sur une piste disco (`components/ui/DiscoBackdrop.tsx`, dalles au tempo), un seul bouton « Créer une soirée ». Plus de saisie de code (les invités scannent le QR), plus de boutons « Shaker Live » ni « Mon perso ».
- **Scène sans soirée** : QR seul (ni lien, ni code), slogan en bas. Carte QR en soirée : plus de lien.
- **Visages animés** : yeux et bouche sont peints dans la texture du visage (pas d'os) → shader `components/characters/faceFx.ts` (paupière qui cligne, bouche qui s'ouvre sur le temps), zones mesurées en UV dans `registry.ts` (`face`), animation pure `lib/face.ts` (un clignement par boucle de 4 temps, même rendu en 3D et dans les planches).
- **Police Deezer Sans** : non distribuée. `--font-display` / `--font-text` la prennent en premier si elle est installée ou déposée dans `public/fonts/DeezerSans.woff2` (`app/layout.tsx`) ; sinon Bricolage Grotesque / Inter.
- **Téléphones en Wi-Fi local** : `next.config.ts` autorise les IP du réseau local (`allowedDevOrigins`), sinon Next bloquait le CSS/JS → page blanche.

**Retours de Tom (29/11, 9 h)**
- **Piste 3D commune** (`components/club/ClubFloor.tsx`) : dalles LED en volume (motifs de l'ancien accueil) et boule à facettes miroir (environnement `RoomEnvironment`, sans fichier). Servie par l'accueil et l'accueil de la Scène (`club/ClubScene3D.tsx` : persos GLB en quinconce, ombres) et par la Scène (`Stage3D.tsx`, l'ancien shader de dalles ne garde que les halos et projecteurs : `DanceFloor tiles={false}`).
- **Accueil de la Scène** : écran coupé en deux (Deezy, nom de la soirée, QR | Nuit en 3D) ; plus de mention « Extraits 30 s ».
- **Nom de la soirée** : saisi sur la TV (`POST /api/parties/{code}/title`, `PartyInfo.title`), affiché en tête des téléphones.
- **Téléphone** : onboarding étape 4 réduite (titre, perso, un bouton) ; en soirée, « Deezy » dans l'angle, bouton violet à côté du champ texte (devient « envoyer » quand on écrit), stats en grand.
- **Page de la soirée** : plus de mode « Modifier » ni de barre couleur/Enregistrer (barre « Prendre une photo » / « Galerie ») ; « ambiance » plus masqué par les pochettes ; podium en volume (`Step3D`, `replay/Wrapped.tsx`).
- **Paroles du DJ** : façon karaoké en bas de la Scène, police d'affichage, mot par mot.
- À faire (TASKS.md) : thème de la Scène selon la musique (disco, jazz club, block party).

**Retours de Tom (29/11, 11 h)**
- **Boucles des persos** : les enveloppes « coup sur le temps » sautaient de 0 au maximum en une image (`exp(-frac·k)`), et le pas changeait d'un coup toutes les 16 temps (le carré partait d'un coin) → `lib/beatShape.ts` (`hitEnvelope`), fondu de 2 temps entre deux pas, carré centré ; test de continuité dans `danceMoves.test.ts`.
- **Matière pâte à modeler** (`characters/clay.ts`) : surfaces mates, grain sans direction, normales lissées aux coutures. **Nuit** : rainure modelée autour de la tête lissée au chargement (`face.smoothBand`), peau unie à la place de la texture projetée (`face.flat`, seuls les traits clairs restent) ; liseré pointillé autour des yeux corrigé (`textureGrad`).
- **Ambiance 3D** (`club/ClubFloor.tsx`) : dalles deux fois plus petites, fumée (`Haze`), faisceaux volumétriques (`Beams`), lumières communes (`ClubLights` : projecteurs qui tournent et changent de couleur à chaque mesure), caméra qui orbite doucement (accueil, QR, Scène).
- **Scène** : plus de Flair en haut à gauche, plus de « Hé Deezy » / micro de la salle / courbe en bas à droite ; onde d'ambiance en direct tout en bas (`stage/AmbianceWave.tsx`).
- **DJ** : il présente le titre suivant ~7 s avant la transition, sur la fin du titre en cours (`player.next` → `track_next`), plus au début du suivant (seul le premier titre est annoncé à son départ).
- **Téléphone** : trois volets sans changer de page (`remote/PhoneTabs.tsx` : Soirée · direct avec le BPM · Profil, glissé du doigt, volets préchargés) ; après la connexion, ajout d'artistes par recherche ; nom de la soirée partout (souvenirs, replay, radio, hôte).

**Retours de Tom (29/11, 11 h 30)**
- **Humeur de la salle** (`club/ClubFloor.tsx` : `moodColor`, `ClubBackdrop`) : fond 3D derrière la piste (ciel en nappes, égaliseur LED, horizon qui s'embrase) qui passe du bleu nuit (calme) au violet-rose puis au rouge-orange (feu) avec l'ambiance ; les dalles prennent la teinte. Le **volume** suit aussi l'ambiance (`services/ambiance.py`, `VOLUME_RANGE`).
- **Aura** (`EnergyAura`) autour d'un perso dont l'énergie perso dépasse 0,55 : anneaux au sol sur le temps, colonne de lumière, étincelles en spirale.
- **Nom obligatoire** : le QR de la Scène reste verrouillé tant que la soirée n'a pas de nom ; un téléphone qui arrive avant attend (`WaitingForName`). L'app hôte envoie le nom à la création (`POST /api/parties` `title`).
- Forçages de démo sur `/stage/[code]` : `?ambiance=0..100` (humeur), `?aura=1`.

**Personnages GLB (5)** : Brume (pas balancé), Rouge (running man), Jaune (twist disco), Vert (charleston), Nuit (moonwalk, recul du fichier neutralisé par `lockRoot`). **Chaque téléphone qui scanne reçoit un perso dès son arrivée** : le moins porté de la soirée (`services/deezy.py`, `ensure_character`), modifiable à l'étape « Choisis ton perso ». Les clones passent par `SkeletonUtils.clone`, car le pantalon de Nuit est un maillage à squelette.
- **Registre** : `components/characters/registry.ts`, avec `Character` côté `protocol.py`. `DeezyDNA.character` est choisi à l'onboarding et dans le profil.
- **Scène 3D** : `CharacterDancer`, avec le rebond calé sur chaque temps.
- **Ailleurs** (téléphone, accueil, replay, profil) : planches animées WebP (`CharacterSprite`), générées par `node scripts/sprites.mjs` via la page `/studio`. Les Deezy SVG ne s'affichent plus (`Deezy2DLegacy`).
- **Piste de danse** (`stage/DanceFloor.tsx`) : dalles LED en shader (damier, anneau, paillettes, balayage, motif changé à chaque mesure), taches de projecteurs et halo de la couleur de chaque perso. Les persos se déplacent sur la piste en rythme (`lib/danceMoves.ts` : pas chassé, avant-arrière, carré, tour ; saut qui retombe sur le temps ; même pas pour tous quand la salle danse ensemble).
- **Ajouter un perso** : déposer le GLB, mettre à jour le registre et `Character`, lancer `make gen-protocol`, puis `sprites.mjs` (mesurer la boucle et la période dans les images clés).

**Décisions prises (ne pas rouvrir sans raison)**
- **Musique** : titres complets via le SDK Deezer (compte Premium de la Scène, ouverte sur `http://localhost:3000`). Transitions en fondu de volume (pas de beatmatch : le SDK ne donne ni l'audio ni la vitesse). **Les titres vont jusqu'au bout** ; un « passe » vocal ou un veto d'invité ne coupe jamais : le suivant arrive à la fin du titre (`Player.request_next`). Seule la régie peut forcer un changement, toujours en fondu.
- **Goûts** : plus aucun choix d'artiste sur le téléphone. Les goûts de tous viennent des **favoris du compte Deezer** de la Scène (repli : suggestions). Onboarding en 3 étapes : prénom → Deezy → capteurs.
- **Voix du DJ : hybride.** ElevenLabs v4 (voix Simon) pour le DJ : balises `[excited]` / `[shouting]` selon l'énergie, mots qui durent (« Bliiiind teeeest »), plancher d'énergie 0,7. **Gradium pour l'écoute** (transcription du bouton parler et du buzzer, mots-clés boostés, FR/PT) et en secours de la voix. Pas d'effet audio (testé : saturé, inaudible).
- **Pas de pouls** : l'indice d'unisson repose sur le mouvement des téléphones (0,6 + 0,3) et la voix de la salle (0,1).
- **Codes de soirée à 4 chiffres** ; saisie avec curseur prêt, collage tolérant et entrée automatique.
- **Le Flair** (bandit contextuel) apprend ce qui fait bouger la salle et le DJ l'annonce.

**Fait et vérifié en vrai** : connexion Deezer automatisée, lecture complète, ducking (0,23 pendant le DJ / 0,98), enchaînements ; blind test avec titres complets (manches au cœur du titre, intro éclair coupée 1 s → 3 s → 5 s) ; voix ElevenLabs (1,1 à 2 s, 268 répliques fixes pré-générées → instantané) ; transcription Gradium (limite de 3 sessions → file d'attente, 6/6) ; playlist « Notre soirée » créée sur Deezer (puis supprimée) ; récap « Wrapped » (top 3 genres, podium avec Deezy, story 9:16) ; Flair qui apprend ; QR joignable sur le réseau local ; session Deezer qui survit aux redémarrages.

**Test final de bout en bout** (`apps/web/scripts/final-check.mjs`) : **25/25** le 28/11 au soir, 0 erreur (arrivée par collage du code, onboarding, titre complet, ElevenLabs + ducking, commande vocale Gradium sans coupure, blind test vocal avec intro éclair, Wrapped, story PNG 1080×1920, playlist Deezer).

**Mesures** : capteur → écran ≈ 125 ms ✅ ; bouton parler → transcription 1,4 s, → réplique du DJ ≈ 2,5 s ❌ (objectif 1 s, piste : transcrire pendant l'appui).

**Réponses à la note de Talal (17 h)**
- `dj.request` dans `dj_voice.attach()`, reprise de l'invité dans `party._on_hello`, effacement à `until_ts`, porte de bruit : **conservés** (fusions vérifiées, ses tests passent).
- « Moins vingt ! » : **mention retirée** des répliques (aucune pénalité dans les scores).
- Réponse mal transcrite (« Mysterio » pour « Mister You ») : **repli phonétique** dans `match_answer`, et faux positif corrigé (« Mister V » n'est plus pris pour Mister You).
- Intro éclair : **le lecteur coupe vraiment** (1 s → 3 s → 5 s), le son est coupé dès l'annonce de la manche et le chrono part quand le titre est audible.
- Test `0600` sous Windows : vérifié seulement sous POSIX.
- **À trancher par l'équipe** : ne plus suivre `data/cache/catalog.json` dans git (proposition de Talal) ; `PARTY_CURVE_MINUTES` pour la démo (reporté au lendemain).

**Reste ouvert** : latence du bouton parler ; connexion Deezer par invité (bloquée : il faut que les organisateurs ajoutent l'adresse du tunnel comme callback) ; voix PT ElevenLabs ; clé Claude ; critères du jury.

---

## 1. Accès et ressources

### 1.1 Piste 1 : API, SDK, compte Premium (portail Unaite × Deezer)

Procédure (une seule personne par équipe, avec le rôle « Participants ») :
1. Dans `#general`, taper `/acces creer`, choisir le bot « Unaite x Deezer - Acces », renseigner le nom de l'équipe.
2. Le bot répond (visible uniquement par toi, dans le salon) avec le **code équipe** et le **mot de passe**. À partager uniquement avec l'équipe.
3. Portail : `https://unaite.deezer.events/redeem` → API, jeton JFrog, fichier `.env`, lien vers le dataset.
4. Guides et kits Python, TypeScript, iOS et Android : `https://unaite.deezer.events/docs` (protégé par mot de passe).
5. Dataset (portail) : `https://unaite.deezer.events/dataset`.
   - Plateforme Data Challenge : **9,9 Gio au total**, 34 fichiers Parquet : playlists d'entraînement (8 fichiers, 2,3 Gio), test-input (2 fichiers, 1,4 Mio), métadonnées des morceaux (6 fichiers, 1,9 Gio), embeddings audio (18 fichiers, 5,8 Gio).
   - Embeddings audio : optionnels, **5,8 Gio** (le portail affichait 9,53 Go + 43,38 Go : chiffres à ne pas utiliser). **Téléchargés dans `data_challenge/dataset/`.**
   - Script Python de téléchargement fourni (reprise après interruption, vérification des fichiers). Liens valables 6 h. Une copie par équipe suffit.

Commandes utiles : `/acces retrouver` (retrouver le code), `/aide`. Ne pas créer un deuxième lot pour la même équipe. Support : `#support-technique`. Les comptes Premium apparaissent dans le portail après provisionnement.

> ⚠️ Le jeton JFrog suggère que les SDK sont des paquets privés (pip, npm, Maven ou CocoaPods) servis par un registre JFrog Artifactory. La configuration du registre est dans la doc des kits. **À lire en priorité.**

### 1.2 Gradium (sponsor, IA vocale)

- Site : `https://gradium.ai`. Doc : `https://docs.gradium.ai` (index pour LLM : `https://docs.gradium.ai/llms.txt`).
- Clé : variable d'environnement `GRADIUM_API_KEY` (préfixe `gsk_…`).
- Client Python : `pip install gradium` (CLI : `uvx gradium tts "Bonjour" -o out.wav`, `uvx gradium stt audio.wav`). Client Rust : crate `gradium`.
- WebSockets :
  - TTS : `wss://api.gradium.ai/api/speech/tts`
  - STT (ASR) : `wss://api.gradium.ai/api/speech/asr`
  - REST : `https://api.gradium.ai/api` (endpoint STT POST notamment)
- Intégrations existantes : **Pipecat** (`GradiumSTTService`), **LiveKit Agents** (`livekit-agents[gradium]`), Agora.
- **Gradbot** : framework open source d'agent vocal (cœur en Rust), qui relie STT, n'importe quel LLM compatible OpenAI et TTS, avec gestion des tours de parole, des interruptions et des appels d'outils.

Ce que Gradium propose (à exploiter, c'est ce que le jury Gradium regardera) :

| Fonction | Détail utile pour nous |
|---|---|
| TTS streaming | Voix expressives, horodatage par mot, **environ 50 ms avant le premier son** |
| STT streaming | Une WebSocket, **détection sémantique de fin de tour** (prédiction toutes les 80 ms), **mots-clés boostés**, latence réglable, horodatage par mot |
| Clonage de voix | Instantané à partir d'environ 10 s d'audio, ou version « Pro » avec au moins 30 min |
| Voice Design | Créer une voix à partir d'une description d'une ou deux phrases (âge, genre, timbre, accent) |
| Traduction live | Speech-to-text et speech-to-speech entre EN, FR, DE, ES et PT, dans tous les sens |
| Langues | Anglais, français, allemand, espagnol, portugais ; **changement de langue en pleine phrase** |
| Phonon | TTS embarqué open-weight (navigateur, téléphone). 31m : anglais seul, Apache 2.0 ; 40m : 5 langues, CC BY-NC |
| Limite | **Pas d'identification du locuteur** et aucune fonction propre à la musique |

Société fondée en septembre 2025 par les chercheurs à l'origine de Kyutai, lancée publiquement le 2 décembre 2025.

---

## 2. Contexte marché : ce que le jury veut entendre

### 2.1 Deezer, positionnement en 2026

- **Combat contre la musique générée par IA**, au cœur de la marque.
  - Environ 90 000 titres entièrement générés par IA reçus par jour, soit **plus de 50 % des nouveaux uploads** au pic de juin 2026 (10 % début 2025).
  - Ces titres sont étiquetés « IA », exclus des recommandations algorithmiques et éditoriales, et leurs streams frauduleux ne sont pas rémunérés.
  - Promesse : « 100 % de vrais artistes dans tes recommandations ».
  - Un bouton pour exclure les contenus IA de la recherche est annoncé avant fin 2026.
  - La technologie de détection est commercialisée à d'autres acteurs depuis janvier 2026.
- **Contrôle de l'algorithme** :
  - Espace de réglages de l'algorithme (depuis avril 2025).
  - **Flow Tuner** (février 2026) pour activer ou couper des genres dans Flow.
- **Lien artistes-fans** :
  - **Deezer Club**.
  - **Remix Lab** (juin 2026) : remixer des titres d'artistes avec leur accord, artistes rémunérés.
  - Le CEO, Alexis Lanternier, insiste sur la « connexion » artistes-fans.
- Selon Deezer, **la Gen Z cherche du contrôle, de la personnalisation, du lien social et de l'expression créative**, et les **superfans** sont un marché largement inexploité.
- **Marchés prioritaires : France et Brésil.** D'où l'intérêt du portugais côté Gradium.
- Fonctionnalités existantes, à ne pas réinventer :
  - Flow et Flow Tuner, « Playlist with AI » (prompt → playlist, à base de Gemini).
  - **SongCatcher** : reconnaissance, y compris par fredonnement, depuis 2022.
  - Shaker (playlist de groupe), Music Quiz, My Deezer Year, My Deezer Month.
  - Track Mix (playlist générée par un Transformer à partir d'un titre) et continuation automatique de playlist en production.
- 2025 : premier exercice rentable de l'histoire de Deezer. Stratégie centrée sur les artistes, la transparence et la confiance.
- Deezer Research publie beaucoup en recommandation :
  - continuation de playlist à grande échelle (Bendada et al., 2023, « A Scalable Framework for Automatic Playlist Continuation ») ;
  - mémoire humaine ACT-R combinée à l'audio (RecSys 2025, « Beyond the past ») ;
  - recommandation en langage naturel (JAM, RecSys 2025) ;
  - trajectoires de genres.

### 2.2 La concurrence (ce qui est déjà pris)

- **Spotify** :
  - AI DJ (requêtes vocales et texte, bouton DJ sur l'accueil) et Prompted Playlist (2025-2026).
  - **SongDNA** (mars 2026, données WhoSampled) : collaborateurs, samples, reprises.
  - About the Song.
  - Messages, Listening Activity et **Request to Jam** (janvier 2026) ; Jam (écoute de groupe).
  - Intégration dans ChatGPT.
- **Apple Music** : intégré à ChatGPT, SharePlay. **Shazam** est aussi une app dans ChatGPT.
- **Tidal** : crédits interactifs, « Live » (sessions de DJ entre amis).
- **Endel** et **Brain.fm** : musique fonctionnelle et physiologie.
- Déjà vu en hackathon Deezer : la recommandation à partir d'une journée racontée à la voix (Musicathon 2018). En 2016, Deezer a aussi proposé au Sónar+D le défi « observer une foule pour piloter un flux musical en direct », ce qui montre que l'idée de Deezy leur parle.

**À éviter** : la playlist par prompt, un DJ IA générique, l'exploration de crédits et samples, l'identification par fredonnement seul.


### 2.3 Fil rouge du pitch (piste 1)

**Phrase à retenir** : *« Deezy, c'est le DJ qui regarde la salle : la musique choisie par tout le groupe, pas par celui qui tient le téléphone. »*

1. **100 % vrais artistes** : aucune génération musicale, uniquement le catalogue Deezer, et des transitions mixées à partir de vrais morceaux (« mixés par une IA, joués par de vrais artistes »).
2. **Social et contrôle** : la musique choisie par et pour tout le groupe, pas par celui qui tient le téléphone.
3. **Gradium utilisé à fond** : fin de tour sémantique, mots-clés boostés, Voice Design, changement de langue en pleine phrase, portugais.
4. **France et Brésil**.

### 2.4 Trois arguments à ajouter au pitch (slides, pas de code)

1. **Pourquoi Deezer le sortirait (business)** : chaque soirée fait découvrir Deezer à 5 à 10 invités qui ne sont pas forcément abonnés (**acquisition**). La playlist « Notre soirée » enregistrée sur Deezer et la carte story partagée les font **revenir** (rétention, viralité).
2. **Le lien artistes-fans (priorité du CEO)** : en concert ou en session live Deezer, la courbe de synchronie du public montre à l'artiste **les passages qui ont fait vibrer la salle**. Slide « feuille de route », pas de démo.
3. **Pourquoi ce n'est pas Spotify Jam** : Jam est une file d'attente partagée et **manuelle**. Deezy lit un **signal implicite** (le groupe qui bouge ensemble), choisit avec les goûts de **tous** (moindre misère), et **anime** (DJ vocal, blind test).

---

## 3. Historique des idées (pour ne pas refaire le débat)

| Idée | Statut | Raison |
|---|---|---|
| Deezy, ex-« Deezy » (synchronisation du groupe) | ✅ **Projet principal** | Effet démo fort, inédit sur un catalogue réel, social |
| Blindé (blind test vocal multijoueur) | ✅ **Intégré à Deezy** comme mode « Hé Deezy, blind test » | Le jury joue, Gradium au centre |
| Lalala (détective vocal pour retrouver une chanson) | 🟡 Recyclé en manche bonus « Fredonne-le » | Peu adapté à une soirée ; SongCatcher fait déjà le fredonnement |
| La voix de l'artiste (clonage et traduction FR→PT) | ❌ | Trop simple pour 4 personnes et 15 h |
| Juste Surprise (curseur surprise / incertitude, Cheung 2019) | ❌ | Trop proche d'un papier de recherche |
| Passerelles (liens sample, producteur, featuring) | ❌ | Spotify SongDNA et les crédits Tidal le font déjà |
| Résonance (respiration guidée, VFC par webcam) | ❌ | VFC par webcam peu fiable ; Endel et Brain.fm existent déjà |
| Bande-son d'une vie (Alzheimer) | ❌ | Niche, démo jouée, sujet santé délicat |


---

## 4. Deezy, le DJ de soirée qui écoute la salle

### 4.1 Pitch

Deezy est un DJ de soirée vocal. Il mesure en direct à quel point les invités réagissent **ensemble** (mouvement des téléphones, voix de la salle), puis choisit le morceau suivant pour maximiser ce moment partagé, en respectant les goûts de chacun. On lui parle depuis son téléphone. Il mixe de vraies transitions, anime un blind test construit sur les goûts des invités, repère qui décroche, et produit un replay partageable de la soirée.

**Problème résolu** : « qu'est-ce qu'on met pour tout le monde ? ». Aujourd'hui, la personne qui tient le téléphone décide. Deezy utilise un signal implicite et partagé.

**Base scientifique** (à citer prudemment, la recherche porte sur la physiologie ; nous, on mesure le mouvement) :
- Lors de concerts (132 spectateurs, 3 concerts), une synchronisation physiologique nette apparaît entre auditeurs : rythme cardiaque, respiration, conductance de la peau.
- Elle est plus forte quand le public se sent ému ou immergé.
- Elle est prédite par des caractéristiques de la musique : tempos rapides, frontières entre sections, répétitions de phrases.
- Elle est liée à un sentiment de proximité sociale.
- Limite : une étude de 2025 montre que la synchronie moyennée sur un morceau entier ne correspond pas à l'engagement déclaré. On l'utilise donc **moment par moment**, pas comme une note globale.
- **On ne prétend pas que le cœur se cale sur le tempo** : c'est faux. On mesure des **réactions simultanées**.

### 4.2 Matériel disponible et conséquences

**On a : 3 laptops, 3 iPhones, un compte Deezer Premium.** Pas de ceinture ni de montre cardio. Les jurés viendront avec leurs propres téléphones (iPhone ou Android).

- **Pas de pouls** : l'indice repose sur le **mouvement des téléphones** et la **voix de la salle**. On ne parle pas de rythme cardiaque dans le pitch (sauf en feuille de route).
- **iPhone (Safari)** : `DeviceMotionEvent.requestPermission()` obligatoire sur un geste utilisateur (bouton « Je rejoins la soirée »). HTTPS obligatoire.
- **Écran verrouillé = plus de mesure** : une page web s'endort quand l'écran se verrouille. Utiliser l'**API Screen Wake Lock** (`navigator.wakeLock.request("screen")`, Safari 16.4+) et demander de **garder le téléphone en main** (« levez vos téléphones ! » fait partie du show).
- **Rôle des 3 laptops** : 1 = serveur + grand écran + enceinte ; 2 = poste de dev / écran secondaire (plateau blind test ou replay) ; 3 = secours (session rejouable, vidéo).
- **Option peu coûteuse** : la webcam du laptop grand écran filmant la salle, mouvement global par différence d'images (OpenCV) → signal « la salle bouge » sans téléphone. Seulement si le reste tourne.

### 4.3 Architecture d'ensemble

```
[Téléphones invités : page web via QR]          [Laptop "grand écran" + enceinte]
  - DeviceMotion (accéléromètre) + Wake Lock       - Serveur (FastAPI + WebSocket) en local
  - Bouton « parler au DJ » (push-to-talk)         - Moteur d'indice d'unisson
  - Micro → VAD local (Silero ONNX) → audio        - Choix du titre suivant (règle + le Flair)
  - Affichage perso (score, avatar)                - Lecteur Deezer (compte Premium) + mixage
            │  WebSocket (JSON + chunks audio)     - DJ vocal Gradium (TTS) + STT
            └──────────────────────────────────────┘- Front grand écran (courbes, indice, jeux, replay)
                         │
                 Gradium STT/TTS (wss)   API/SDK Deezer   LLM (routage d'intention, commentaires)
```

Stack (base de code **Deezy**, intégrée dans `track1/`, détails en §7) :
- **Backend** : Python 3.11+, FastAPI, `websockets` / `uvicorn`, `numpy`, `scipy`, `librosa`, `rapidfuzz`, client `gradium`, un SDK LLM.
- **Front** : Next.js / React, courbes en canvas ou Recharts, `qrcode`. HTTPS via `mkcert` ou tunnel (cloudflared).
- **Audio** : lecture complète via le compte Premium. ⚠️ **À vérifier dans les kits** : le SDK donne-t-il accès au **flux audio brut** (nécessaire pour caler les temps et étirer le tempo) ou seulement à un lecteur (contrôle play/pause/volume) ? Voir F3.

### 4.4 Le socle

#### 4.4.1 Session de soirée
- Le laptop héberge la session et affiche un QR code. L'invité ouvre `https://<host>/join?s=<id>`, donne son prénom et accepte le consentement (« données calculées en direct, rien n'est stocké »).
- Chaque téléphone ouvre une WebSocket et envoie à environ 10-20 Hz :
  `{type:"motion", t, ax, ay, az}` (ou un résumé déjà calculé), `{type:"vad", t, speaking:bool}` et des chunks audio quand c'est nécessaire.
- **Synchronisation des horloges** au join, façon NTP (aller-retour × N, médiane de l'offset). Indispensable pour le blind test et la synchronie.

#### 4.4.2 Indice d'unisson (mouvement + voix)
1. **Mouvement** (porte l'indice) :
   - Norme de l'accélération, moins la gravité, filtrée passe-bande de 0,5 à 5 Hz.
   - **Mouvement en rythme** de chaque invité : corrélation entre son enveloppe de mouvement et la grille de temps du morceau (beat tracking librosa).
   - **Mouvement du groupe ensemble** : corrélation moyenne par paires des enveloppes sur une fenêtre de 10 à 20 s.
2. **Voix de la salle** : niveau sonore et détection de chant ou de cris (VAD et énergie sur le micro du laptop) → bonus.

Indice à calibrer : `U = 0.6·motion_group + 0.3·motion_beat + 0.1·vocal_bonus`, ramené entre 0 et 100, lissé. Si un signal manque, on renormalise sur les signaux disponibles.

#### 4.4.3 Goûts de chacun
- **Source** : les **favoris du compte Deezer** connecté sur la Scène (GraphQL `me.favorites.artists`, cache 5 min), repli sur des suggestions du catalogue. Plus de choix d'artistes sur le téléphone (décision du 28/11).
- Connexion Deezer **par invité** : possible en théorie (PKCE, `scope=all`), mais le seul callback enregistré est `http://localhost:3000/callback` ; il faudrait que les organisateurs ajoutent l'adresse du tunnel.
- **Pool du groupe** : artistes favoris, artistes similaires et leurs tops ; **score de groupe = minimum des affinités** (« moindre misère »).
- **Exclusion** : titres et artistes **bannis des recommandations** du compte (`isBannedFromRecommendation`) écartés par le DJ. L'API n'expose pas de drapeau « IA ».
- L'onboarding vocal (`purpose: "taste"`, extraction par LLM ou règles) reste disponible côté serveur, sans écran pour l'instant.

#### 4.4.4 DJ vocal (hybride ElevenLabs + Gradium)
- **Voix** : ElevenLabs v4, voix **Simon** (casting mesuré de 6 voix FR : la plus expressive). Gradium (voix « A », meilleure prise sur 3) en secours, puis la voix du navigateur.
- **Énergie** : plancher 0,7, monte avec l'unisson, la piste, la courbe et les moments forts → `[excited]` puis `[shouting]`, mots clés étirés en mode feu.
- **Répliques** : `services/dj_lines.py` (style club, ≥ 15 FR / ≥ 5 PT par événement) ; répliques fixes pré-générées (`scripts/pregen_dj.py`).
- Le TTS diffuse sa voix pendant que la musique **baisse** (-12 dB), puis remonte. Le portugais passe par Gradium (pas encore de voix PT ElevenLabs).

#### 4.4.5 Parler au DJ
- **Mode principal : bouton « parler au DJ » sur le téléphone** (appui maintenu). Micro proche de la bouche, identité connue, et **pas d'écho de l'enceinte** (le micro du laptop entend sa propre musique, donc le mot d'activation rate en pleine soirée).
- **Bonus : « Hé Deezy »** sur le micro du laptop, seulement en mode calme (apéro, musique basse) : flux STT continu avec « Deezy » en mot-clé boosté, détection approximative dans la transcription.
- Ensuite : Gradium transcrit (`services/voice_input.py`), les regex FR/PT routent l'intention, le **LLM** en repli (sortie JSON stricte). Un « passe » ne coupe jamais le titre en cours : le suivant arrive à sa fin.

### 4.5 Features (le produit présenté au jury)

#### F1. DJ synchronie : choisir le titre suivant (cœur)
Deux étages : une **règle de score** de départ, affinée en direct par **le Flair** (le DJ qui apprend la salle).

**1. Règle de score (a priori, marche dès le premier titre)** : pour chaque titre candidat du pool du groupe,
  `score = goût_min_du_groupe × proximité(énergie du titre, énergie cible de la courbe) × prédiction_du_Flair`
  - **goût minimum du groupe** : le titre doit plaire à tout le monde (cf. 4.4.3) ;
  - **énergie cible** : donnée par la courbe de soirée (F3) ;
  - **prédiction du Flair** : l'indice d'unisson attendu pour ce titre (voir ci-dessous).

**2. Le Flair : Deezy apprend ce qui fait bouger *cette* salle** (nom technique : bandit contextuel, LinUCB ou Thompson sampling linéaire ; dans le code : `reco/flair.py`)
  - À chaque titre, il prédit l'indice d'unisson à partir des caractéristiques du titre (tempo, énergie, frontières de sections, répétitions, genre, embedding audio).
  - Après le titre, il compare avec l'indice **réellement mesuré** (en ignorant les 15 premières secondes) et ajuste ses poids.
  - Il garde une part d'exploration : de temps en temps, il tente un titre différent pour vérifier une hypothèse.
  - **A priori de départ** (tirés de la recherche) : tempo plus rapide, plus de frontières de sections et plus de répétitions → synchronie plus forte. En démo, 5 minutes ne suffisent pas pour apprendre de zéro : on part de ces a priori et on montre l'adaptation sur 3 ou 4 titres.
  - **Le rendre visible** (sinon le jury ne le voit pas) : un encart sur le grand écran, « Le Flair de Deezy : ce soir, les refrains rapides vous font bouger ensemble », et le DJ le dit à voix haute (« j'ai compris, vous aimez quand ça monte : je continue »).
- Caractéristiques de chaque titre : BPM et gain (API Deezer, à vérifier) ; énergie, onset strength et frontières de sections (librosa) ; embedding audio du dataset si les identifiants correspondent.
- Le DJ commente (« vous êtes à l'unisson depuis le refrain »).

#### F2. Blind test (« lance un blind test ! »)
- **Qui a répondu en premier** :
  - Chaque téléphone est un micro, donc l'identité est connue.
  - Un VAD local (Silero en ONNX, via `onnxruntime-web`) horodate le début de parole ; l'heure est convertie en horloge serveur.
  - Chaque micro a son flux STT Gradium. Gagne le **premier joueur dont la réponse est juste**, par ordre d'horodatage du début de parole. Crier « euh » ne prend pas la main.
- **Validation** :
  - Mots-clés boostés dans Gradium (titre, artiste et leurres de la manche).
  - Correspondance approximative avec `rapidfuzz` (titre normalisé, sans « feat. » ni parenthèses).
  - Un LLM juge les cas limites. Le changement de langue de Gradium gère les titres anglais dans une phrase en français.
- **Manches** :

| Manche | Règle |
|---|---|
| Classique | Extrait pris au milieu du morceau ; trouver titre ou artiste |
| Intro éclair | 1 s, puis 3 s, puis 5 s : moins c'est long, plus ça rapporte |
| À qui est ce son ? | Un titre tiré des goûts d'un invité ; les autres devinent lequel |
| L'année | Année de sortie ; le plus proche gagne |
| Duel | Les deux derniers du classement s'affrontent sur 3 extraits |

- **Points** :
  - 100 par bonne réponse, plus un bonus de vitesse linéaire sur 10 s.
  - Série de 3 bonnes réponses : ×1,5.
  - **Vol** : si un joueur rate un titre de ses propres goûts, les autres peuvent prendre les points.
  - -20 par mauvaise réponse.
- L'animateur chambre en s'appuyant sur les goûts (« Tom, tu écoutes ça en boucle et tu ne le reconnais pas ? »). Le grand écran ressemble à un plateau télé (buzz, scores, animations).

#### F3. Ambiance, courbe de soirée et transitions DJ (fusion des anciennes F3 et F4)
- **Courbe planifiée** : échauffement, montée, pic, redescente. Chaque titre a une **énergie cible** issue de la courbe.
- **Correction par la salle** (ancien « mode ambiance ») :
  - **Apéro** : beaucoup de conversation (VAD et niveau sonore sur le micro du laptop), peu de mouvement → on reste bas sur la courbe, volume plus faible.
  - **Piste** : mouvement synchronisé → on avance sur la courbe, énergie en hausse.
  - Petite machine à états avec hystérésis (environ 30 s) pour ne pas osciller. Le DJ annonce le changement (« ça commence à bouger, je monte le son »).
- **Transitions** (lecteur SDK, titres complets) : pas d'accès à l'audio ni à la vitesse → **fondu de volume** à l'heure serveur, titre suivant démarré au début (ou en cours de titre pour le blind test). **On finit les titres** : seules la fin naturelle ou la régie déclenchent le changement.
- Pitch : « 100 % vrais artistes, mixés par une IA », l'inverse de la musique générée.

#### F4. Replay de la soirée (« My Deezer Night »)
- Courbe de l'indice sur toute la soirée, avec les **5 moments** les plus synchronisés (titre et horodatage).
- Titre le plus chanté, vainqueur du blind test, invité le plus « dans le rythme ».
- **Top 3 des genres** (pondérés par le temps joué) et **podium des 3 plus impliqués** avec leur Deezy (synchro + mouvement).
- **Story « Wrapped »** 9:16 (PNG 1080×1920 via `html-to-image`) : pic d'unisson, genres, podium, titres ; et **playlist « Notre soirée »** enregistrée sur Deezer depuis le replay (`createPlaylist` + `addTracksToPlaylist`).
- Récap vocal du DJ. Dans la lignée de My Deezer Month, avec un côté social et viral.

#### F4 bis. Souvenirs : profil, historique des soirées et Space (ajouté le 28/11 au soir)
- **Profil** (`/deezy`, `/u/[id]` pour un ami) : son Deezy et trois stickers, le titre en écoute, onglet RÉCENT (soirées récentes, titres favoris) et onglet SPACE (ses photos, titres épinglés et mots).
- **Page d'une soirée** (`/night/[id]`), sur le même gabarit : participants, titres écoutés, Space commun, invitation, Wrapped en stories (`/night/[id]/wrapped`).
- **Moment photo** : au pic d'Unisson (ou depuis la Console), chaque téléphone a une minute pour prendre une photo. Elle garde le titre qui passait et l'Unisson de l'instant, s'affiche sur la Scène et entre dans le Space.
- **Fil** (`/deezy/feed`) : les derniers moments, un par un, avec la roue de réactions et la feuille de stickers. **Amis** (`/deezy/friends`) : les personnes avec qui on a partagé une soirée.
- Pas de comptes : l'identité est le `deezyId` gardé par le téléphone. Détail technique en §7.3.

#### F5. Repérer qui décroche
- Mouvement d'un invité sous le reste du groupe (z-score inférieur à -1) pendant plus de 2 titres → « décroché ».
- Le titre suivant est choisi en maximisant **son** goût (avec un plancher pour le groupe). Le DJ le dit (« celui-là, c'est pour Inès »).
- Grand écran : un avatar par invité qui pâlit quand il décroche et s'illumine quand il revient.

### 4.6 Feuille de route (dans le pitch, pas dans le code)

À présenter sur une slide « et ensuite ». On n'en code aucune tant que F1 à F5 ne sont pas prêtes pour la démo.

| Feature | Principe |
|---|---|
| Rapport pour les artistes | En concert ou en session live Deezer, la courbe de synchronie du public montre à l'artiste les passages qui ont fait vibrer la salle |
| Pouls et capteurs | Montres et ceintures cardio (Web Bluetooth) pour une synchronie physiologique, comme dans les études en concert |
| Le Flair entre les soirées | Le Flair garde en mémoire ce qui fait bouger **votre** groupe d'une soirée à l'autre |
| Statues musicales | La musique se coupe au hasard ; l'accéléromètre repère qui bouge encore ; le DJ élimine à voix haute |
| Dédicaces vocales | « Dédicace à Léa pour son anniv » : annonce façon radio, titre pris dans les goûts de Léa |
| Veto démocratique | 2 jokers « skip » par invité ; un « next » ne passe qu'à plusieurs voix |
| La chorale | Détection de la salle qui chante en chœur → moment gardé pour le replay |
| Manche « Fredonne-le » | Un joueur fredonne un titre reçu en secret, les autres devinent |
| Soirée bilingue | Le DJ alterne FR et PT selon les invités (clin d'œil au Brésil) |

### 4.7 Scénario de démo (5 min)

1. **Arrivée** : les jurés scannent le QR code, donnent leurs goûts à la voix ; le DJ les accueille par leur prénom.
2. **Mode piste** : « levez vos téléphones ! » ; les courbes convergent sur un refrain, l'indice d'unisson monte, le DJ commente et enchaîne avec une vraie transition.
3. **Qui décroche** : un juré arrête de bouger, le DJ lui dédie le titre suivant.
4. **« Lance un blind test ! »** (bouton parler au DJ) : 2 manches, scores à l'écran, l'animateur chambre.
5. **Replay** : la carte de la soirée s'affiche et la playlist « Notre soirée » s'enregistre sur Deezer devant le jury.

Garder une **session enregistrée rejouable** (mode `--replay session.jsonl`) sur le laptop de secours et une **vidéo de secours**.

### 4.8 Risques et parades

| Risque | Parade |
|---|---|
| Wifi invité qui isole les appareils | Serveur local + partage de connexion dédié ; tunnel HTTPS en secours |
| Téléphone qui s'endort (écran verrouillé) | Wake Lock + téléphone en main ; reconnexion automatique de la WebSocket |
| Permission DeviceMotion refusée sur iPhone | Bouton explicite au join ; message clair pour réessayer |
| Salle bruyante pour la voix | Bouton « parler au DJ » (micro proche) ; mots-clés boostés ; seuil de VAD calibré sur place |
| Lecture Deezer sans accès à l'audio brut | Transitions par fondu de volume calé sur les sections (cf. F3) |
| Trop de features | Rien de la feuille de route avant que F1 à F5 tournent en démo |
| Données personnelles | Mouvement calculé en direct, jamais stocké. Sont gardés : la présence à une soirée, les photos, mots et réactions que l'invité ajoute lui-même (`data/deezy.db`, `data/media/`, hors git). Le texte de consentement de l'onboarding le dit |

---

## 5. Planning Deezy

1. **Jusqu'à 13 h** : lecture des kits (SDK, lecture, API), confronter Deezy au scénario de démo, premier téléphone qui envoie son mouvement, première phrase du DJ en Gradium.
2. **13 h – 18 h** : socle complet (3 iPhones connectés, indice en direct, onboarding vocal, bouton parler au DJ).
3. **18 h – 20 h** : F1 (choix du titre et le Flair) et F3 (courbe, ambiance). **Point à 20 h** : niveau de transition atteignable (audio brut ou fondu).
4. **20 h – 2 h** : F2 (blind test), F5 (qui décroche), F4 (replay), transitions F3.
5. **2 h – 8 h** : sommeil en relève, corrections, session enregistrée pour le mode replay.
6. **8 h – 11 h** : au moins 3 répétitions de la démo (dont une avec des gens extérieurs), vidéo de secours, slides (avec les 3 arguments de 2.4 et la feuille de route).
7. **11 h – 12 h** : gel du code, **soumission dans `soumissions` avant 12 h**.

---

## 6. Inconnues à lever (à cocher et compléter)

- [x] Doc des kits lue → [docs/DEEZER_SDK.md](docs/DEEZER_SDK.md) ; kit TypeScript lu (PKCE, relais Pipe/CDN, init du lecteur).
- [x] Lecture complète : ✅ lecteur SDK, **sans audio brut ni vitesse** → transitions par fondu ; départ en cours de titre par `goto`.
- [ ] Connexion Deezer par invité : bloquée par le callback unique `localhost:3000` → **demander aux organisateurs** d'ajouter l'adresse du tunnel.
- [x] `bpm` et `gain` sur `Track` ✅ (BPM officiel utilisé pour les lumières). Drapeau IA : **absent** de l'API ; `isBannedFromRecommendation` utilisé.
- [x] Création de playlist : ✅ `createPlaylist` + `addTracksToPlaylist` (introspection), testé en vrai.
- [x] Gradium : ✅ (TTS, ASR, mots-clés). Limite de la clé : **3 sessions ASR simultanées** (file d'attente en place).
- [x] ElevenLabs : ✅ offre Creator (≈ 131 000 caractères / mois), modèle `eleven_v4`, voix Simon.
- [ ] **Critères du jury de la piste 1** et format de la présentation : à demander aux organisateurs.
- [x] Base de code Deezy intégrée dans `track1/` (§7).
- [x] Adaptateurs réels branchés : `PLAYER=sdk`, `TTS=elevenlabs` (+ Gradium), `STT=gradium`. *Reste : `LLM=anthropic` (clé).*
- [x] Pouls retiré de l'interface (Talal).

---

## 7. Code Deezy : commandes, architecture, conventions

> Repris du CLAUDE.md du dépôt d'origine de Deezy (commit `d04fcd2`). En cas de conflit avec les sections 1 à 6 (périmètre, capteurs, voix), **les sections 1 à 6 gagnent** : pas de pouls (pas de capteur), bouton « parler au DJ » en mode principal, « Hé Deezy » en bonus. Les commandes se lancent depuis `track1/`.

**Deezy** est un DJ de soirée vocal « imaginé pour Deezer » : il mesure à quel point les invités bougent ensemble (indice **Unisson** : mouvement, pouls, voix), choisit la suite avec les goûts de tous, se pilote en disant « Hé Deezy », et donne à chaque invité un **Deezy** (avatar 3D procédural) qui danse sur la Scène.
Cahier des charges complet : [`docs/MASTER_PROMPT.md`](docs/MASTER_PROMPT.md). Direction artistique : [`docs/DESIGN.md`](docs/DESIGN.md).

### 7.1 Règles du projet (code)

- **Tout tourne sans clé API.** Chaque intégration externe a un adaptateur factice réaliste + un adaptateur réel (squelette), choisi par `.env` (`CATALOG, PLAYER, TTS, STT, LLM, HR, MOTION`). L'API publique Deezer est réelle (cache disque + fixtures hors ligne).
- **N'invente pas une API externe** : `NotImplementedError` qui cite la doc + note dans `docs/INTEGRATIONS.md`.
- **Pas de lorem ipsum ni de « TODO » à l'écran.** Le mode factice n'est signalé que dans la Console.
- Ne jamais prétendre que le cœur se cale sur le tempo : on mesure la **synchronie entre invités**.
- Logo Deezer interdit (ni utilisé, ni redessiné, ni évoqué — pas de rangée d'ovals en cœur). Signature : « Deezy » tout court (décision de Tom, 29/11 : plus de « imaginé pour Deezer »).
- UI : invoquer le skill `art-direct-frontend` avant tout nouvel écran ; critique en navigateur (390/1440, Scène à 1920).
- Code et identifiants en anglais ; UI, répliques du DJ, docs et commits en français.

### 7.2 Commandes (depuis `track1/`, Linux, WSL ou macOS)

```bash
make install        # uv sync + pnpm install
make dev            # API :8000 + Next :3000 + proxy unique :8080 → ouvrir http://localhost:8080
make test           # pytest + vitest       |  make e2e   # Playwright de bout en bout
make lint           # ruff + mypy + eslint + tsc + prettier  |  make fmt
make gen-protocol   # Pydantic → packages/protocol/schema.json → apps/web/src/protocol/messages.ts
make precompute     # catalogue Deezer + analyse librosa → data/cache/
make tunnel         # URL HTTPS publique (cloudflared) affichée dans le QR de la Scène
```

Depuis Windows (Git Bash) : `MSYS_NO_PATHCONV=1 wsl.exe -d Ubuntu --cd /home/wass/deezy -- bash -l -s <<'EOF' … EOF` (pnpm est dans `~/.local/bin`). Python 3.12 via uv (`apps/api/.python-version`).
Captures de dev : `node apps/web/scripts/shot.mjs <url> <png> [largeur] [hauteur] [attente]`.

Depuis Windows natif (PowerShell, sans WSL) :
- `pnpm` s'appelle `corepack pnpm`, Python est dans `apps\api\.venv\Scripts\`. Le port 8080 est réservé par Hyper-V : mettre `EDGE_PORT=8888`.
- Installer le SDK Deezer : pnpm 10 refuse `${JFROG_TOKEN}` dans le `.npmrc` du projet (401). Faire une fois `corepack pnpm config set "//deezerpps.jfrog.io/artifactory/api/npm/web-sdk/:_authToken" <jeton>`, puis `corepack pnpm install`.
- Lancer : `corepack pnpm exec concurrently -k "apps\api\.venv\Scripts\uvicorn.exe deezy_api.main:app --app-dir apps/api --host 0.0.0.0 --port 8000" "corepack pnpm --filter web exec next dev --port 3000" "node scripts/edge-proxy.mjs"`.
- Tunnel : `powershell -ExecutionPolicy Bypass -File scripts/tunnel.ps1` (cloudflared via `winget install --id Cloudflare.cloudflared`).
- Tests : `$env:STT="browser"; $env:TTS="browser"; $env:LLM="rules"` puis `apps\api\.venv\Scripts\pytest.exe -q` (depuis `apps/api`), `corepack pnpm --filter web exec tsc --noEmit`, `corepack pnpm --filter web test` (`tokens.test.ts` échoue sous Windows à cause des fins de ligne CRLF, sans gravité).
- Soirées de test : une soirée créée par `POST /api/parties` continue de jouer et de synthétiser les répliques du DJ (Gradium) jusqu'au redémarrage du back, même sans invité. Couper la voix dès la fin du test : commande Console `flag.set` avec `{flag: "dj_voice", value: false}`.
- Captures Playwright : écrire dans un dossier `track1/.tmp-*` (ignoré par git, disque H:), pas dans `%TEMP%` : le disque C: de ce poste est plein.
- Télécommande : le contenu de `RemoteFrame` est dans un bloc `.rise-in`, qui sert de repère aux éléments `position: fixed`. Un calque plein écran passe par les props `backdrop` ou `overlay` de `RemoteFrame`.

### 7.3 Architecture du code

```
apps/api/deezy_api/   FastAPI + WebSocket. protocol.py = source de vérité des messages.
  party.py            une soirée : clients, invités, dispatch des messages, tick 4 Hz
  services/*.py       un module par service ; chacun expose attach(party) branché par services/wiring.py
  adapters/*.py       catalogue, TTS, STT, LLM (factice + réel)
  services/memories.py  souvenirs : présence, réactions, moment photo, archivage du bilan (night_id stable)
  memories_db.py      tables des souvenirs (soirées, présences, cartes du Space, réactions, stickers)
  routes_memories.py  REST : /api/deezy/{id}/feed, /api/nights/{id}, photos, cartes, réactions
apps/web/src/
  app/                routes : / · /stage/[code] · /join/[code] · /console/[code] · /radio/[code] · /replay/[id]
                      souvenirs : /deezy · /deezy/feed · /deezy/friends · /deezy/nights · /u/[id] · /night/[id] · /night/[id]/wrapped
  components/memories/  écrans Souvenirs (gabarit commun, Space, moment, feuille de stickers)
  design/tokens.ts    tokens uniques (→ app/tokens.css via `pnpm gen:tokens`, et import direct en 3D)
  lib/                ws.ts (connexion + synchro horloge), clock.ts, beatclock.ts, api.ts
  store/party.ts      état temps réel (Zustand) alimenté par la connexion
  protocol/messages.ts  GÉNÉRÉ — ne pas modifier
scripts/edge-proxy.mjs  proxy unique /api,/ws → :8000, reste → :3000
```

- Enveloppe WS : `{v:1, type, ts, data}` en camelCase ; validée par Pydantic côté back, garde de type générée côté front.
- Horodatage métier en **temps serveur** (synchro NTP : 8 pings, médiane des 4 meilleurs RTT, toutes les 30 s).
- Vrais téléphones, invités simulés et sessions rejouées passent tous par `Party.dispatch` (même chemin d'ingestion).
- Les hooks de tick s'exécutent dans l'ordre d'attache : signal → indice → décrochage → ambiance → courbe.

### 7.4 Conventions

- Python : typage strict (mypy), ruff (lint + format), structlog. Tests dans `apps/api/tests` avec signaux synthétiques.
- TS : strict + `noUncheckedIndexedAccess`, ESLint, Prettier. Tests unitaires `*.test.ts` (vitest).
- Après toute modif de `protocol.py` : `make gen-protocol`. Après toute modif de `tokens.ts` : `pnpm --filter web gen:tokens`.
- Couleurs : chaque couleur désigne une chose (violet = Unisson, acid = le temps / mouvement, orange = décrochage, teal = voix / DJ). Secondaires ≤ 30 % de surface.
- Jalons (MASTER_PROMPT §13) : tests verts + lint propre + commit en français par jalon.

### 7.5 Sous Windows (PowerShell, sans pnpm/uv dans le PATH)

- Le port **8080 peut être pris par Oracle (TNSLSNR)** : lancer le proxy unique sur 8081 (`$env:EDGE_PORT='8081'; node scripts/edge-proxy.mjs`) et **démarrer l'API avec le même `EDGE_PORT=8081`** (adresse réseau local du QR). Sur le poste seul, `http://localhost:3000` suffit (Next réécrit `/api`, `ws.ts` vise `:8000`).
- Tunnel HTTPS (iPhone) : `cloudflared tunnel --no-autoupdate --url http://localhost:8081`, puis écrire l'URL affichée dans `data/.tunnel_url` (le QR la prend en priorité). Un tunnel arrêté laisse ce fichier : l'API l'ignore dès que le nom ne se résout plus (`settings._host_resolves`), le QR repasse sur le réseau local.
- API : `apps/api> .\.venv\Scripts\python.exe -m uvicorn deezy_api.main:app --host 0.0.0.0 --port 8000` ; tests : `.\.venv\Scripts\python.exe -m pytest -q`.
- Web : `apps/web> .\node_modules\.bin\next.cmd dev -p 3000 -H 0.0.0.0` ; `tsc.cmd --noEmit`, `eslint.cmd src`, `vitest.cmd run`.
- E2E : `$env:E2E_BASE_URL='http://localhost:3000'; .\node_modules\.bin\playwright.cmd test` ; parcours Soirée complet : `track1> node .tmp-shaker/flow2.mjs http://localhost:3000`.

### 7.6 Vidéo de lancement / démo (outils installés le 29/11)

- **`C:` est plein** : tout passe par `H:`. Avant toute commande vidéo : `. .\.tmp-video-tools\env.ps1` (caches, TEMP, modèles et Chrome headless sur `H:`, télémétrie HyperFrames coupée, UTF-8).
- **Remotion** (4.0.545) : projet existant `pitch/` (15 scènes du deck). `npx remotion still|render src/index.ts <id> <sortie>`.
- **HyperFrames** : `hf <commande>` (fonction définie par `env.ps1`, épinglée sur 0.9.80 ; les versions plus récentes ont moins de 7 jours).
- **rea-video** : `rea-video <commande>` (venv `.tmp-video-tools/.venv`) pour décortiquer une vidéo de référence.
- **Skills** : `.devin/skills/` (hyperframes, hyperframes-cli, hyperframes-registry, media-use, reverse-any-video, style-sampling, remotion-to-hyperframes, remotion-motion-graphics, rea-video).
- `.tmp-video-tools/` est ignoré par git (`.tmp-*`) : clones des trois dépôts, venv, caches, essais.