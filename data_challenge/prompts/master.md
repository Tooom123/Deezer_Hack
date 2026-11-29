# Master prompt — orchestration du Data Challenge (piste 2)

<!-- v3 · samedi 28/11/2026, 13 h 15 · à coller comme premier message d'une session lancée depuis ~/track2/Deezer_Hack/data_challenge/ -->
<!-- v3 : intègre l'état de l'art (research/SOTA.md), la mesure du plafond de rappel des candidats, l'architecture cible en deux étages et le plan horaire jusqu'à dimanche midi. -->

Tu prends en charge notre participation au Data Challenge Deezer × Unaite, depuis `~/track2/Deezer_Hack/data_challenge/`. Les deux `CLAUDE.md` du dépôt sont chargés automatiquement ; ce message les complète et **prévaut** là où ils divergent. Leur section « Inconnues » est levée ci-dessous : mets-la à jour au passage.

Ce prompt vit dans `data_challenge/prompts/master.md`. Une autre session peut y ajouter des résultats dans la section « Mises à jour », tout en bas : **relis cette section au début de chaque boucle horaire.**

## Mission et situation

- **Objectif** : le meilleur score **final** possible. Le challenge ferme **dimanche 29 novembre à 12 h (Paris)**. Le score final est calculé sur la partie cachée du test ; le classement public n'en est qu'un échantillon.
- **Situation à 12 h 50** : notre équipe, **Deezcovery**, est première et seule avec la baseline : **0,172** en public (NDCG@50 0,209, Recall@50 0,147) contre 0,036. Une soumission par heure ; la dernière date de **12 h 45**, la prochaine ouvre à **13 h 45**.
- **Ton rôle** : orchestrateur. Tu décides du plan, tu délègues le travail indépendant à des sous-agents lancés en parallèle (c'est voulu, fais-le), tu vérifies toi-même chaque résultat avant de t'y fier, tu tiens le journal, et tu fais en sorte qu'un CSV validé et meilleur que le précédent soit prêt avant chaque créneau. Je suis sur place et disponible par à-coups : avance sans m'attendre, sauf pour ce qui figure dans « Ce qui demande mon accord ».

## Les cinq principes qui font gagner ici

1. **Chaque créneau compte.** Une soumission valide par heure, soit une vingtaine d'ici la fin. Soumets dès l'ouverture du créneau pour ne pas décaler la cadence. Ne soumets jamais un CSV moins bon en local juste pour occuper un créneau.
2. **La validation locale décide, pas le classement public.** Tout se règle en local sur des playlists tirées et masquées comme le test, avec **au moins 10 morceaux masqués** (c'est le tirage qui reproduit l'équilibre NDCG/rappel du public, voir « Local contre public »). Le public sert à vérifier que le local dit vrai.
3. **Le rappel vaut deux fois le NDCG.** Avec H = 2NR/(N+R) à N = 0,209 et R = 0,147, ∂H/∂R ≈ 0,689 et ∂H/∂N ≈ 0,341 : un point de Recall@50 rapporte environ 2 fois plus qu'un point de NDCG@50. Avec exactement 50 prédictions, **choisir les bons 50 morceaux compte plus que leur ordre**.
4. **La marge est dans le re-ranking.** Le voisinage actuel place 16 % des morceaux masqués dans son top 50, mais **39 % dans son top 500** et 46 % dans son top 1 000 (table « Plafond des candidats »). Un deuxième étage qui fait remonter ces morceaux dans le top 50 est le plus gros gain disponible.
5. **Simple et soumis vaut mieux qu'ambitieux et en cours.** Un modèle n'existe que lorsqu'il a un score local sur `dev` et `holdout` et un CSV validé.

## Faits établis

Vérifiés le 28/11 entre 12 h et 13 h 10, sur le jeu complet. Les scripts qui produisent ces chiffres sont dans `eda/`.

### Tâche, score et outils officiels

- Pour chaque playlist de test, 50 morceaux distincts classés de 1 à 50, sans aucun morceau déjà fourni.
- Score = moyenne harmonique de NDCG@50 et Recall@50, chacun moyenné par playlist. Pertinence binaire. Morceaux masqués = vérité moins morceaux fournis. IDCG sur min(50, nombre de masqués). Rappel = trouvés / nombre de masqués. Le rappel moyen plafonne vers 0,80.
- Le classement arrondit à 3 décimales ; les ex æquo partagent le rang.
- `evaluate.py` : script officiel (bibliothèque standard seule). Ses contrôles sont ceux du serveur : en-tête exact `playlist_id,rank,track_id`, rangs 1 à 50 sans doublon, 50 morceaux distincts, aucun morceau fourni, toutes les playlists présentes, aucun identifiant inconnu.
- `validate_submission.py` : applique ces contrôles à un CSV contre le vrai fichier de test. **À lancer avant chaque dépôt** : `uv run --with pyarrow python data_challenge/validate_submission.py data_challenge/submissions/<fichier>.csv` depuis la racine du dépôt.

### Test

`data/playlists/test-input/playlists_test_input-000000000000.parquet` : 7 000 lignes, colonnes `playlist_id`, `title` (nul si non fourni), `tracks` (ordonnés).

| Scénario | Playlists | Part |
|---|---|---|
| Titre + 10 premiers morceaux | 3 500 | 50 % |
| 10 premiers, sans titre | 722 | 10 % |
| 5 premiers, sans titre | 710 | 10 % |
| Titre seul | 702 | 10 % |
| Titre + 25 morceaux tirés au hasard | 684 | 10 % |
| Titre + 1er morceau | 682 | 10 % |

- Sauf pour « 25 au hasard », les morceaux visibles sont le **début** de la playlist : il faut prédire la **suite**.
- Les nombres de morceaux visibles sont exacts (0, 1, 5, 10, 25) : les playlists de test sont toujours plus longues que leur scénario.
- `playlists_test_input-controls-v1.parquet` : 128 playlists de contrôle (1 morceau, sans titre) qui servent aux organisateurs à attribuer un CSV au téléchargement d'une équipe. Facultatives et non notées. Inclus-les, prédites par le même pipeline. Ne partage jamais un CSV ou des données avec une autre équipe.

### Données

Racine : `~/track2/Deezer_Hack/data/` (ignorée par git). Tout est extrait et vérifié.

- `playlists/train/playlists_train-part-0001.parquet` à `part-0007` : **1 000 000 de playlists, 66 935 312 occurrences, 8 306 919 morceaux distincts**. Colonnes : `playlist_id`, `title`, `nb_tracks`, `nb_distinct_artists`, `nb_distinct_albums`, `nb_favorites` (utilisateurs ayant ajouté la playlist à leur bibliothèque), `tracks` (liste ordonnée de `song_id`).
- `playlists/train/playlists_train-controls-v1.parquet` : 512 playlists de contrôle de 3 morceaux, sans titre, absentes du cache. Ajoute-les à la base au moment de prédire le test.
- `tracks/tracks_metadata-part-000N.parquet` (6 fichiers) : **8 249 131 morceaux**, 774 352 artistes, 3 093 014 albums. Colonnes : `song_id`, `album_id`, `artist_id`, `lyrics_id`, `song_title`, `album_title`, `artist_name`, `lyrics_extract`, `popularity_rank`, `collaborative_embedding`, `collaborative_embedding_scale`.
  - Couvrent 99,2 % des morceaux du train (99,9 % des occurrences) ; seuls 8 765 morceaux des métadonnées n'apparaissent jamais dans le train. **L'univers des candidats, ce sont les morceaux du train.**
  - `popularity_rank` : 1 (le moins populaire) à 1 000 000, jamais 0, beaucoup d'ex æquo. Corrélation de 0,50 avec le log de la fréquence dans le train : une popularité externe, à utiliser comme feature.
  - `collaborative_embedding` : 128 dimensions int8, appris sur les cooccurrences en playlists **et** en sessions d'écoute. **Liste vide (échelle 0) pour 40,6 % des morceaux** : teste la longueur, pas la nullité. Vrai vecteur pour 59 % des morceaux du train, soit 88 % des occurrences (44 % des morceaux vus une fois, 95 % de ceux vus 100 fois et plus).
  - `lyrics_extract` (500 caractères au plus) : 24 % des morceaux, 57 % des occurrences.
- `embeddings-audio/tracks_audio_embeddings-part-0001.parquet` à `part-0018` (5,8 Gio) : `song_id`, `audio_embedding` (**1 024 dimensions** int8, vide pour environ 16 % des lignes du premier fichier), `audio_embedding_scale`.
- Valeur réelle d'un embedding = codes × échelle.
- **Cache prêt** dans `data/cache/` (construit par `eda/build_cache.py` en 100 s) :
  - `tracks_dict.parquet` : `tid` entier (0 = le plus fréquent), `song_id`, `freq` ;
  - `interactions.parquet` : `pid`, `pos` (à partir de 1), `tid` ;
  - `playlists.parquet` : `pid` et colonnes scalaires ;
  - `eda.duckdb` : tables `raw`, `tdict`, `inter`, `meta`, `test`, `test_seeds`. DuckDB borné à 4 Go tient bien sur ce portable.

### Ce que montrent les données

**Playlists**
- Longueur : médiane 51, moyenne 67, 10 % sous 14, 10 % au-dessus de 150. Cas dégénérés à filtrer : 1 vide, 3 de moins de 5 morceaux, 14 de plus de 250.
- Toute playlist a au moins 3 artistes et 2 albums distincts et au moins 1 favori. Jamais de doublon.
- Favoris : médiane 1, 90e centile 4, 99e centile 54.

**Catalogue**
- 55,6 % des morceaux n'apparaissent qu'une fois (6,9 % des occurrences). 3,69 M apparaissent au moins 2 fois, 1,52 M au moins 5 fois, 416 000 au moins 20 fois.
- Part des occurrences couverte par les plus fréquents : 3 000 → 15 % ; 100 000 → 52 % ; 1 M → 80 % ; 3 M → 91 %. **Ne tronque jamais les candidats par popularité.**

**Quasi-doublons : le signal dominant**
- Pour les 4 222 playlists de test à 10 morceaux visibles, une seule playlist du train contient au moins 3 de ces 10 morceaux dans 93 % des cas, au moins 5 dans 67 %, au moins 8 dans 29 %, et **les 10 dans 13 %**.
- Préfixe ordonné strictement identique : 3,9 % du test à 5 morceaux, 3,0 % à 10.
- Avec « titre + 1 morceau », ce morceau ouvre au moins une playlist du train dans 70 % des cas.

**Ordre et artistes**
- Le morceau suivant a le même artiste dans 28,5 % des cas, le même album dans 16,9 %.
- Mais seuls 13,8 % des morceaux masqués partagent un artiste avec l'un des 10 premiers, 4,2 % un album.
- **Récence** : la probabilité qu'un morceau des positions 11 à 15 partage l'artiste du morceau visible en position p monte de 11 % (p = 1) à 22 % (p = 10). Les derniers morceaux visibles prédisent deux fois mieux la suite immédiate.

**Titres**
- 100 242 titres distincts, en minuscules ; 59 % d'un mot, 31 % de deux. 87 % des playlists partagent leur titre avec au moins 4 autres.
- **A priori diffus** : sous un titre fréquent, 77 % (médiane) des occurrences sont des morceaux différents.
- Test : 96 % des titres existent à l'identique dans le train (81 à 125 playlists de même titre en médiane) ; 218 titres distincts n'y sont pas.
- 40 % des titres de test sont aussi un nom d'artiste, mais seulement 3 % d'un artiste ayant au moins 1 000 occurrences : surtout des coïncidences.

**Couverture du test**
- 94,3 % des morceaux visibles du test existent dans le train (fréquence médiane 122). 78 % des playlists de test ont tous leurs morceaux visibles connus, 1,1 % aucun.
- Les 3 651 morceaux visibles inconnus du train ont presque tous des métadonnées, mais seulement 45 % un embedding collaboratif : repli par artiste et album.
- Aucun `playlist_id` du test n'apparaît dans le train.

### Mesures de nos modèles

**Voisinage par playlists sur le train complet** (`eda/knn_full.py`, 2 999 playlists retenues, tirage uniforme). Recette de Kelen et al. : poids d'un morceau visible `1/((f−1)^0,4 + 1)`, similarité normalisée par la racine de la longueur de la voisine, K voisines, similarités divisées par leur maximum puis élevées à la puissance α. « Titre seul » = nombre d'occurrences parmi les playlists de même titre exact.

| Réglage | Global | Titre seul | Titre+1 | 5 sans titre | 10 sans titre | Titre+10 | Titre+25 hasard |
|---|---|---|---|---|---|---|---|
| K = 300, α = 1 | 0,172 | 0,106 | 0,141 | 0,183 | 0,159 | 0,174 | 0,262 |
| K = 1 000, α = 2 | **0,176** | 0,106 | 0,141 | 0,180 | 0,167 | 0,178 | 0,274 |
| K = 3 000, α = 2 | 0,174 | 0,106 | 0,143 | 0,179 | 0,167 | 0,176 | 0,267 |
| K = 8 000, α = 2 | 0,173 | 0,106 | 0,143 | 0,178 | 0,165 | 0,174 | 0,264 |
| K = 3 000, α = 3 | 0,171 | 0,106 | 0,136 | 0,169 | 0,157 | 0,175 | 0,267 |
| K = 3 000, α = 2, dernier morceau visible ×2 | 0,175 | 0,106 | 0,143 | 0,179 | 0,166 | 0,179 | 0,264 |
| K = 3 000, α = 2, + titre (poids 0,07) | 0,175 | 0,106 | 0,153 | 0,179 | 0,167 | 0,177 | 0,265 |
| K = 3 000, α = 2, + titre (poids 0,25) | 0,172 | 0,106 | 0,147 | 0,179 | 0,167 | 0,173 | 0,257 |

- Meilleur réglage par scénario : 0,178 (un peu optimiste, choisi sur ces mêmes playlists). C'est le CSV soumis.
- K, α et le poids de position bougent le score de moins de 0,004 : le voisinage seul est presque saturé. Un petit poids de titre aide avec 1 morceau visible (+0,010) et nuit au-delà.
- Non testé : ρ, l'exposant de normalisation, d'autres mesures de recouvrement, les favoris comme poids des voisines.

**Local contre public** (première soumission ; `eda/public_vs_local.py`, 9 000 playlists, K = 1 000, α = 2) :

| Tirage des playlists de validation | NDCG@50 | Recall@50 | Score |
|---|---|---|---|
| **Classement public** (CSV au meilleur réglage par scénario) | 0,209 | 0,147 | 0,172 |
| Uniforme | 0,197 | 0,154 | 0,173 |
| **Au moins 10 morceaux masqués** | 0,203 | 0,144 | **0,168** |
| Au moins 20 morceaux masqués | 0,208 | 0,133 | 0,162 |
| Proportionnel à la longueur | 0,223 | 0,118 | 0,154 |

- Le filtre « au moins 10 morceaux masqués » reproduit l'équilibre du public. Un seul point de mesure : revérifie à chaque soumission.
- **Références en local avec ce filtre** : 0,168 pour le voisinage à réglage unique ; environ 0,173 pour le CSV soumis (meilleur réglage par scénario, à recalculer sur `dev`). **C'est ce dernier chiffre qu'il faut battre.**

**Plafond des candidats** (`CANDREC=1` dans `eda/knn_full.py`, 6 001 playlists, tirage uniforme, K = 1 000, α = 2, plus le score de titre à 0,07). Part des morceaux masqués présents dans les N premiers candidats du voisinage :

| Scénario | Candidats (médiane) | @50 | @100 | @200 | @300 | @500 | @1 000 | @2 000 |
|---|---|---|---|---|---|---|---|---|
| Titre seul | 4 644 | 0,085 | 0,121 | 0,163 | 0,190 | 0,226 | 0,277 | 0,325 |
| Titre + 1 | 15 966 | 0,129 | 0,183 | 0,243 | 0,284 | 0,332 | 0,395 | 0,453 |
| 5 sans titre | 19 280 | 0,162 | 0,224 | 0,294 | 0,335 | 0,391 | 0,462 | 0,529 |
| 10 sans titre | 22 293 | 0,169 | 0,236 | 0,312 | 0,356 | 0,418 | 0,494 | 0,562 |
| Titre + 10 | 30 079 | 0,159 | 0,224 | 0,298 | 0,342 | 0,398 | 0,468 | 0,531 |
| Titre + 25 hasard | 31 009 | 0,251 | 0,337 | 0,426 | 0,478 | 0,540 | 0,611 | 0,671 |
| **Tous** | | **0,159** | 0,222 | 0,292 | **0,335** | **0,389** | 0,458 | 0,519 |

- Un re-ranker parfait sur les 500 premiers candidats du voisinage seul porterait le rappel de 0,16 à 0,39. Même en n'en captant qu'une fraction, c'est le gain le plus gros sur la table. **Estimation personnelle, non mesurée** : +0,03 à +0,05 de score si le re-ranker récupère 20 à 35 % de cet écart.
- Les autres générateurs doivent surtout **ajouter des morceaux absents du top 500 du voisinage** : mesure leur apport en rappel de l'union, pas seul.
- « Titre seul » est le scénario au plafond le plus bas : il lui faut des générateurs à lui.

### Plateforme de soumission

Lu dans le JavaScript public du site, jamais exercé par script :

- Interface : `https://hackdeezer.unaite.fr/team?tab=submit` (Mon équipe → Mes soumissions).
- `GET /web/leaderboard` : **public, sans connexion**. Renvoie `entries[]` avec `team_name`, `rank`, `score`, `ndcg`, `recall`. Consulte-le à chaque boucle pour suivre la concurrence.
- Avec la session de l'équipe (la connexion peut exiger un captcha : elle reste humaine) :
  - `GET /web/team` → `phase`, `next_allowed_at` (secondes epoch), `submission_pending`, `submissions[]` (`id`, `created`, `original`, `state` parmi `queued`, `grading`, `graded`, `invalid`, `error`, `detail`, `public{score, ndcg, recall}`), `selection_open`, `selected_submission_id`, `effective_submission_id`, `final_released`.
  - `POST /web/team/submissions` : corps = octets bruts du CSV ; en-têtes `X-Challenge-Action: 1`, `Content-Type: application/octet-stream`, `X-File-Name: <nom ASCII>`, `Idempotency-Key: <uuid>`. En cas de refus pour quota, l'erreur contient `next_allowed_at`.
  - `PUT /web/team/submissions/selection` avec `{"submission_id": "<id>"}` épingle la soumission retenue ; `null` revient au choix automatique.
- **Soumission retenue** : par défaut, celle du meilleur score public ; on peut en épingler une autre tant que `selection_open` est vrai. J'en déduis, sans confirmation, que le score final est celui de la soumission retenue.
- Un CSV complet pèse environ 27 Mo.

## Ce que dit l'état de l'art, et ce que j'en retiens

`research/SOTA.md` est une recherche externe commandée ce midi. Lis-la en entier. Son verdict :

- Depuis 2018, aucun modèle neuronal monolithique n'a battu de façon reproduite l'architecture en **deux étages** du vainqueur du RecSys Challenge 2018 (plusieurs générateurs de candidats, puis re-ranking par gradient boosting en rang par paires). Un voisinage séquentiel simple (SKNN) calculé en 4 minutes reste au niveau des modèles récurrents.
- **Générateurs recommandés**, en plus de notre voisinage : co-visitation séquentielle pondérée par la récence et la position (VSKNN / STAN, transitions à 1 ou 2 pas) ; recherche de plus proches voisins FAISS sur les embeddings collaboratifs (centroïde et derniers morceaux visibles) ; modèle titre → morceaux dédié au démarrage à froid ; appariement de préfixes et de sur-ensembles.
- **Re-ranker** : LightGBM `lambdarank` sur 300 à 500 candidats, négatifs durs (1:10 à 1:20, pris parmi les faux positifs du premier étage), features de paire candidat × derniers morceaux visibles ; puis ensemble avec CatBoost (`PairLogit`) et XGBoost (`rank:pairwise`).
- **À écarter** : EASE dense, SLIM et SANSA sur tout le catalogue (mémoire) ; BERT4Rec et MF-CNN (coût, aucun gain prouvé) ; perte pointwise et négatifs uniformes ; pseudo-étiquetage des morceaux masqués ; titre ajouté linéairement avec 5 morceaux visibles ou plus ; réglages au classement public.

Mes corrections à cette recherche (elles priment) :

1. **RAM** : la recherche suppose 16 Go. WSL n'en voit que **7,6 Go** (voir « Machines »). Tout traitement de grande taille se fait par lots.
2. **Ses gains sont des estimations par analogie**, pas des mesures. Seul notre `dev` tranche. Notre propre mesure du plafond des candidats suggère que le re-ranker vaut plus que les +0,015 à +0,035 qu'elle annonce.
3. **Plafonnement d'artiste après le rang 3** (son idée 1) : spéculatif et en tension avec nos données (28,5 % de suites de même artiste). À traiter comme une expérience de post-traitement, jugée scénario par scénario sur `dev`, jamais par défaut.
4. **Projection audio → espace collaboratif** (son idée 3) : priorité basse. Les morceaux sans embedding collaboratif ne pèsent que 12 % des occurrences, et le voisinage atteint déjà la traîne.
5. **Ensemble de rankers** : 1 h 30 à 2 h 30 sur CPU. C'est un travail de nuit, pas de début d'après-midi.
6. **Transformer séquentiel (gSASRec)** : seulement si des GPU arrivent **et** que la chaîne voisinage → re-ranker est soumise et stable.

## Architecture cible

### Étage 1 — générateurs de candidats

Chaque générateur produit, pour chaque requête, ses N meilleurs candidats avec un score, par le même code pour tous les ensembles (voir « Contrat de fichiers »). Ordre de construction recommandé :

1. **Voisinage par playlists** (existe : `eda/knn_full.py`). À porter tel quel dans le contrat, top 500. Pistes de réglage peu coûteuses : ρ, exposant de normalisation, favoris comme poids des voisines.
2. **Transitions séquentielles** (VSKNN / STAN). Pour chaque morceau visible, en commençant par les derniers, parcours les playlists qui le contiennent et prends les morceaux situés **juste après** (positions +1 à +w), avec une décroissance par distance, un poids de récence côté morceau visible et une pondération IDF. Calcul à la volée sur la matrice des playlists ordonnées (CSR + numba), sans matérialiser de matrice morceau × morceau de 8,3 M de côté. Pas de poids de récence pour « 25 au hasard ».
3. **Titre** (pour « titre seul » et « titre + 1 » d'abord) : correspondance exacte ; puis similarité TF-IDF de n-grammes de caractères (`char_wb` 3 à 5, SVD 64d) vers les titres du train, pour couvrir les 4 % de titres inconnus et les variantes ; puis factorisation titre × morceaux (SVD tronquée d'une matrice titres × morceaux, comme le vainqueur de 2018 : NDCG 0,208 contre 0,082 pour la popularité). Agrégation pondérée par la similarité et les favoris.
4. **FAISS sur les embeddings collaboratifs** : index des morceaux qui ont un vrai vecteur et apparaissent dans le train, quantifié pour tenir en mémoire (par exemple `IndexIVFScalarQuantizer` en SQ8, environ 0,6 Go pour 4,9 M vecteurs). Requêtes : centroïde des morceaux visibles et derniers morceaux visibles.
5. **Appariement de préfixes et de sur-ensembles** : index inversé des préfixes ; quand une playlist du train contient le préfixe ou tous les morceaux visibles, ses morceaux suivants, dans l'ordre, sont des candidats forts. Utile aussi comme features d'alignement au deuxième étage.
6. Plus tard, si le temps le permet : popularité dans des clusters de playlists (MiniBatchKMeans sur centroïdes 128d), morceaux des mêmes albums et artistes que les derniers morceaux visibles.

**Union** : 300 à 500 candidats par requête, par quotas par générateur ou fusion de rangs réciproques (Σ w / (k + rang)). Mesure à chaque ajout le **rappel de l'union @300 et @500** par scénario : c'est le plafond du deuxième étage.

### Étage 2 — re-ranker

- **Modèle** : LightGBM, objectif `lambdarank`, métrique `ndcg@50`, une requête = une playlist. Sélectionne les modèles sur le **score harmonique** de `dev`, pas sur le NDCG seul. Un seul modèle avec le scénario en feature d'abord ; un modèle dédié à « titre seul » ensuite si utile.
- **Données d'entraînement** : les candidats de `rr_train`, étiquette 1 si le morceau est masqué. Écarte les requêtes sans aucun positif parmi leurs candidats. Négatifs durs : les faux positifs du premier étage, 10 à 20 par positif.
- **Features**, par familles :
  - par générateur : score, rang, présence ;
  - candidat : log de la fréquence dans le train, `popularity_rank`, présence d'un embedding collaboratif, popularité de son artiste et de son album, nombre de playlists de même titre qui le contiennent ;
  - paire candidat × morceaux visibles : cosinus d'embedding collaboratif avec le centroïde, avec le dernier morceau, maximum sur les morceaux visibles ; même artiste ou album que le dernier morceau, nombre de morceaux visibles de même artiste ou album ; nombre de transitions dernier morceau → candidat ; features d'alignement (le candidat suit-il immédiatement un préfixe commun, à quelle distance) ;
  - requête : scénario, nombre de morceaux visibles et connus, popularité moyenne des morceaux visibles, diversité d'artistes des morceaux visibles, nombre de playlists de même titre, similarité maximale et nombre de voisines à fort recouvrement (confiance du voisinage) ;
  - titre : similarité n-grammes entre le titre et les titres associés au candidat, croisée avec le nombre de morceaux visibles pour que les arbres ne l'utilisent qu'à 0 ou 1 morceau.
- **Ensuite** : ensemble avec CatBoost et XGBoost (la nuit), puis expérience de post-traitement (plafond d'artiste) jugée sur `dev`.
- **Mémoire** : 25 000 requêtes × 400 candidats × 40 features en float32 font environ 1,6 Go. Construis les features par lots de requêtes, écris-les en Parquet, et commence avec 15 000 requêtes d'entraînement.

## Protocole de validation et anti-fuite

- **Trois ensembles disjoints** tirés du train selon les proportions exactes du test et masqués comme lui, toujours avec **au moins 10 morceaux masqués** : `rr_train` (au moins 15 000 playlists, pour entraîner le re-ranker), `dev` (10 000, pour régler) et `holdout` (10 000, pour confirmer). Graines fixes, tirage écrit une fois sur disque.
- **Ces 35 000 playlists sortent de toutes les bases** : matrice du voisinage, transitions, comptages de titres, popularités du train. Seuls leurs morceaux visibles y rentrent, comme pour le test. Sinon une playlist retrouve sa propre fin et tout est faussé.
- **Usage transductif autorisé et utile** : ajoute aux bases les morceaux visibles des 7 128 playlists de test (contrôles compris) et ceux des ensembles de validation. Quand tu prédis une requête, exclus sa propre ligne des voisines.
- **Pour le CSV final**, reconstruis les bases avec tout le train : le léger surcroît de données (3,5 %) ne fausse pas les features.
- **Fuites à surveiller** au deuxième étage : agrégats globaux calculés avec des morceaux masqués, features du premier étage calculées sur une base qui contient la playlist cible.
- Sortie standard du harnais : score harmonique, NDCG, rappel, par scénario et global, sur `dev` et `holdout`, plus le rappel de l'union des candidats. Erreur-type d'environ ±0,003 sur 10 000 playlists.

## Plan horaire

Mon meilleur jugement, pas un script : écarte-t'en quand les mesures le justifient, et dis-le dans le journal.

| Quand | Travail | Soumission visée |
|---|---|---|
| Samedi 13 h 15 – 13 h 45 | Lecture, vérifications, harnais v2 (trois ensembles, filtre ≥ 10 masqués) | 13 h 45 : seulement si un CSV bat la soumission actuelle en local (environ 0,173 avec le filtre) ; sinon, laisse passer |
| 13 h 45 – 15 h 30 | Contrat de fichiers ; voisinage porté ; transitions séquentielles ; table de rappel de l'union | 14 h 45 : voisinage + transitions fusionnés, si gain |
| 15 h 30 – 18 h 30 | Re-ranker v1 (LightGBM, 25 premières features) | **Re-ranker v1 soumis au plus tard à 18 h 45** |
| 18 h 30 – 23 h | Générateurs titre, FAISS et préfixes ; features de paire et d'alignement | Une soumission par heure, à chaque gain validé |
| Nuit | `rr_train` plus grand, ensemble CatBoost + XGBoost, Optuna, post-traitement artiste, projection audio si le temps le permet | Selon le mode de soumission (voir plus bas) |
| Dimanche 7 h – 9 h 30 | Consolidation, fusions finales, contrôles | Toutes les heures |
| Dimanche 9 h 30 | Gel : plus de nouvelle famille de modèles | |
| Dimanche 10 h 45 | **Dernière soumission sûre** | Le créneau de 11 h 45 est trop risqué |
| Dimanche 11 h 30 | Choix de la soumission retenue, `README.md`, chemin du CSV final | |

## Machines et environnement

- **Portable (sûr)** : WSL2 Ubuntu, 12 threads, **7,6 Go de RAM visibles** (l'hôte en a 15,3), 877 Go de disque libre, pas de GPU NVIDIA.
- **La RAM est la vraie contrainte.** Identifiants en entiers (cache), matrices creuses persistées, lecture en flux, traitement par lots, pas plus de deux gros calculs à la fois. Monter WSL à 12 Go exige `wsl --shutdown` : demande-moi d'abord.
- **Python** : système en 3.14 ; utilise `uv run --python 3.12 --with ...`. Vérifié ce midi, tout s'installe et s'importe : lightgbm 4.7.0, faiss-cpu 1.16.0 (12 threads), numba 0.68.1, catboost 1.2.10, xgboost 3.4.1, scikit-learn 1.9.1, polars 2.2.0, duckdb 2.0.1, pyarrow 26.0.1, scipy 1.18.1, numpy 2.5.5, optuna 5.1.0. Fixe ces versions dans un `pyproject.toml` de `data_challenge/` pour que tous les sous-agents aient le même environnement.
- **Ordres de grandeur mesurés** : chargement du cache 13 s ; voisinage sur 3 000 requêtes avec K = 1 000, 10 s ; CSV complet en 3 min 30.
- **AWS (incertain)** : CLI configurée dans WSL, mais l'utilisateur est en lecture seule (lancement d'instances refusé). Ce compte est partagé avec des machines de production : ne touche à aucune ressource que tu n'as pas créée.
- **GPU** : rien de confirmé. J'aimerais exploiter jusqu'à 8 GPU ; si un accès arrive (hôtes, SSH), je te le donnerai. L'état de l'art ne leur trouve pas d'usage décisif ici. Usages par ordre de rendement : entraîner les rankers et les balayages Optuna en parallèle ; projection audio → collaboratif ; un modèle séquentiel en dernier recours, plafonné à 4 h et gardé seulement s'il améliore la fusion. **Le plan ne doit jamais attendre les GPU.**

## Organisation du travail

- **Contrat de fichiers** : chaque générateur écrit `data/cands/<générateur>/{rr_train,dev,holdout,test}.parquet` (colonnes `qid`, `tid`, `score`, au plus 1 000 lignes par requête), par le même code pour tous les ensembles. Les ensembles de validation sont dans `data/val/` (requêtes, morceaux visibles, morceaux masqués, scénario). Un générateur sans ces fichiers n'existe pas.
- **Chantiers parallèles** une fois le harnais posé : transitions ; titre ; FAISS et préfixes ; re-ranker. Toi : harnais, journal, fusion, soumissions.
- **Brief d'un sous-agent** : le but, la commande du harnais, ce document, le contrat de fichiers, la limite de mémoire (un seul gros calcul par sous-agent), et le critère de fin (scores sur `dev` et `holdout`, rappel de l'union). Renote toi-même à partir des fichiers : ne te fie jamais aux chiffres rapportés.
- **Calculs longs en arrière-plan** ; ne bloque jamais la boucle horaire dessus.
- **Scripts existants** à reprendre ou réécrire proprement :
  - `validate_submission.py` : contrôles officiels d'un CSV ;
  - `eda/knn_full.py` : voisinage, validation calquée sur le test, CSV ; options `N_VAL`, `GRID`, `DUMP`, `CANDREC` ;
  - `eda/public_vs_local.py` : comparaison local / public selon le tirage ;
  - `eda/build_cache.py`, `eda/full_stats.py`, `eda/followup_stats.py` : cache et statistiques ;
  - `eda/quick_baselines.py`, `eda/eda_shard.py`, `eda/inspect_test.py` : premiers essais, dépassés.
- **Git** : travaille sur une branche `data-challenge`, commits fréquents (code et journaux seulement).

## Boucle horaire

1. Relis « Mises à jour » et consulte `/web/leaderboard`.
2. Suis l'heure du prochain créneau (`next_allowed_at`, ou une heure après la dernière soumission valide).
3. Quinze minutes avant : fige le meilleur candidat. Il doit battre la meilleure soumission précédente sur `dev` **et** sur `holdout`, d'au moins 0,003.
4. Valide le CSV avec `validate_submission.py`.
5. Écris la ligne dans `submissions/LOG.md` **avant** d'envoyer : heure, fichier, modèle, commit, scores locaux par scénario.
6. Soumets, puis note le score public et l'écart au local.
7. Si le public et le local classent deux soumissions dans un ordre opposé au-delà du bruit, arrête d'empiler des modèles et répare d'abord la validation.

Une sonde délibérée (par exemple pour vérifier la cohérence local / public d'une nouvelle famille) est acceptable si tu écris dans le journal la question qu'elle tranche.

**Comment soumettre** :
- **Mode A, par défaut** : donne-moi le chemin Windows du CSV (`\\wsl.localhost\Ubuntu\home\wass\track2\Deezer_Hack\data_challenge\submissions\<fichier>.csv`) ; je le dépose et je te rends le score public.
- **Mode B, seulement si `HACKDEEZER_COOKIE` est présent dans `.env`** (c'est moi qui l'y mets, après m'être connecté) : écris `submit.py` qui envoie le CSV comme la page, puis lit l'état sur `/web/team`. Tu peux alors soumettre sans me demander quand les étapes 3 à 5 sont remplies. N'affiche jamais ce cookie et ne tente jamais de te connecter à ma place.
- **La nuit en mode A**, les créneaux sont perdus si personne ne dépose : prépare quand même un CSV par heure, note-le dans le journal, et je déposerai le meilleur au réveil.

## Fin de course

- **Choix de la soumission retenue** : celle qui a le meilleur `holdout` parmi les meilleures en public. Si local et public divergent au-delà du bruit, expose-moi le choix : c'est moi qui épingle.
- **Avant 11 h 45** : un `README.md` de dix lignes sur la méthode dans `data_challenge/`, et le chemin du CSV final. Je poste dans le salon `soumissions`.

## Ce qui demande mon accord

- Lancer une machine payante, ou modifier quoi que ce soit sur AWS.
- `wsl --shutdown` ou toute modification de `.wslconfig`.
- `git push`, ou tout commit ailleurs que sur la branche `data-challenge`.
- Soumettre en dehors des conditions du mode B ; épingler une soumission.
- Télécharger des données externes ou appeler une API payante. Bibliothèques et modèles open source sont autorisés par le règlement ; pour des données externes, il est muet.

## Garde-fous

- Aucune donnée, aucun CSV, aucun secret dans git. Tout reste sous `data/` et `submissions/`, déjà ignorés. Ne lis ni n'affiche `.env` au-delà du nom des variables.
- Le code doit être écrit pendant le hackathon (règle 3) : les dépôts des équipes de 2018 servent de référence d'idées, ne copie pas leur code.
- Ne modifie rien dans `track1/`.
- Graines fixées, un script par étape, tout résultat reproductible depuis le dépôt.

## Comptes rendus

Après chaque créneau, six lignes au plus : heure, modèle soumis, score local (`dev` / `holdout`), score public, écart, prochaine étape. Entre deux créneaux, ne m'écris que si tu es bloqué sur une décision qui m'appartient.

## Pour commencer

1. Lis `research/SOTA.md`, `submissions/LOG.md` et l'annexe A ci-dessous. Vérifie l'heure et le prochain créneau.
2. Crée la branche `data-challenge`, le `pyproject.toml` et le harnais v2 ; retrouve 0,168 environ pour le voisinage K = 1 000, α = 2 sur `dev` avec le filtre.
3. Lance en parallèle les chantiers « transitions » et « re-ranker v1 » sur le contrat de fichiers.
4. Entre dans la boucle horaire.

## Annexe A — Recettes du RecSys Challenge 2018 (vérifiées sur les articles)

Extraites des articles et dépôts des équipes ; lu en entier : Kelen, KAENEN, vl6 ; de seconde main : Creamy Fireflies, synthèse de Zamani. Tous les réglages viennent d'une métrique à 500 prédictions sur 2,26 M morceaux : **reprends les formes, re-règle les valeurs**.

- **Kelen et al., 9e** (`github.com/proto-n/recsys-challenge-2018`) : poids `1/((f−1)^ρ + 1)` avec ρ de 0,35 à 0,44 ; cosinus entre playlists binaires ; K en milliers ; similarités min-max puis au carré ; avec 1 morceau visible, cosinus simple, K = 1 500, plus 7 % de poids pour la racine du nombre de playlists de même titre contenant le morceau ; titre seul par correspondance exacte sur titre normalisé. Sans effet chez eux : similarité d'artiste ou d'album, position côté voisines.
- **KAENEN, 7e** (`github.com/rn5l/rsc18`) : meilleur modèle seul, playlists en TF-IDF avec `tf = 1/(|p| + 50)`, cosinus, K = 1 000 ; variante morceau-à-morceau pondérée par l'IDF ; ALS implicite mauvais seul mais utile dans la fusion ; fusion min-max sur les 500 premiers avec des poids selon le nombre de morceaux visibles ; titres par racinisation, sinon distance d'édition.
- **vl6, 1er** (`github.com/layer6ai-labs/RecSys2018`) : étage 1, fusion de scores centrés-réduits (factorisation 0,1 ; CNN 0,4 ; playlist-à-playlist 0,3 ; morceau-à-morceau 0,3), chacun multiplié par `popularité^−(1−β)` (NDCG 0,355 → 0,373) ; étage 2, XGBoost en rang par paires, 150 arbres de profondeur 10, 90 000 playlists calquées sur les scénarios, 20 positifs et 20 négatifs par playlist (0,373 → 0,385) ; le plus gros gain vient des **features de paire** ; titre seul par SVD tronquée (playlists + morceaux) × titres, NDCG 0,208 contre 0,082 pour la popularité.
- **Creamy Fireflies** : morceau-à-morceau normalisé BM25, playlist-à-playlist en Tversky, réglages par scénario ; poids par classe d'hétérogénéité d'artistes, +0,006 de NDCG.
- **Synthèse des organisateurs** : 5 des 10 premiers à deux étages ; le simple voisinage restait compétitif ; les titres mal exploités par tous ; des morceaux tirés au hasard sont nettement plus faciles que les N premiers.

## Mises à jour

Ajouts datés d'une autre session. En cas de contradiction avec le texte ci-dessus, l'ajout le plus récent fait foi.

- **29/11, 09 h 10 à 10 h 10 — relance de l'équipe (utilisateur réveillé ; notée par l'orchestrateur à 10 h 15).** Cap inchangé, à fond jusqu'à midi ; objectif relevé à **0,216 en public** (9 h 45). Continuer la boucle des modèles appris et de leurs moyennes, préparer le mélange final (poids choisis sur `dev`, vérifiés sur `dev_uniform`, confirmés une fois sur `holdout`), faire travailler l'explorateur et l'éclaireur avec des tâches concrètes, ne jamais attendre sans job en arrière-plan. Chaque gain validé donne un CSV déposé au créneau ; l'utilisateur veut aussi des candidats de qualité égale pour « tenter sa chance » aux créneaux (10 h, 10 h 59). **Machines et copies de données : arrêt et suppression après midi seulement.** Une quatrième session, l'**antagoniste** (worktree `~/track2/Deezer_Hack-antagonist`, jobs préfixés `ant_`), cherche à battre le meilleur CSV par tout moyen légitime : lui donner l'accès en lecture aux prédictions et features, les créneaux, un créneau GPU, lui laisser l'instance G à la demande de us-east-1 ; rescorer ses CSV sur `dev` contre la référence, et le mettre en tête de `LOG.md` s'il gagne.

- **29/11, 03 h 35 — Modal, deux comptes (consigne de l'utilisateur, notée par l'orchestrateur à 3 h 50).** Un second compte Modal existe : profil `princesslyy`, configuré sur le portable, 30 $ de crédits à ne jamais dépasser (un plafond de dépense y est réglé). Il sert surtout à l'explorateur. L'ancien compte reste réservé au relais de l'orchestrateur (3,18 $ restants) : rien d'autre ne doit y tourner. Le nouveau compte ne voit pas le volume `deezcovery-dc`. Si l'explorateur a besoin de données sur ce compte : copie depuis les machines AWS vers un volume de ce compte, jamais depuis le portable ; pour cela, transférer la configuration Modal sur la machine sans jamais afficher le jeton, puis la retirer de la machine après usage. Le jeton est un secret : ni dans le dépôt, ni dans les journaux, ni dans les messages. Après 12 h, tout volume créé sur ce compte avec des données Deezer est à supprimer comme le reste.

- **29/11, 02 h 45 — consignes de l'équipe pour toute la nuit (l'utilisateur dort ; notées par l'orchestrateur à 2 h 55).** État : `f19` = 0,209 en public, 1er ex æquo. Ce qui paie : les modèles appris et leur moyenne (S1, réseaux de S2, encodeurs de l'explorateur) ; ce qui ne paie pas : les règles sur métadonnées. À faire : (1) pousser les moyennes jusqu'au bout (flotte de S1 à 8-16, `x_cknn_ens` à 8 encodeurs, réseaux de S2 réentraînés à chaque génération) ; (2) génération 3 dès que ces moyennes sont prêtes, puis génération 4 si le temps le permet ; (3) ramener la chaîne top 1 000 dans la génération suivante (S2 sur le top 512) si elle garde ses +0,0008 ; (4) audio : gardé seulement s'il gagne dans les arbres (mesuré : non). **Personne ne dépose avant le réveil** : `f19` reste le score public et la soumission retenue par défaut ; la validation locale décide. Ne rien attendre de l'utilisateur. L'ordre du fichier de test n'est pas utilisé. L'éclaireur a l'instance G à la demande de us-west-2. Modal reste à 30 € au total, l'explorateur garde une marge pour le relais. En tête de `LOG.md` : le meilleur CSV validé, toujours prêt, et un encadré « À ton réveil » de trois lignes (à déposer tout de suite, au créneau suivant, soumission proposée à épingler, avec `dev` et `holdout`). Échéances : dernière soumission sûre vers 10 h 45, fermeture à 12 h.

- **29/11, 00 h 00 — DIRECTIVE EN VIGUEUR : `prompts/directive_0h.md`** (objectif 0,30 en public, enregistrée telle quelle à 0 h 10). Elle remplace le plan horaire ci-dessus et tout message non reçu depuis 22 h. À relire à chaque boucle. Deux voies en parallèle : (1) le socle (second passage `st`, mots du titre `tk`, rétroaction `prf`, reste du paquet de l'explorateur), soumis dès qu'il est validé ; (2) le saut : S1 scoreur neuronal à l'échelle, S2 re-ranker neuronal par liste, S3 arbres plus gros sur le top 1 000, S4 pistes de l'explorateur, chacune confiée à un sous-agent. Les trois règles (référence rejouée, gain réel sur `dev` puis une confirmation sur `holdout`, CSV validé) et l'anti-fuite ne bougent pas. Infrastructure et conventions pour les sous-agents : `prompts/infra.md`. En tête de `submissions/LOG.md` : « Meilleur CSV à déposer », « Décisions en attente », table des machines.

- **28/11, 13 h 15 — v3.** Prompt réécrit ; il remplace les versions précédentes. Nouveautés : `research/SOTA.md`, table « Plafond des candidats », architecture en deux étages, protocole anti-fuite, plan horaire, versions des bibliothèques vérifiées.
- **28/11, 22 h 25 — cap donné par l'équipe (collé tel quel par l'orchestrateur à 22 h 35).** Diagnostic : plafond réel 0,319 @300 et 0,423 @1 000, rappel capté 0,166 → les bons morceaux sont déjà dans nos candidats, le goulot est la discrimination, pas la génération. Pour un rappel d'environ 0,25 il faut passer d'environ 9,6 à 14,5 bons morceaux dans le top 50 (précision@50 de 19 % à 29 %). (1) **Audit** (30 min de CPU), tout de suite : (a) embeddings collaboratifs lus en int8 signé, valeur = code × échelle, liste vide = absence et non vecteur nul ; contrôle : les 10 plus proches voisins de 5 morceaux connus sont du même artiste ou du même genre ; (b) vérité = toute la suite de la playlist, même au-delà de 50, calcul identique à `evaluate.py` sur 200 playlists ; (c) décalage entre ensembles : moyenne et part de NaN de chaque feature v8 sur `rr_train`, `dev` et `test`, signaler toute feature dont la distribution sur `test` s'écarte de `dev`. (2) **Signaux discriminants sur toutes les lignes candidates, priorité absolue** : (a) score de l'ordre seul sur les lignes de `dev` pour nnp2, nnp3 et EASE par λ ; (b) scores nnp, EASE (meilleur λ) et ALS en features, avec pour chaque score de générateur son rang dans la requête, le score divisé par le maximum de la requête et le z-score dans la requête ; (c) features de paire : nombre de morceaux visibles avec lesquels le candidat co-apparaît au moins 2 fois, maximum et moyenne de P(candidat | morceau visible), et les mêmes sur les 3 derniers visibles ; (d) trois features de la chasse au levier : alignement (le candidat est-il après le dernier morceau partagé dans les playlists voisines, à quelle distance moyenne), temps (`song_id` et `album_id` du candidat comparés au maximum et à la médiane de ceux des visibles), titre (part des playlists de même titre qui contiennent le candidat, parmi celles qui partagent au moins un morceau visible). (3) **Re-ranker v9**, sélection sur `dev`, règles inchangées ; comparer top 1 000 contre top 300, un modèle par scénario contre un modèle unique, `lambdarank` contre `binary`. (4) GPU : si EASE et nnp3 partagent un GPU et que la mémoire libre passe sous 10 Go, les enchaîner. (5) Une session d'exploration tourne en parallèle (worktree `~/track2/Deezer_Hack-explore`, branche `explore`) : anatomie des erreurs et signaux nouveaux, ne pas la refaire ; elle n'écrit que dans `data/explore/`, `data/cands/x_*/` et `/vol/explore/`, ne prend jamais `data/.heavy.lock`, n'utilise aucun GPU d'AWS ; ses leviers arrivent en lignes datées « explorateur » ci-dessous, jamais évalués sur `dev` : l'orchestrateur les évalue avant de les intégrer. (6) À 23 h, un tableau unique : audit, scores seuls de nnp2, nnp3 et EASE par λ, plafond réel de l'union avec les nouveaux générateurs, état de v9. (7) Dimanche après 12 h : supprimer les copies des données Deezer sur Modal et sur la machine GPU. Créneaux : soumission seulement si un gain validé est prêt.
- **28/11, 22 h 35 — réponses de l'orchestrateur, mesurées.** Plafond de l'union à taille égale sur `dev` (`dc/ceil_union.py`) : voisinage 400 + EASE 150 = 0,3295 contre 0,3296 pour le voisinage seul coupé à la même taille ; voisinage 500 + EASE 300 = 0,3559 contre 0,3582 ; voisinage 400 + préfixes 150 = 0,3300 contre 0,3329. **Ni EASE ni les préfixes n'apportent de candidats que le voisinage n'a pas** : la génération n'est pas le goulot, ce qui confirme le diagnostic. Feature « temps » : morte avant mesure, `song_id`, `album_id` et `artist_id` sont des UUID aléatoires, sans ordre. Échelle de quantification : sans information, la norme réelle (codes × échelle) vaut 1,000 pour tous les morceaux.
- **28/11, 17 h 00 — accélération.** Une autre équipe est à 0,199 en public. Sans toucher aux trois règles : (1) soumettre le re-ranker au premier créneau où il remplit la règle 2, aucun créneau à vide si un gain validé existe ; (2) Modal pour paralléliser, portable pour générer et valider les CSV : rr_train à au moins 50 000 requêtes (même tirage, mêmes exclusions), lambdarank et binary en parallèle, 1 000 candidats si le plafond @1 000 dépasse nettement @500 ; (3) features prioritaires : quasi-doublons (recouvrement maximal d'une voisine, nombre de voisines à au moins 5 visibles communs contenant le candidat, distance après le dernier morceau commun dans la meilleure voisine), transitions dernier et avant-dernier visible vers candidat normalisées par la fréquence, cosinus avec chacun des 3 derniers visibles ; (4) générateur titre dédié pour « titre seul » (exact, n-grammes, favoris), jugé sur ce seul scénario ; (5) rien ne se règle sur le public ; une sonde reste permise si le journal dit la question qu'elle tranche.
- **28/11, 23 h 55 — explorateur.** Levier x_second_passage (second passage avec contexte de liste + mots du titre) : +0,0040 de score sur le grand banc (IC 90 % [+0,0035 ; +0,0045] ; 20 000 requêtes de rr_train pour entraîner, 10 000 pour tester, binary v8), +0,0046 [+0,0041 ; +0,0051] avec les poids alignés sur la métrique ; blocs déjà portés par l'orchestrateur (`dc/stack_feats.py`, `dc/title_tok.py`), scripts d'origine dans `~/track2/Deezer_Hack-explore/data_challenge/explore/` (stack.py, stack2.py, stack3.py, title_tok.py, pack.py), détails dans `data/explore/FINDINGS.md`.
- **29/11, 01 h 20 — explorateur.** Levier x_cknn (voisinage de playlists appris par contraste, titre dans la tour requête) : +0,0019 de score par-dessus v9p + second passage sur le banc à jour (IC 90 % [+0,0014 ; +0,0023] ; sous la barre de +0,004 mais meilleur bloc nouveau, hors échantillon sans plis) ; scores par ligne v8 pour rr_train, dev, dev_uniform, holdout, test dans `/explore/nn/x_cknn_vote/` et `/explore/nn/x_cknn_item/` du volume (à copier dans `data/nn/`, puis NN_NAMES) ; recette `explore/cknn2.py`, détails dans `data/explore/FINDINGS.md`. Rappel des mesures à pleine taille : second passage +0,0009 sur dev, x_title_backoff +0,0003.
