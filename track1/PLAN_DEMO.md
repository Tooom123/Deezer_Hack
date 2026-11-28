# Plan démo et business : Shaker Live (nuit du 28 au 29/11)

> **Pour Tom.** Ce fichier dit sur quoi je travaille jusqu'au gel de 11 h, pourquoi et sur quelles branches. Je le mets à jour à chaque merge (tableau § 9).
> Statut : **plan validé le 29/11 à 0 h ; les 5 lots tournent en parallèle** (sous-agents, worktrees `H:\hackathon\wt\L1` à `L5`, base `track1/plan-demo` fusionnée avec `origin/main`). Rédigé le 28/11 à 23 h 45, après une évaluation à froid du projet par un relecteur extérieur (note : 6,5/10).
> Principe : le jury ne lira pas le code. Il verra **4 minutes de démo et 6 slides.** Tout ce qui n'améliore pas ces 4 minutes est gelé.

---

## 0. Ce que l'évaluation à froid nous a appris

| Critère | Note | Ce qui coûte des points |
|---|---|---|
| Innovation | 6 | On ne voit pas la nouveauté (le signal implicite). On voit « un DJ IA + un blind test + un Wrapped », trois choses connues. |
| Crédibilité | 5 | Le mouvement des téléphones n'a jamais été montré sur de vrais téléphones. La démo peut casser (tunnel, wifi, 4 services). |
| Créativité | 7 | L'univers est fort (persos, piste LED, voix du DJ). |
| Business | 6 | L'histoire « gratuit Deezer » est bonne, mais **le moment de conversion ne se voit pas** : aucun chiffre ne s'affiche. |
| Finition | 6 | Fonctions à moitié faites dans le parcours (Space, souvenirs), import Spotify visiblement factice. |

**Conclusion** : on n'ajoute pas de fonctions. On rend **visibles** trois choses déjà là (la salle qui choisit, le Flair qui explique, la conversion), on cache le reste et on rend la démo incassable.

---

## 1. Le jury : qui ils sont, ce qu'ils veulent entendre

| Juré | Ce qui compte pour lui (sources § 12) | Ce qu'on lui montre |
|---|---|---|
| **Daniel Marhely**, fondateur | A créé Deezer « pour simplifier l'accès à la musique de ses amis ». Deezer a été « le premier streaming gratuit et légal ». Sa phrase : « *To be successful, a product must meet a personal need.* » | Un vrai besoin vécu par tout le monde (la musique en soirée) et une boucle par le gratuit, l'ADN d'origine de Deezer. |
| **Alexis Lanternier**, CEO | « *More rhythm, less algorithm* » (The Guardian, 02/2025) : les jeunes veulent « reprendre le contrôle et comprendre l'algorithme ». Il rend l'app « plus sociale » et la « gamifie avec des quiz musicaux ». Priorité 2026 : « accélérer la croissance des abonnés Direct par la différenciation ». « La différence se fait sur la recommandation, l'expérience et la marque. » Ambition en marque blanche et dans les lieux publics (Deezer for Professionals). | Une reco qui vient **du rythme de la salle** et qui **dit pourquoi** (le Flair), un blind test (la gamification), un récap partageable (My Deezer Year : 4 M d'utilisateurs, 5 M de partages), puis un « et ensuite » pour les bars et les lieux (B2B). |

> **Notre slogan pour ce jury** : *« Plus de rythme, moins d'algorithme : c'est la salle qui choisit. »* On reprend sa phrase et on la rend littérale.

---

## 2. Le problème (compris en 10 secondes)

**En soirée, la musique, c'est le problème d'une seule personne.**
1. **L'hôte subit la pression de l'aux** (« aux anxiety ») : une playlist figée qui ne lit pas la salle, et un téléphone que tout le monde lui prend.
2. **Les outils actuels donnent un contrôle explicite, source de conflits** : la file de Spotify Jam (près de 50 M d'utilisateurs), les jukebox à votes. On s'écrase la file, le plus insistant gagne.
3. **Pour Deezer, c'est une occasion manquée.** Dix personnes écoutent du Deezer ensemble pendant trois heures, puis les invités non-Deezer repartent sans rien. Shaker (le mix de groupe de Deezer) **s'arrête avant la soirée**.

**Le chiffre qui ouvre le pitch** (brief marché fourni au hackathon) : en France, Deezer compte environ 4 M d'abonnés payants (3,8 M Direct fin 2025), mais **moins d'1 M d'utilisateurs gratuits, environ 10 fois moins que Spotify**, et ce nombre baisse. Pas de gratuit, pas de futurs abonnés.

**Pourquoi maintenant** : Spotify l'a dit à son Investor Day (mai 2026) : il passe « *from single player and passive to multiplayer and interactive* ». L'écoute de groupe est **la** bataille de 2026. Deezer a déjà la porte d'entrée (Shaker), mais rien pendant la soirée.

---

## 3. La solution (comprise en 10 secondes)

**Shaker prépare la soirée, Shaker Live la joue.**
L'hôte lance sa soirée depuis son groupe Shaker. Les invités scannent un QR (sans appli ni compte, 20 s). Un DJ vocal réordonne le mix **selon ce qui fait bouger la salle ensemble**, dit pourquoi, anime un blind test. À la fin, chaque invité repart avec **sa** soirée sur Deezer gratuit.

**La boucle (une seule slide)** : un abonné lance la soirée → 8 invités non-Deezer → 8 stories partagées → X comptes gratuits activés **avec un Deezer déjà personnalisé par leur soirée** → l'un d'eux relance une soirée.

---

## 4. Les 4 innovations (problème, solution, preuve)

### I1. « C'est la salle qui choisit » (signal implicite, pas de file)
- **Problème** : les votes et les files créent des conflits, et le DJ IA de Spotify ne sait pas qui est dans la pièce.
- **Solution** : les téléphones dans les poches mesurent si les gens **bougent ensemble**. La synchronie choisit la suite. Personne n'a rien à faire.
- **Preuve scientifique** : danser en synchronie augmente le lien social et le seuil de douleur (endorphines) : Tarr, Launay, Dunbar et al., *Biology Letters* 2015 et *Evolution & Human Behavior* 2016 (« silent disco »). On mesure donc **le lien**, pas le volume.
- **À l'écran** : la jauge « ensemble » et les persos qui se synchronisent quand la salle se synchronise.

### I2. Le Flair : un algorithme qui dit pourquoi (la phrase de Lanternier)
- **Problème** : « la vie est de plus en plus dictée par l'algorithme » et les jeunes veulent le comprendre (Lanternier).
- **Solution** : quand le DJ fait remonter un titre, la Scène l'affiche avec sa raison : *« ↑ remonté par la salle : vous bougez ensemble sur les refrains rapides »*. Le DJ le dit à voix haute.
- **À l'écran** : le mix Shaker en colonne. Un titre **monte visiblement** de 5 places, avec une étiquette.

### I3. La compatibilité, de la promesse à la preuve
- **Problème** : Shaker affiche une compatibilité « sur le papier » (favoris en commun). C'est son fun fact le plus partagé, mais c'est une promesse.
- **Solution** : pendant la soirée, on la mesure en vrai. *« Shaker disait 64 %. Ce soir : 91 %. »* Et une paire révélée : *« Inès et Tom bougent ensemble sur Aya Nakamura. »*
- **À l'écran** : deux grands chiffres côte à côte, au moment du refrain.

### I4. La soirée est le cold start de Deezer (la conversion)
- **Problème** : un nouvel inscrit gratuit arrive sur une app vide, ne sait pas quoi écouter et part (rétention du premier mois).
- **Solution** : l'invité ne s'inscrit pas sur une app vide, il **récupère sa soirée** : la playlist « Notre soirée », sa story, et un Deezer qui le connaît déjà (titres sur lesquels il a dansé, artistes du groupe).
- **À l'écran** : sur les téléphones des jurés, « Garder ma soirée sur Deezer », un seul geste, puis Favoris déjà remplis. **Sur la TV, un compteur en direct : « 4 invités sur 4 ont gardé leur soirée sur Deezer »**. C'est le moment business, visible.

Le **blind test** n'est pas une innovation : c'est **le moment de fun** (la gamification souhaitée par Lanternier). Une seule manche, courte.

---

## 5. Business (une slide, chiffres honnêtes)

| | |
|---|---|
| **Cible** | 18-34 ans, France et Brésil (les marchés « structurants » selon Lanternier, pénétration payante de 30 % et 20 %). |
| **Acquisition** | Chaque soirée met Deezer entre les mains de non-utilisateurs, **sans coût d'acquisition**. C'est le parrainage par les payants, priorité écrite de Deezer. |
| **Activation** | L'invité arrive sur un Deezer déjà personnalisé (I4). Il n'y a plus de cold start. |
| **Viralité** | Story 9:16 à la fin. Référence interne : My Deezer Year, 4 M d'utilisateurs et 5 M de partages. Purple Door : 84 % des participants partagent sur les réseaux. |
| **Différenciation** | Spotify Jam exige des comptes Spotify et donne une file. Shaker Live marche **pour les non-abonnés** et lit la salle. |
| **KPIs à suivre** (hypothèses, pas des résultats) | Invités par soirée ; % qui gardent leur soirée (inscription) ; % actifs à J30 ; soirées relancées par un invité (coefficient K). |
| **Ordre de grandeur (hypothèse illustrative, présentée comme telle)** | 8 invités, dont 6 non-Deezer. Si 1 sur 4 garde sa soirée, cela fait 1,5 nouveau gratuit par soirée. Au-delà de 1 soirée relancée pour 10, la boucle s'auto-alimente. |
| **Et ensuite** | 1) Bars et lieux : Deezy comme DJ des établissements (Deezer for Professionals, déjà annoncé). 2) Rapport de synchronie pour les artistes : « votre refrain fait danser ensemble » (connexion fans-artistes, ADN artist-centric). 3) Shaker Pass : accès gratuit lié à la soirée. |

**Honnêteté (à dire avant qu'on nous le demande)** : il n'y a pas d'API Shaker, donc notre groupe et notre mix sont reconstitués. L'import Spotify est simulé (l'API Spotify est limitée à 5 comptes en mode développement). Le compte gratuit est une maquette. En revanche, **la lecture Deezer, la playlist créée sur Deezer, la voix et la mesure des téléphones sont réelles.**

---

## 6. La démo : 4 minutes, 4 « wow », rien ne casse

### 6.1 Le script (chronométré)

| Temps | Qui | Ce qui se passe | Wow |
|---|---|---|---|
| 0:00 | Pitcheur | « Qui ici a déjà eu l'aux en soirée ? » Le chiffre : moins d'1 M de gratuits Deezer en France. « Shaker s'arrête avant la soirée. » | |
| 0:30 | Hôte (téléphone de Léa) | Onglet Soirée → « Lancer ma soirée » depuis le groupe Shaker « Les potes de Léa » (mix de 70 titres, compatibilité 64 %). La TV s'allume. | |
| 0:50 | **Jurés** | Ils scannent le QR, tapent leur prénom : 20 s. **Leurs persos arrivent en dansant sur la TV, à leur prénom.** | **W1** |
| 1:30 | DJ (voix) | « Levez vos téléphones sur le refrain ! » La jauge grimpe : **« Shaker disait 64 %, ce soir 91 % »**. Un titre **remonte de 5 places** dans le mix, avec son étiquette du Flair. | **W2** |
| 2:30 | DJ | « Bliiind teeest ! » Une manche : un juré buzze et répond à la voix (Gradium), le score s'affiche. | **W3** |
| 3:10 | Tous | « C'est fini ! » Les téléphones des jurés affichent leur story, puis « Garder ma soirée sur Deezer », un geste. **La TV compte en direct : « 4 / 4 ont gardé leur soirée »**. La playlist existe vraiment sur Deezer. | **W4** |
| 3:40 | Pitcheur | Slide boucle et business, slide « et ensuite », phrase de fin : *« Vous faites la fête. Deezer fait le reste. »* | |

### 6.2 Règle d'or : la démo marche à 100 %, même si tout casse
- **Mode démo sur rails** : la régie pilote la démo étape par étape. Chaque étape a un bouton « suivant » et un **résultat garanti** (données en dur si besoin : groupe Shaker, 64 %, titre qui remonte, etc.).
- **Salle toujours pleine** : si moins de 4 vrais téléphones rejoignent, des invités simulés complètent en silence. La jauge monte de toute façon au refrain.
- **Voix** : les répliques de la démo sont pré-générées (déjà en cache), sans appel réseau au moment clé.
- **Réseau** : partage de connexion dédié, tunnel testé à 10 h. Si le tunnel tombe, l'hôte continue en local et les jurés regardent la TV (la démo reste complète).
- **Vidéo de secours** de la démo complète, enregistrée à 9 h, sur la clé et en local.
- **Ce qu'on ne montre jamais** : Space, souvenirs, profil, fil, « Hé Deezy », portugais, console technique.

---

## 7. Ce qu'on coupe (et qui ne revient pas)
Souvenirs, Space, photos, profil `/deezy`, fil, amis, « qui décroche », portugais, onboarding vocal des goûts, « Hé Deezy », bouton parler libre en démo (latence de 2,5 s : on garde le buzzer du blind test, qui est court et maîtrisé). Le code reste. **Les accès disparaissent du parcours de démo.**

---

## 8. Organisation : 5 lots en parallèle, une branche par lot

**Orchestration** : je pilote. Chaque lot est confié à un sous-agent qui travaille dans **son propre dossier git** (`git worktree`, `H:\hackathon\wt\<lot>`) sur **sa propre branche**, créée depuis `track1/plan-demo`. Les lots ne touchent pas les mêmes fichiers : pas de conflit. Je relis, puis merge dans **`track1/demo-finale`**. **Rien ne va sur `main` sans accord de Tom.**

| Lot | Branche | Objectif (ce que le jury voit) | Fichiers à lui (personne d'autre n'y touche) | Fini quand |
|---|---|---|---|---|
| **L1 Rails** | `track1/demo-rails` | La démo se déroule en 6 boutons, résultat garanti à chaque étape, salle complétée par des simulés. | `app/console/*`, scénario YAML `demo_jury`, petit endpoint régie côté API (`routes` dédiées) | Les 6 étapes jouées 3 fois de suite sans intervention manuelle. |
| **L2 Wow Scène** | `track1/wow-scene` | W2 : « Shaker disait 64 % → ce soir 91 % », titre qui **remonte** avec l'étiquette du Flair, paire révélée. | `components/stage/*` (sauf le compteur de L3) | Capture 1920×1080 de chaque moment, lisible à 5 m. |
| **L3 Conversion** | `track1/conversion` | W4 : story, « Garder ma soirée sur Deezer » en un geste, Favoris remplis, **compteur en direct sur la TV**, lien vers la vraie playlist. | `app/app/welcome/*`, `components/deezer/*`, feuille de fin de `RemoteScreen.tsx`, nouveau `components/stage/StageConversion.tsx`, l'événement de conversion côté API | Un téléphone qui garde sa soirée fait bouger le compteur de la TV en moins d'1 s. |
| **L4 Pitch** | `track1/pitch` | 6 slides servies par l'app (`/pitch`, même design que la Scène, flèches du clavier) + `docs/PITCH.md` (script mot à mot, chiffres sourcés, réponses aux questions pièges). | `app/pitch/*`, `docs/PITCH.md` | Le pitch se lit en 4 min chrono et chaque chiffre a sa source. |
| **L5 Finition** | `track1/demo-polish` | Plus rien de cassé ni de factice visible : accès Space et souvenirs cachés, import Spotify présenté comme un aperçu, vocabulaire unifié (« Shaker Live », plus jamais « Unisson »), passe visuelle 390×844 et 1920×1080. | `app/page.tsx`, `app/app/page.tsx`, `app/app/party/*`, `app/join/*`, étapes d'onboarding (`StepTastes`, `Onboarding`) | Captures avant/après de chaque écran du parcours, zéro erreur console. |
| **Humain (moi)** | aucune | Vrais iPhones par le tunnel, calibration, **session réelle enregistrée**, vidéo de secours, 3 répétitions. | | Session `data/sessions/demo_reel_*.jsonl` + vidéo. |

**Règles communes aux sous-agents**
- Les données en dur sont permises pour la démo : on vise l'effet, pas la généralité.
- Ports réservés (pas de collision) : L1 = web 3001 / API 8001, L2 = 3002 / 8002, L3 = 3003 / 8003, L4 = 3004, L5 = 3005 / 8005.
- `node_modules` partagé par lien (junction) depuis le dépôt principal ; API avec le venv principal.
- Avant de rendre : `tsc --noEmit`, `eslint`, `vitest` (et `pytest` si l'API a bougé), captures d'écran. Aucun `.env`, aucune donnée, `data/cache/catalog.json` non commité.
- Commits en français, préfixés du lot : `[L3 conversion] compteur en direct sur la Scène`.
- `protocol.py` n'est modifié **que par L3** (un seul événement de conversion), suivi de `make gen-protocol`.

**Ordre de merge dans `track1/demo-finale`** : L5 (base propre), puis L3, L2, L1 (les rails pilotent les écrans finis) et L4. Ensuite `final-check.mjs`, puis répétitions.

---

## 9. Planning et suivi (je mets à jour ce tableau)

| Heure | Quoi | Statut |
|---|---|---|
| 23 h 45 – 0 h 15 | Relecture de ce plan, validation | fait |
| 0 h 15 – 3 h 30 | L1 à L5 en parallèle (sous-agents) ; moi : iPhones et tunnel | en cours |
| 3 h 30 – 5 h | Relecture et merge dans `track1/demo-finale`, test complet | à venir |
| 5 h – 8 h | Corrections, sommeil en relève avec Tom | à venir |
| 8 h – 9 h | Session réelle avec les iPhones + **vidéo de secours** | à venir |
| 9 h – 10 h 45 | 3 répétitions chronométrées, dernières retouches des slides | à venir |
| 11 h | **Gel**, merge sur `main` avec Tom | à venir |
| avant 12 h | Soumission dans `soumissions` (dépôt, vidéo, slides) | à venir |

| Lot | Branche | Statut | Dernier commit |
|---|---|---|---|
| L1 Rails | `track1/demo-rails` | en cours (lancé à 0 h) | |
| L2 Wow Scène | `track1/wow-scene` | en cours (lancé à 0 h) | |
| L3 Conversion | `track1/conversion` | en cours (lancé à 0 h) | |
| L4 Pitch | `track1/pitch` | en cours (lancé à 0 h) | |
| L5 Finition | `track1/demo-polish` | en cours (lancé à 0 h) | |

**Données partagées** : `apps/web/src/lib/demoShaker.ts` (groupe « Les potes de Léa », 9 membres, 70 titres, compatibilité 64 %, libellés). Tous les lots s'en servent : à modifier là, pas en dur ailleurs.

**Ce dont j'ai besoin de Tom** : 1) ne pas toucher aux fichiers des lots ci-dessus cette nuit (ou me prévenir) ; 2) garder la connexion Deezer de la Scène et les répliques pré-générées en état ; 3) relire § 5 et § 6 (le pitch, c'est lui).

---

## 10. Questions pièges et réponses

| Question | Réponse courte |
|---|---|
| « Les invités de la démo sont réels ? » | « Vos téléphones, oui. Pour remplir la salle, on complète avec des invités simulés, et l'écran les distingue. » |
| « Où est l'API Shaker ? » | « Il n'y en a pas : on a reconstitué un groupe. En production, on lit le groupe Shaker, dont l'import est déjà fait par Deezer. » |
| « Pourquoi quelqu'un accepterait le capteur de mouvement ? » | « Un geste, pas de compte. Le mouvement ne sort jamais du téléphone : seul un score de synchronie est envoyé, et rien n'est gardé après la soirée. » |
| « Ça vide la batterie ? » | « Le capteur de mouvement consomme très peu ; c'est l'écran allumé qui coûte, et il ne l'est que pendant les moments de jeu. » |
| « Le DJ parle librement ? » | « Il commente à partir d'événements réels (salle, Flair, jeu). Les répliques sont pré-générées pour être instantanées. L'écoute est en direct (Gradium). » |
| « Mieux que Spotify Jam ? » | « Jam demande Spotify à tout le monde et donne une file qu'on s'écrase. Nous, c'est sans compte, et la salle choisit sans rien faire. » |
| « Quel chiffre prouve que ça convertit ? » | « Aucun encore, et on ne vous en invente pas. Le KPI est le % d'invités qui gardent leur soirée. Le compteur de la démo, c'est l'instrument de mesure. » |
| « Et si le wifi tombe ? » | « La soirée continue sur la TV ; les téléphones se reconnectent seuls et gardent leur identité. » |

---

## 11. Ce qu'on ne fait pas (pour ne pas rouvrir le débat)
Pas de nouvelle fonction. Pas de refonte du back. Pas de latence du bouton parler (coupé de la démo). Pas de connexion Deezer par invité (bloquée côté organisateurs).

## 12. Sources
- Deezer, résultats 2025 (03/2026) : rentabilité, Direct France +8,6 % (3,8 M), priorité 2026 « accélérer la croissance des abonnés Direct par la différenciation », « features innovation for GenZ », My Deezer Year 4 M utilisateurs / 5 M partages. newsroom-deezer.com/fr/2026/03/… ; deezer-investors.com (FY25 Results Presentation).
- Deezer, AGM 2025 : Purple Door (84 % des participants partagent), Shaker en festival (1,2 M de festivaliers), objectif « une expérience plus sociale, personnalisée, avec contrôle de l'algorithme ».
- The Guardian, 18/02/2025, « More rhythm, less algorithm » (interview d'A. Lanternier) : contrôle de l'algorithme, app plus sociale, quiz musicaux.
- Le Point, 03/2026 (interview d'A. Lanternier) : pénétration payante d'environ 30 % en France et 20 % au Brésil, « la différence se fait sur la recommandation, l'expérience et la marque », lieux publics et marque blanche.
- Deezer (archives presse) : D. Marhely, « simplifier l'accès à la musique pour ses amis », « premier service de streaming gratuit et légal », « a product must meet a personal need ».
- Spotify Investor Day, 21/05/2026 : « from single player and passive to multiplayer and interactive », Jam près de 50 M d'utilisateurs. Spotify newsroom 08/2025 : Jam, 100 M d'heures d'écoute par mois.
- Tarr, Launay, Cohen, Dunbar, *Biology Letters* 2015 ; Tarr et al., *Evolution & Human Behavior* 2016 : la synchronie en danse renforce le lien social.
- Spotify Culture Next : la génération Z représente 60 % des playlists Blend. « Aux anxiety » : phénomène documenté (presse étudiante, fondateurs d'apps de soirée).
- Brief marché Deezer fourni au hackathon : gratuits Deezer France < 1 M, environ 10 fois moins que Spotify, en baisse.
