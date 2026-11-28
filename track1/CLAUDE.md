# CLAUDE.md — Piste 1 : Deezy (new-gen audio experience)

> Contexte propre à la piste 1. Les règles, le planning et l'organisation communs sont dans [../CLAUDE.md](../CLAUDE.md).
> **Répartition des tâches (Tom : voix et musique, Talal : salle et écran) : [TASKS.md](TASKS.md).**
> Ne jamais inventer d'API : SDK Deezer et protocole Gradium à vérifier dans leur doc.

---

## 0. À lire après ton pull : note de Talal pour Tom et son agent (28/11, 17 h)

> Section temporaire : supprime-la une fois les points traités.

**Modifié dans tes fichiers ou dans des fichiers partagés (à ne pas écraser en réécrivant) :**
- `services/dj_voice.py`, `attach()` : nouvel abonné `dj.request` (`on_request`). Sans lui, les répliques `blindtest_start`, `blindtest_win`, `blindtest_wrong`, `statues_start`, `veto` et `dedication` n'étaient jamais dites. La réplique part en tâche de fond, pour ne pas bloquer le jeu pendant la synthèse Gradium. Tests : `tests/test_dj_requests.py`.
- `party.py`, `_on_hello` : l'invité est repris avec l'identifiant passé dans l'URL de la WebSocket (`data.guest_id or client.guest_id`). Avant, chaque reconnexion (téléphone verrouillé, page rechargée) créait un nouvel « Invité ». Côté téléphone, `lib/ws.ts` mémorise l'identifiant reçu dans `hello.ack`. Tests : `tests/test_reconnect.py`, `src/lib/ws.test.ts`.
- Scène : la réplique du DJ s'efface à `until_ts` (avant, elle restait affichée jusqu'à la suivante).
- Indice d'unisson : porte de bruit et correction du hasard dans `signal.py`. Une salle qui discute reste vers 5 à 15, une salle en rythme monte à 85-94 : le seuil `u100 >= 74` de `unison_high` reste atteignable.

**Ce qui marche maintenant (vérifié le 28/11) :**
- F2 de bout en bout : en appui maintenu, le buzzer du téléphone (`components/remote/BlindtestRemote.tsx`) envoie `voice.audio` avec `purpose: "answer"` ; ton `voice_input.py` transcrit avec Gradium et injecte `game.answer`. Ta ligne F2 de `TASKS.md` peut être cochée.
- Le Flair est dit par le DJ : `recommender.py` appelle `dj.say("generic", text="Mon flair me dit que …")` quand la phrase change, et publie `flair.insight` (`text`, `feature`, `updates`, `changed`). Si tu préfères une réplique à toi, abonne-toi à `flair.insight` et préviens Talal, qui retirera l'appel direct.

**À corriger de ton côté (Talal n'y a pas touché) :**
- `dj_lines.py` : les répliques `blindtest_wrong` disent « Moins vingt ! », mais `blindtest.py` ne retire aucun point sur une mauvaise réponse. Retirer la mention, ou retirer 20 points.
- `match_answer` : un nom d'artiste mal transcrit est refusé (« Mister You », entendu « Mysterio » par Gradium).
- Intro éclair : `clip_seconds` (1 s, 3 s, 5 s) n'est qu'affiché sur la Scène, le lecteur ne coupe pas l'extrait. À chaque manche, le titre mystère devient audible 2 à 3 s après le début (fondu de 4 s).
- `tests/test_deezer_auth.py::test_sessions_survive_restart` échoue sous Windows : les droits `0600` n'y existent pas (mode lu : `0o666`).

**À décider ensemble :**
- `data/cache/catalog.json` est suivi par git et réécrit par le serveur sur nos deux machines : chaque merge bloque dessus. Proposition : ne plus le suivre (`git rm --cached`, puis `.gitignore`).
- Démo : mettre `PARTY_CURVE_MINUTES=8` dans `.env` (à 30, une démo de 5 min reste en « échauffement »).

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
- **Onboarding vocal de 20 s** : « Dis-moi 3 artistes que tu adores et 1 que tu ne supportes pas. » Gradium STT → un LLM extrait les entités → la recherche Deezer les résout en artistes → on étend avec les artistes similaires et leurs top tracks.
- Si les kits le permettent : **connexion au compte Deezer** de chaque invité (favoris, historique, Flow).
- **Pool du groupe** : union des candidats.
  - Affinité d'un invité pour un titre : similarité de son artiste avec ses artistes préférés (cosinus d'embeddings audio et artistes si disponibles, sinon graphe des artistes similaires).
  - **Score de groupe = minimum des affinités** (« moindre misère »), et 0 si l'artiste a été rejeté par un invité.
  - Exclure les titres étiquetés IA si l'API expose ce drapeau. C'est l'argument Deezer.

#### 4.4.4 DJ vocal (Gradium)
- Voix créée avec **Voice Design** : « animateur de soirée français, 30 ans, énergique, chaleureux, léger accent parisien ».
- Le TTS diffuse sa voix pendant que la musique **baisse** (ducking à environ -12 dB), puis remonte.
- Le DJ peut être interrompu. Les textes viennent d'un LLM, à partir de l'état de la soirée (indice, qui décroche, scores), et restent courts : 1 ou 2 phrases.
- Il peut passer au **portugais** si un invité l'a choisi.

#### 4.4.5 Parler au DJ
- **Mode principal : bouton « parler au DJ » sur le téléphone** (appui maintenu). Micro proche de la bouche, identité connue, et **pas d'écho de l'enceinte** (le micro du laptop entend sa propre musique, donc le mot d'activation rate en pleine soirée).
- **Bonus : « Hé Deezy »** sur le micro du laptop, seulement en mode calme (apéro, musique basse) : flux STT continu avec « Deezy » en mot-clé boosté, détection approximative dans la transcription.
- Ensuite : on capte la commande jusqu'à la fin de tour sémantique de Gradium, puis un **LLM route l'intention** vers `blind_test.start`, `skip`, `dedicace(name)`, `ambiance(calme|danse)`, `replay`, etc. (sortie JSON stricte).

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
- **Transitions** (lecture complète grâce au compte Premium) :
  - Beat tracking et détection de sections (`librosa.beat.beat_track`, `librosa.segment`).
  - **Si on a l'audio brut** : ajustement de tempo de ±6 % au maximum (`librosa.effects.time_stretch` ou `pyrubberband`), en précalcul ; fondu sur 8 ou 16 temps, calé sur une fin de phrase.
  - **Si on n'a qu'un lecteur** (flux protégé) : deux lecteurs en parallèle, fondu de volume calé sur une fin de section, point d'entrée du titre suivant choisi à l'avance (positions des sections calculées sur l'extrait de 30 s ou les métadonnées).
- Pitch : « 100 % vrais artistes, mixés par une IA », l'inverse de la musique générée.

#### F4. Replay de la soirée (« My Deezer Night »)
- Courbe de l'indice sur toute la soirée, avec les **5 moments** les plus synchronisés (titre et horodatage).
- Titre le plus chanté, vainqueur du blind test, invité le plus « dans le rythme ».
- **Carte au format story** (1080×1920, en PNG via canvas ou `html-to-image`) et **playlist « Notre soirée »** enregistrée sur le compte Deezer via l'API ou le SDK.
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

- [x] Doc des kits lue → [docs/DEEZER_SDK.md](docs/DEEZER_SDK.md) : SDK **web** `@deezer/sdk-auth` + `@deezer/sdk-player` (registre JFrog), GraphQL. *Manquent : URL GraphQL, URLs OAuth PKCE, page « Playlist management ».*
- [x] Lecture complète : ✅ via le lecteur SDK dans le navigateur, mais **lecteur seulement** (pas d'audio brut, vitesse interdite pour la musique) → transitions par **fondu de volume + entrée à un début de section** (`goTo`/`seek`), pas de beatmatch.
- [ ] Connexion OAuth du compte Deezer de chaque invité possible ? (sinon onboarding vocal)
- [x] `bpm` et `gain` : ✅ sur `Track` (GraphQL). Drapeau IA : absent des champs listés ; `isBannedFromRecommendation` existe → à demander aux organisateurs.
- [ ] Création de playlist : la page « Playlist management » existe dans la doc, **à récupérer**.
- [x] Clé Gradium : ✅ testée en vrai (TTS FR/PT ≈ 2 s pour une phrase de 4 s, ASR ≈ 2 s). « Deezy » est transcrit « Dizzy » → normalisé par `fix_brand`. *Reste : quotas en simultané.*
- [ ] **Critères du jury de la piste 1** (innovation, usage de Gradium, faisabilité, pitch ?) et durée de la démo : à demander aux organisateurs.
- [x] Base de code Deezy intégrée dans `track1/` (nom final : **Deezy**). Voir §7.
- [ ] Brancher les vrais adaptateurs : `TTS=gradium`, `STT=gradium`, `LLM=anthropic`, `PLAYER=sdk` (aujourd'hui factices ou squelettes, cf. `docs/INTEGRATIONS.md`).
- [ ] Retirer ou masquer ce qui touche au pouls (`HR=ble`, couleur orange « pouls ») : pas de capteur.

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
- Logo Deezer interdit (ni utilisé, ni redessiné, ni évoqué — pas de rangée d'ovals en cœur). Signature : « Deezy — imaginé pour Deezer ».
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
- Couleurs : chaque couleur désigne une chose (violet = Unisson, acid = le temps / mouvement, orange = pouls / décrochage, teal = voix / DJ). Secondaires ≤ 30 % de surface.
- Jalons (MASTER_PROMPT §13) : tests verts + lint propre + commit en français par jalon.
