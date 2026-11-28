# CLAUDE.md — Hackathon Deezer × Unaite × Gradium (28-29 novembre 2026, Paris)

> Fichier de contexte pour Claude Code. Il rassemble tout ce que l'équipe sait sur le hackathon, les règles, les sponsors, la concurrence, et nos deux projets : **Unisson** (piste 1, expérience audio) et le **Data Challenge** (piste 2, recommandation de playlists).
> Lis ce fichier en entier avant de coder. En cas de doute entre ce fichier et la doc officielle des kits, **la doc officielle gagne** : mets alors ce fichier à jour.

---

## 0. TL;DR

- **Événement** : hackathon Deezer × Unaite, avec Gradium (IA vocale) comme sponsor. 15 équipes de 4, sur place, nuit comprise.
- **Fin du code : dimanche 29 novembre à 12 h.** Soumission dans le salon Discord `soumissions` **avant** midi. Un rendu en retard n'est pas évalué.
- **On participe aux deux pistes :**
  1. **Piste « new-gen audio experience »** → projet **Unisson**, un DJ de soirée vocal qui mesure à quel point les invités vibrent ensemble (mouvement, pouls, voix) et choisit la suite avec les goûts de tous. Il se pilote avec « Hé Unisson » et embarque un blind test multijoueur.
  2. **Piste « Data challenge »** → **continuation de playlists** : recommander 50 morceaux par playlist, en excluant ceux déjà fournis. Métriques NDCG@50 et Recall@50. **Une soumission valide par heure et par équipe.**
- **Contraintes clés** : le code doit être écrit pendant le hackathon (règle 3). Les données Deezer sont réservées au hackathon : **jamais de dataset, de token ou de `.env` dans git ou sur un salon public** (règle 4).

---

## 1. L'événement

### 1.1 Description officielle (résumé)

« What if the next feature you use on your music app was one you built? » Deux jours pour repenser l'expérience musicale avec Deezer. Deux pistes :

- **The new-gen audio experience** : travailler l'expérience des utilisateurs et des artistes, imaginer de nouvelles façons de créer des playlists, d'interagir avec la musique et les artistes. Les modèles vocaux de **Gradium** sont disponibles.
- **Data challenge** : travailler sur de la big data dans un challenge compétitif conçu par les équipes d'Unaite et de Deezer.

Équipes de 3 à 4 (en pratique 4), sur place les deux jours, pas de distanciel. Le site reste ouvert la nuit, la nourriture est fournie.

### 1.2 Planning

| Quand | Quoi |
|---|---|
| Samedi 9 h 30 | Accueil |
| Samedi 10 h | Ouverture, début du code |
| Samedi soir | Code + Night Party |
| **Dimanche 12 h** | **Fin du code, soumission obligatoire** |
| Dimanche après-midi | Jury |
| Dimanche 16 h – 17 h | Clôture |
| Dimanche 18 h | Pot |

### 1.3 Infos pratiques

- Entrées et sorties accompagnées par le staff : limiter les allers-retours. Tout matériel (capteurs, câbles, multiprises) doit être sur place.
- Repas en buffet (options végé et halal).
- Wifi invité et prises sur place. **Le wifi invité peut bloquer le trafic local ou entre appareils** : prévoir un partage de connexion dédié pour la démo.

### 1.4 Règles (texte officiel, condensé)

1. **Respect** : bienveillance envers tous, aucun harcèlement ni discrimination.
2. **Équipes** : 4 personnes.
3. **Projet** : le code doit être développé pendant le hackathon. Librairies, APIs et modèles open source autorisés.
4. **Données Deezer** : SDK, APIs et dataset réservés au hackathon, sans redistribution ni publication du dataset.
5. **Comptes Premium** : un compte Deezer Premium par équipe, à usage exclusif de l'équipe.
6. **Accès au site** : entrées et sorties accompagnées par le staff Unaite.
7. **Rendu** : soumission dans le salon `soumissions` avant la fin du code (dimanche midi). Un rendu en retard n'est pas évalué.
8. **Jury** : décisions définitives.
9. **Droit à l'image** : accepté en likant le message des règles (opposition possible via contact@unaite.fr).

**Conséquences pour le code :**
- Le dépôt git reste **privé**. `.gitignore` doit exclure `data/`, `*.parquet`, `*.csv` de données, `*.npy` et `*.npz` d'embeddings, `.env`, `secrets*`, `tokens*`.
- Ne jamais afficher de token, mot de passe ou code d'équipe dans les logs, captures d'écran ou slides.
- Utiliser librement les bibliothèques et modèles open source (librosa, implicit, LightGBM, Silero VAD, openWakeWord…).

---

## 2. Accès et ressources

### 2.1 Piste 1 : API, SDK, compte Premium (portail Unaite × Deezer)

Procédure (une seule personne par équipe, avec le rôle « Participants ») :
1. Dans `#general`, taper `/acces creer`, choisir le bot « Unaite x Deezer - Acces », renseigner le nom de l'équipe.
2. Le bot répond (visible uniquement par toi, dans le salon) avec le **code équipe** et le **mot de passe**. À partager uniquement avec l'équipe.
3. Portail : `https://unaite.deezer.events/redeem` → API, jeton JFrog, fichier `.env`, lien vers le dataset.
4. Guides et kits Python, TypeScript, iOS et Android : `https://unaite.deezer.events/docs` (protégé par mot de passe).
5. Dataset (portail) : `https://unaite.deezer.events/dataset`.
   - Jeu principal : **9,53 Go** (playlists d'entraînement, test-input, métadonnées des tracks).
   - Embeddings audio : **43,38 Go**, optionnels.
   - Script Python de téléchargement fourni (reprise après interruption, vérification des fichiers). Liens valables 6 h. Une copie par équipe suffit.

Commandes utiles : `/acces retrouver` (retrouver le code), `/aide`. Ne pas créer un deuxième lot pour la même équipe. Support : `#support-technique`. Les comptes Premium apparaissent dans le portail après provisionnement.

> ⚠️ Le jeton JFrog suggère que les SDK sont des paquets privés (pip, npm, Maven ou CocoaPods) servis par un registre JFrog Artifactory. La configuration du registre est dans la doc des kits. **À lire en priorité.**

### 2.2 Piste 2 : plateforme du Data Challenge

1. **Connexion** : `/datachallenge auth` (en DM avec le bot ou dans un salon autorisé). Identifiant et mot de passe reçus en privé → `https://hackdeezer.unaite.fr/login`.
2. **Équipe** : Mon équipe → Membres (ou `/datachallenge team create`, `/datachallenge team invite`, `/datachallenge team join`). 4 personnes maximum. Une fois l'équipe complète, **demander à un admin de la valider**.
3. **Infos** : `https://hackdeezer.unaite.fr/info` (explications, format du CSV, métriques NDCG@50 et Recall@50, **script d'évaluation** et **notebook de départ**).
4. **Données** : une fois l'équipe validée, Mon équipe → Jeux de données, ou `/datachallenge download` → liens personnels par DM, **valables 3 h**.
5. **Soumission** : CSV dans Mon équipe → Mes soumissions. **Quota : 1 soumission valide par heure et par équipe.** Un CSV refusé peut être corrigé et renvoyé tout de suite (il ne consomme pas le quota). Scores sur la page, ou `/datachallenge submissions`.
6. **Classement** : `https://hackdeezer.unaite.fr/leaderboard` ou `/datachallenge leaderboard`.

### 2.3 Gradium (sponsor, IA vocale)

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

## 3. Contexte marché : ce que le jury veut entendre

### 3.1 Deezer, positionnement en 2026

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

### 3.2 La concurrence (ce qui est déjà pris)

- **Spotify** :
  - AI DJ (requêtes vocales et texte, bouton DJ sur l'accueil) et Prompted Playlist (2025-2026).
  - **SongDNA** (mars 2026, données WhoSampled) : collaborateurs, samples, reprises.
  - About the Song.
  - Messages, Listening Activity et **Request to Jam** (janvier 2026) ; Jam (écoute de groupe).
  - Intégration dans ChatGPT.
- **Apple Music** : intégré à ChatGPT, SharePlay. **Shazam** est aussi une app dans ChatGPT.
- **Tidal** : crédits interactifs, « Live » (sessions de DJ entre amis).
- **Endel** et **Brain.fm** : musique fonctionnelle et physiologie.
- Déjà vu en hackathon Deezer : la recommandation à partir d'une journée racontée à la voix (Musicathon 2018). En 2016, Deezer a aussi proposé au Sónar+D le défi « observer une foule pour piloter un flux musical en direct », ce qui montre que l'idée d'Unisson leur parle.

**À éviter** : la playlist par prompt, un DJ IA générique, l'exploration de crédits et samples, l'identification par fredonnement seul.

### 3.3 Fil rouge du pitch (piste 1)

1. **100 % vrais artistes** : aucune génération musicale, uniquement le catalogue Deezer, et des transitions mixées à partir de vrais morceaux.
2. **Social et contrôle** : la musique choisie par et pour tout le groupe, pas par celui qui tient le téléphone.
3. **Gradium utilisé à fond** : fin de tour sémantique, mots-clés boostés, Voice Design, changement de langue en pleine phrase, portugais.
4. **France et Brésil**.

---

## 4. Historique des idées (pour ne pas refaire le débat)

| Idée | Statut | Raison |
|---|---|---|
| Unisson (synchronisation physiologique du groupe) | ✅ **Projet principal** | Effet démo fort, inédit sur un catalogue réel, social |
| Blindé (blind test vocal multijoueur) | ✅ **Intégré à Unisson** comme mode « Hé Unisson, blind test » | Le jury joue, Gradium au centre |
| Lalala (détective vocal pour retrouver une chanson) | 🟡 Recyclé en manche bonus « Fredonne-le » | Peu adapté à une soirée ; SongCatcher fait déjà le fredonnement |
| La voix de l'artiste (clonage et traduction FR→PT) | ❌ | Trop simple pour 4 personnes et 15 h |
| Juste Surprise (curseur surprise / incertitude, Cheung 2019) | ❌ | Trop proche d'un papier de recherche |
| Passerelles (liens sample, producteur, featuring) | ❌ | Spotify SongDNA et les crédits Tidal le font déjà |
| Résonance (respiration guidée, VFC par webcam) | ❌ | VFC par webcam peu fiable ; Endel et Brain.fm existent déjà |
| Bande-son d'une vie (Alzheimer) | ❌ | Niche, démo jouée, sujet santé délicat |

---

## 5. PISTE 1 — Unisson, le DJ de soirée qui écoute la salle

### 5.1 Pitch

Unisson est un DJ de soirée vocal. Il mesure en direct à quel point les invités réagissent **ensemble** (mouvement, pouls, voix), puis choisit le morceau suivant pour maximiser ce moment partagé, en respectant les goûts de chacun. On le pilote à la voix (« Hé Unisson… »). Il anime un blind test construit sur les goûts des invités, repère qui décroche, et produit un replay partageable de la soirée.

**Problème résolu** : « qu'est-ce qu'on met pour tout le monde ? ». Aujourd'hui, la personne qui tient le téléphone décide. Unisson utilise un signal implicite et partagé.

**Base scientifique** (à citer prudemment) :
- Lors de concerts (132 spectateurs, 3 concerts), une synchronisation physiologique nette apparaît entre auditeurs : rythme cardiaque, respiration, conductance de la peau.
- Elle est plus forte quand le public se sent ému ou immergé.
- Elle est prédite par des caractéristiques de la musique : tempos rapides, frontières entre sections, répétitions de phrases.
- Elle est liée à un sentiment de proximité sociale.
- Limite : une étude de 2025 montre que la synchronie moyennée sur un morceau entier ne correspond pas à l'engagement déclaré. On l'utilise donc **moment par moment**, pas comme une note globale.
- **On ne prétend pas que le cœur se cale sur le tempo** : c'est faux. On mesure des **réactions simultanées**.

### 5.2 Architecture d'ensemble

```
[Téléphones invités : page web via QR]          [Laptop "grand écran" + enceinte]
  - DeviceMotion (accéléromètre)                   - Serveur (FastAPI + WebSocket) en local
  - Web Bluetooth Heart Rate (ceinture/montre)     - Moteur d'indice Unisson
  - (option) PPG caméra + flash                    - Recommandation (pool de goûts + bandit)
  - Micro → VAD local (Silero ONNX) → audio        - Lecteur audio (SDK Deezer / extraits) + mixage
  - Affichage perso (score, avatar)                - DJ vocal Gradium (TTS) + mot d'activation + STT
            │  WebSocket (JSON + chunks audio)     - Front grand écran (courbes, indice, jeux, replay)
            └──────────────────────────────────────┘
                         │
                 Gradium STT/TTS (wss)   API/SDK Deezer   LLM (routage d'intention, commentaires)
```

Stack suggérée (à ajuster après lecture des kits) :
- **Backend** : Python 3.11+, FastAPI, `websockets` / `uvicorn`, `numpy`, `scipy`, `librosa` (et éventuellement `madmom`), `rapidfuzz`, client `gradium`, un SDK LLM.
- **Front** : TypeScript, Vite et React (ou Svelte), canvas ou Recharts pour les courbes, `qrcode`. Web Bluetooth et DeviceMotion exigent **HTTPS** : utiliser `mkcert` ou un tunnel (cloudflared, ngrok).
  - iOS : `DeviceMotionEvent.requestPermission()` est obligatoire, sur un geste utilisateur.
  - **Web Bluetooth n'existe pas sur Safari iOS** : les invités sur iPhone utilisent la PPG caméra, ou on appaire leur ceinture à un téléphone Android ou au laptop.
- **Audio** : lecture via le SDK Deezer si la lecture complète est possible ; sinon extraits `preview` de 30 s mixés côté laptop (Web Audio API ou `pydub` / `sounddevice`).

### 5.3 Le socle (5 briques)

#### 5.3.1 Session de soirée
- Le laptop héberge la session et affiche un QR code. L'invité ouvre `https://<host>/join?s=<id>`, donne son prénom et accepte le consentement (« données calculées en direct, rien n'est stocké »).
- Chaque téléphone ouvre une WebSocket et envoie à environ 10-20 Hz :
  `{type:"motion", t, ax, ay, az}` (ou un résumé déjà calculé), `{type:"hr", t, bpm, rr:[...]}`, `{type:"vad", t, speaking:bool}` et des chunks audio quand c'est nécessaire.
- **Synchronisation des horloges** au join, façon NTP (aller-retour × N, médiane de l'offset). Indispensable pour le blind test et la synchronie.

#### 5.3.2 Capteurs et indice Unisson
Trois signaux, du plus robuste au plus fragile.

1. **Mouvement** (porte l'indice) :
   - Norme de l'accélération, moins la gravité, filtrée passe-bande de 0,5 à 5 Hz.
   - **Mouvement en rythme** de chaque invité : corrélation entre son enveloppe de mouvement et la grille de temps du morceau (beat tracking librosa).
   - **Mouvement du groupe ensemble** : corrélation moyenne par paires des enveloppes sur une fenêtre de 10 à 20 s.
2. **Pouls** :
   - Pour chaque personne : FC lissée moins sa ligne de base (médiane glissante sur 2 min).
   - Synchronie = corrélation moyenne par paires des dérivées (ou des écarts) sur **20 à 30 s glissantes**. Ignorer les valeurs aberrantes (sauts de plus de 30 bpm en 1 s).
3. **Voix de la salle** : niveau sonore et détection de chant ou de cris (VAD et énergie sur le micro du laptop, ou Gradium) → bonus.

Exemple d'indice à calibrer : `U = 0.5·motion_group + 0.2·motion_beat + 0.2·hr_sync + 0.1·vocal_bonus`, ramené entre 0 et 100, lissé. Si un capteur manque, on renormalise sur les capteurs disponibles.

**Capteurs de pouls par niveau :**

| Niveau | Capteur | Fiabilité | Connexion |
|---|---|---|---|
| A (principal) | Ceinture cardio (Polar H10, Garmin HRM, Decathlon) | Très bonne, donne les intervalles RR | Web Bluetooth, service `heart_rate` (0x180D), caractéristique `heart_rate_measurement` (0x2A37) |
| B | Montre qui diffuse son pouls (Garmin, Polar, Coros, certaines Amazfit) | Bonne | Même service ; l'Apple Watch demande une app tierce |
| C | Doigt sur la caméra arrière et le flash | Correcte si immobile | getUserMedia + torch, moyenne du canal rouge, filtre de 0,7 à 3 Hz |
| D (secours) | Webcam face au visage (rPPG) | Faible en salle | Illustration seulement |

Décodage de la mesure BLE 0x2A37 : bit 0 du flag = FC en uint16 ou uint8 ; bit 4 = intervalles RR présents (uint16, en unités de 1/1024 s).

#### 5.3.3 Goûts de chacun
- **Onboarding vocal de 20 s** : « Dis-moi 3 artistes que tu adores et 1 que tu ne supportes pas. » Gradium STT → un LLM extrait les entités → la recherche Deezer les résout en artistes → on étend avec les artistes similaires et leurs top tracks.
- Si les kits le permettent : **connexion au compte Deezer** de chaque invité (favoris, historique, Flow).
- **Pool du groupe** : union des candidats.
  - Affinité d'un invité pour un titre : similarité de son artiste avec ses artistes préférés (cosinus d'embeddings audio et artistes si disponibles, sinon graphe des artistes similaires).
  - **Score de groupe = minimum des affinités** (« moindre misère »), et 0 si l'artiste a été rejeté par un invité.
  - Exclure les titres étiquetés IA si l'API expose ce drapeau. C'est l'argument Deezer.

#### 5.3.4 DJ vocal (Gradium)
- Voix créée avec **Voice Design** : « animateur de soirée français, 30 ans, énergique, chaleureux, léger accent parisien ».
- Le TTS diffuse sa voix pendant que la musique **baisse** (ducking à environ -12 dB), puis remonte.
- Le DJ peut être interrompu. Les textes viennent d'un LLM, à partir de l'état de la soirée (indice, qui décroche, scores), et restent courts : 1 ou 2 phrases.
- Il peut passer au **portugais** si un invité l'a choisi.

#### 5.3.5 Mot d'activation « Hé Unisson »
- **Version simple** : flux STT continu sur le micro du laptop, avec « Unisson » en mot-clé boosté, et détection par regex ou correspondance approximative dans la transcription.
- **Version propre** : **openWakeWord** entraîné sur des exemples synthétiques de « Hé Unisson » générés avec le **TTS Gradium** (plusieurs voix de Voice Design, avec bruit ajouté). C'est un usage malin de l'API, à mettre en avant dans le pitch.
- Après activation : on capte la commande jusqu'à la fin de tour sémantique de Gradium, puis un **LLM route l'intention** vers `blind_test.start`, `skip`, `veto`, `dedicace(name)`, `ambiance(calme|danse)`, `statues`, `replay`, etc. (sortie JSON stricte).

### 5.4 Features indispensables (le produit présenté au jury)

#### F1. DJ synchronie (cœur)
- Caractéristiques de chaque titre :
  - BPM et gain (API Deezer, à vérifier) ;
  - énergie, onset strength et frontières de sections (librosa sur l'extrait) ;
  - embedding audio (dataset, si les identifiants correspondent) ;
  - affinité minimale du groupe.
- **Bandit contextuel** (LinUCB ou Thompson sampling linéaire) qui prédit l'indice Unisson moyen du prochain titre.
- A priori de départ : tempo plus rapide, plus de frontières de sections et plus de répétitions donnent une synchronie plus forte.
- Récompense : l'indice mesuré pendant le titre, en ignorant les 15 premières secondes.
- En démo, impossible d'apprendre vraiment en 5 minutes : **a priori précalculés** et adaptation visible sur 3 ou 4 titres.
- Le DJ commente (« vous êtes à l'unisson depuis le refrain »).

#### F2. « Hé Unisson, lance un blind test » (mode Blindé)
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

#### F3. Mode ambiance
- **Apéro** : beaucoup de conversation (VAD et niveau sonore sur le micro du laptop), peu de mouvement → énergie et volume en baisse, titres plus calmes.
- **Piste** : mouvement synchronisé et pouls en hausse → énergie en hausse.
- Une petite machine à états avec hystérésis (environ 30 s) évite d'osciller. Le DJ annonce le changement de mode.

#### F4. Courbe de soirée et vraies transitions de DJ
- **Courbe planifiée** : échauffement, montée, pic, redescente. Chaque titre a une énergie cible issue de la courbe, corrigée en direct par l'indice.
- **Transitions** :
  - Beat tracking et détection de sections (`librosa.beat.beat_track`, `librosa.segment` ou madmom).
  - Ajustement de tempo de ±6 % au maximum (time-stretch avec `librosa.effects.time_stretch` ou `pyrubberband`), en précalcul.
  - Fondu sur 8 ou 16 temps, calé sur une fin de phrase.
- Pitch : « 100 % vrais artistes, mixés par une IA », l'inverse de la musique générée.
- **Dépend de la lecture complète via le SDK.** Avec seulement des extraits de 30 s : transitions courtes entre extraits. **Ne démarrer qu'au point de décision de samedi 20 h**, si le socle est stable.

#### F5. Replay de la soirée (« My Deezer Night »)
- Courbe de l'indice sur toute la soirée, avec les **5 moments** les plus synchronisés (titre et horodatage).
- Titre le plus chanté, vainqueur du blind test, invité le plus « dans le rythme ».
- **Carte au format story** (1080×1920, en PNG via canvas ou `html-to-image`) et **playlist « Notre soirée »** enregistrée sur Deezer via l'API ou le SDK.
- Récap vocal du DJ. Dans la lignée de My Deezer Month, avec un côté social et viral.

#### F6. Repérer qui décroche
- Mouvement et variation du pouls d'un invité sous le reste du groupe (z-score inférieur à -1) pendant plus de 2 titres → « décroché ».
- Le titre suivant est choisi en maximisant **son** affinité (avec un plancher pour le groupe). Le DJ le dit (« celui-là, c'est pour Inès »).
- Grand écran : un avatar par invité qui pâlit quand il décroche et s'illumine quand il revient.

### 5.5 Features bonus (seulement si F1 à F6 tournent ; sinon, feuille de route dans le pitch)

| Feature | Principe | Effort |
|---|---|---|
| Statues musicales | « Hé Unisson, statues ! » : la musique se coupe au hasard ; l'accéléromètre repère qui bouge encore ; le DJ élimine à voix haute | Faible |
| Dédicaces vocales | « Hé Unisson, dédicace à Léa pour son anniv » : annonce façon radio, titre pris dans les goûts de Léa | Faible |
| Veto démocratique | 2 jokers « skip » par invité ; un « next » ne passe qu'à plusieurs voix ; le DJ arbitre et chambre | Faible |
| La chorale | Détection de la salle qui chante en chœur → bonus d'indice et moment gardé pour le replay | Moyen |
| Manche « Fredonne-le » | Un joueur reçoit un titre en secret et le fredonne, les autres devinent (l'idée Lalala adaptée à la soirée) | Faible |
| Soirée bilingue | Le DJ alterne FR et PT selon les invités (clin d'œil au Brésil) | Faible |
| Rapport pour les artistes | Pendant une session live Deezer, la courbe de synchronie du public montre à l'artiste les passages qui ont fait vibrer la salle | Moyen |

### 5.6 Scénario de démo (5 min)

1. **Arrivée** : les jurés scannent le QR code, donnent leurs goûts à la voix ; le DJ les accueille par leur prénom.
2. **Mode piste** : 4 courbes à l'écran convergent sur un refrain, l'indice Unisson monte, le DJ commente et fait une transition.
3. **Qui décroche** : un juré arrête de bouger, le DJ lui dédie le titre suivant.
4. **« Hé Unisson, blind test ! »** : 2 manches, scores à l'écran, l'animateur chambre.
5. **Replay** : la carte de la soirée s'affiche et la playlist « Notre soirée » s'enregistre sur Deezer devant le jury.

Mettre la ceinture ou la montre à 2 membres de l'équipe et 2 jurés. Garder une **session enregistrée rejouable** (mode `--replay session.jsonl`) et une **vidéo de secours**.

### 5.7 Risques et parades

| Risque | Parade |
|---|---|
| Capteurs Bluetooth qui décrochent | Tester l'appairage samedi matin ; reconnexion automatique ; mode replay |
| Synchronie du pouls faible sur des extraits courts | Le mouvement porte l'indice ; le pouls vient en complément |
| Wifi invité qui isole les appareils | Serveur local + partage de connexion dédié ; tunnel HTTPS en secours |
| Safari iOS sans Web Bluetooth | PPG caméra pour les iPhone, ou ceinture appairée à un Android |
| Salle bruyante pour la voix | Casque-micro en secours ; seuil de VAD calibré sur place ; mots-clés boostés |
| Trop de features | Aucun bonus avant le point de décision de samedi 20 h |
| Données de santé | Calcul en direct, rien de persistant sauf l'indice agrégé ; consentement à l'écran |

---

## 6. PISTE 2 — Data Challenge : continuation de playlists

### 6.1 Énoncé (ce qu'on sait)

- **Tâche** : pour chaque playlist de test, recommander **50 morceaux**, **en excluant les morceaux déjà fournis** dans la playlist.
- **Métriques** : **NDCG@50** et **Recall@50**. Vérifier sur la page Info laquelle sert au classement et comment les ex-aequo sont départagés.
- **Données** : playlists d'entraînement, `test-input` (playlists partielles à compléter), métadonnées des tracks (9,53 Go) ; embeddings audio en option (43,38 Go).
- Fournis : **script d'évaluation** et **notebook de départ** (page Info). Le format exact du CSV est sur la page Info.
- **Quota : 1 soumission valide par heure.** De samedi environ 12 h à dimanche 12 h, ça fait **au maximum une vingtaine de soumissions**. Chacune compte.

> ⚠️ Claude Code : **ne devine pas le schéma.** Commence par inspecter les fichiers (`pyarrow`/`polars` : colonnes, types, tailles, nombre de playlists, distribution des longueurs, nombre de tracks uniques, présence de titres de playlist, d'artistes, d'albums, de dates). Puis lis le notebook de départ et le script d'évaluation, et **réutilise exactement leur format de sortie et leur calcul de métrique**.

### 6.2 Méthode

1. **Validation locale fidèle** :
   - Reproduire le protocole du test-input : même distribution du nombre de seeds, même manière de masquer (début de playlist ou tirage aléatoire ?) → l'inférer en comparant `test-input` aux playlists d'entraînement.
   - Construire un split « val » à partir de l'entraînement avec ce protocole, puis évaluer avec **le script officiel**.
   - On ne soumet que ce qui bat le meilleur score local.
2. **Baselines rapides** (à soumettre tôt, pour verrouiller un score) :
   - Popularité globale, en excluant les seeds.
   - **Item-kNN** par co-occurrence dans les playlists (cosinus ou BM25 sur la matrice playlist × track, `scipy.sparse`) : somme des similarités aux seeds.
   - Popularité des artistes et albums des seeds (« plus de titres des mêmes artistes »).
3. **Modèles forts de génération de candidats** :
   - **EASE** (Steck 2019) : très fort en continuation de playlists. Fermé, une inversion de matrice. Limiter aux 30 000 à 60 000 tracks les plus fréquentes, sur GPU si possible.
   - **ALS implicite** (`implicit`, GPU si disponible) ou **RP3beta**.
   - **Modèle séquentiel** (SASRec ou GRU4Rec) si l'ordre des playlists compte.
   - **Cold start** (playlists avec 0 à 2 seeds, ou titre seul) : titre de playlist → LLM ou embeddings texte → recherche de tracks ; embeddings audio des seeds (kNN avec FAISS) ; artistes et albums.
4. **Re-ranking** (gros gain en général) :
   - Pour chaque playlist, réunir environ 300 à 1 000 candidats (union d'EASE, item-kNN, ALS, artistes et popularité).
   - **LightGBM LambdaRank** (objectif `lambdarank`, métrique `ndcg@50`). Features :
     - scores et rangs de chaque générateur ;
     - popularité ;
     - même artiste ou même album qu'un seed (et combien de fois) ;
     - similarité audio moyenne et maximale aux seeds ;
     - longueur de la playlist ;
     - écart d'année ou de BPM aux seeds, si disponibles.
   - Entraîner sur le split de validation.
5. **Ensemble** : fusion de rangs pondérée (reciprocal rank fusion) si le re-ranker n'est pas prêt.
6. **Contrôles avant chaque soumission** (script `validate_submission.py`) :
   - exactement 50 tracks par playlist, sans doublon, aucun seed ;
   - toutes les playlists de test présentes ;
   - identifiants valides ; format et encodage identiques au notebook.

### 6.3 Plan de soumissions (1 par heure)

| Créneau | Soumission |
|---|---|
| Samedi environ 12-13 h | Popularité, pour valider le format et verrouiller un score |
| Samedi après-midi | Item-kNN par co-occurrence, puis artistes et albums mélangés |
| Samedi soir | EASE, puis fusion EASE + kNN |
| Nuit | Ajout de l'ALS et du cold start audio ; re-ranker LightGBM v1 |
| Dimanche matin | Re-ranker v2 (plus de features, hyperparamètres) ; **dernière soumission sûre avant environ 11 h** |

Lancer les entraînements longs (EASE sur beaucoup d'items, embeddings audio) **la nuit**. Garder un `submissions/LOG.md` : date, modèle, score local, score public.

### 6.4 Contraintes d'ingénierie

- 9,5 Go de données principales : utiliser **polars** ou **pyarrow** (lecture paresseuse), des matrices creuses `scipy.sparse.csr_matrix` en int32 / float32, et réindexer les identifiants de tracks en entiers contigus.
- Embeddings audio de 43 Go : ne télécharger que si utiles (cold start, features). Les charger en `np.memmap` ou en float16 ; FAISS (`IndexFlatIP` ou IVF) pour les plus proches voisins.
- Liens de téléchargement valables 3 h (plateforme Data Challenge) ou 6 h (portail) : télécharger tôt, une seule copie pour l'équipe, vérifier les sommes de contrôle.
- Tout le code dans `data_challenge/`, avec des scripts reproductibles : `prepare.py`, `split.py`, `candidates_*.py`, `rerank.py`, `make_submission.py`, `validate_submission.py`.

---

## 7. Organisation de l'équipe (2 pistes, 4 personnes)

| Personne | Piste | Rôle |
|---|---|---|
| P1 | Data | Lead du Data Challenge : validation locale, EASE, kNN, re-ranker, soumissions horaires |
| P2 | Unisson | Capteurs et temps réel : page invité, Web Bluetooth, DeviceMotion, VAD, WebSocket, synchronisation des horloges, arbitrage du blind test |
| P3 | Unisson | Signal et reco : indice Unisson, pool de goûts, bandit, mode ambiance, qui décroche, courbe de soirée |
| P4 | Unisson | Voix, écran et pitch : DJ Gradium, mot d'activation, routage d'intention, animateur, grand écran, replay, slides |

- P1 vient aider sur Unisson pendant les entraînements longs. Les autres l'aident pour le cold start audio et les features du re-ranker (code commun : embeddings audio et analyse librosa).
- Les embeddings audio et les métadonnées servent **aux deux pistes** : un module commun `shared/audio_features.py`.

### 7.1 Planning Unisson

1. **10 h – 13 h** : lecture des kits (SDK, lecture, API), squelette de session, un premier capteur qui envoie au serveur, première phrase du DJ.
2. **13 h – 18 h** : socle complet (4 téléphones connectés, indice en direct, onboarding vocal, mot d'activation).
3. **18 h – 20 h** : F1 (DJ synchronie) et F3 (ambiance). **Point de décision à 20 h** sur F4 (transitions).
4. **20 h – 2 h** : F2 (blind test), F6 (qui décroche), F5 (replay), F4 si le feu est vert.
5. **2 h – 8 h** : sommeil en relève, corrections, une feature bonus si tout tourne.
6. **8 h – 11 h** : au moins 3 répétitions de la démo, vidéo de secours, slides.
7. **11 h – 12 h** : gel du code, **soumission dans `soumissions` avant 12 h** (lien du dépôt, vidéo, slides, et le CSV final côté Data).

---

## 8. Structure de dépôt suggérée

```
hackathon-deezer/
├── CLAUDE.md                  # ce fichier
├── .gitignore                 # data/, .env, *.parquet, *.npy, *.npz, submissions/*.csv, secrets
├── .env.example               # GRADIUM_API_KEY=, DEEZER_*=, LLM_API_KEY= (sans valeurs)
├── shared/
│   ├── deezer_client.py       # wrapper du SDK ou de l'API (search, track, artist/related, top, playlist create)
│   └── audio_features.py      # BPM, énergie, sections, embeddings (communs aux deux pistes)
├── unisson/
│   ├── server/                # FastAPI + WS : session, clock sync, ingestion capteurs
│   │   ├── signal/            # filtres, synchronie, indice Unisson
│   │   ├── reco/              # pool de goûts, affinités, bandit, courbe de soirée
│   │   ├── voice/             # Gradium STT/TTS, wake word, routage d'intention, DJ
│   │   ├── games/             # blindé, statues…
│   │   ├── audio/             # lecteur, ducking, transitions
│   │   └── replay/            # enregistrement session.jsonl, rejeu, export carte
│   └── web/
│       ├── guest/             # page invité (QR) : capteurs, micro, VAD
│       └── stage/             # grand écran : courbes, avatars, plateau blind test, replay
└── data_challenge/
    ├── prepare.py  split.py  eval_local.py
    ├── candidates_pop.py  candidates_knn.py  candidates_ease.py  candidates_als.py  candidates_audio.py
    ├── rerank.py  make_submission.py  validate_submission.py
    └── submissions/LOG.md
```

---

## 9. Consignes pour Claude Code

- **Langue** : on échange en français ; code et identifiants en anglais.
- **Priorité absolue : quelque chose qui tourne en démo.** Préférer une version simple qui marche à une version élégante inachevée. Toujours garder un mode dégradé : capteur absent → renormaliser, Gradium indisponible → texte à l'écran, lecture complète impossible → extraits de 30 s.
- **Ne jamais inventer d'API** : le SDK Deezer des kits et le protocole WebSocket exact de Gradium doivent être vérifiés dans leur doc (`docs.gradium.ai/llms.txt`, kits Unaite). S'il y a un doute, écrire un petit script de test d'abord.
- **Secrets** : uniquement via `.env` (jamais commité) ; ne jamais afficher de clé dans un log ou une erreur.
- **Données** : ne jamais copier le dataset hors de `data/` ; aucun échantillon de données dans git.
- **Data Challenge** : chaque soumission passe par `validate_submission.py`, puis est notée dans `submissions/LOG.md`. Ne jamais gaspiller le quota horaire avec un CSV non vérifié.
- **Temps réel** : viser moins de 300 ms de bout en bout pour la boucle capteurs → indice → écran, et moins de 1 s pour la voix (fin de parole → réponse du DJ).
- Mettre à jour la section 10 au fil des découvertes.

---

## 10. Inconnues à lever (à cocher et compléter)

- [ ] Doc des kits lue : comment installer le SDK (registre JFrog) et quelles fonctions sont disponibles ?
- [ ] **Lecture complète** possible avec le compte Premium (SDK), ou seulement les `preview` de 30 s ? (décisif pour F4)
- [ ] Connexion OAuth du compte Deezer de chaque invité possible ? (sinon onboarding vocal)
- [ ] Champs `bpm`, `gain` et drapeau IA disponibles sur les tracks ?
- [ ] Création de playlist via l'API ou le SDK (pour le replay) ?
- [ ] Les identifiants de tracks du dataset correspondent-ils à ceux de l'API ? (embeddings audio utilisables en piste 1)
- [ ] Quotas et clé Gradium : 4 flux STT simultanés + écoute continue + TTS ?
- [ ] Data Challenge : format du CSV, métrique de classement (NDCG@50 ou Recall@50), protocole de masquage du test-input, nombre de playlists de test.
- [ ] Équipe Data Challenge validée par un admin ?
- [ ] Capteurs : 4 ceintures ou montres Bluetooth disponibles et testées ?
- [ ] Contenu attendu dans `soumissions` (lien du dépôt, vidéo, slides ?) : à demander aux organisateurs.
