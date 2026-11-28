# Recherche approfondie — gagner un challenge de continuation de playlists en 23 heures

## Contexte

Nous sommes une équipe de data scientists engagée dans un hackathon de 24 heures. L'épreuve est un challenge compétitif de recommandation musicale : compléter des playlists partiellement masquées. Quinze équipes s'affrontent sur un classement en direct ; le challenge se termine demain à midi.

Nous avons déjà une première solution solide, détaillée plus bas, qui nous place en tête pour l'instant. Nous ne cherchons donc pas un tutoriel sur les systèmes de recommandation. Nous cherchons à savoir **quoi construire pendant les 20 prochaines heures** pour creuser l'écart.

## But de la recherche

1. Identifier **l'architecture la plus adaptée** à ce problème précis, et les briques qui la composent.
2. **Chiffrer le gain attendu de chaque brique**, preuves à l'appui, pour que nous puissions les classer par gain rapporté au temps de travail.
3. Trouver des **idées innovantes et différenciantes**, au-delà du simple entraînement d'un modèle sur les données : toutes les équipes feront « voisinage + boosting », nous voulons ce que les autres ne feront pas.
4. Nous dire **ce qu'il ne faut pas faire** : les techniques en vogue qui rapportent peu ici ou ne tiennent pas dans le délai.

## Le problème

- **Tâche** : pour 7 000 playlists de test, proposer 50 morceaux classés, sans reproposer les morceaux déjà visibles.
- **Score** : moyenne harmonique de NDCG@50 et de Recall@50, chacun moyenné par playlist, pertinence binaire. Le rappel est divisé par le nombre total de morceaux masqués (médiane d'environ 44), donc il plafonne vers 0,80. L'IDCG est calculé sur min(50, nombre de morceaux masqués).
- **Six scénarios de test** :
  - titre seul : 10 % des playlists ;
  - titre + premier morceau : 10 % ;
  - 5 premiers morceaux, sans titre : 10 % ;
  - 10 premiers morceaux, sans titre : 10 % ;
  - titre + 10 premiers morceaux : 50 % ;
  - titre + 25 morceaux tirés au hasard dans la playlist : 10 %.
  Sauf dans le dernier cas, on voit le **début** de la playlist et il faut prédire **la suite**.
- **Ce protocole reprend presque à l'identique celui du RecSys Challenge 2018 (Spotify Million Playlist Dataset).** Différences : 50 prédictions au lieu de 500, une métrique différente, un catalogue plus grand et à plus longue traîne, et des embeddings fournis.

## Les données

- **1 million de playlists d'entraînement** complètes, issues d'un service de streaming : titre, liste **ordonnée** des morceaux, nombre d'artistes et d'albums distincts, nombre d'utilisateurs ayant mis la playlist en favori. Longueur médiane 51, moyenne 67, maximum 250. Chaque playlist a au moins 3 artistes distincts.
- **67 millions d'occurrences pour 8,3 millions de morceaux distincts.** Très longue traîne : 56 % des morceaux n'apparaissent qu'une fois ; les 100 000 morceaux les plus fréquents ne couvrent que 52 % des occurrences, le premier million 80 %.
- **Titres** : toujours présents à l'entraînement, en minuscules, très courts (59 % font un seul mot), multilingues (français, portugais du Brésil, anglais, espagnol) ; ce sont surtout des genres, des humeurs, des activités. 96 % des titres de test existent à l'identique à l'entraînement. Mais le titre est un signal diffus : sous un même titre fréquent, 77 % des occurrences sont des morceaux différents.
- **Beaucoup de playlists dérivent les unes des autres** : pour 13 % des playlists de test à 10 morceaux visibles, il existe une playlist d'entraînement qui contient ces 10 morceaux ; pour 67 %, une qui en contient au moins 5. Un début strictement identique, dans le même ordre, existe pour 3 à 4 % du test.
- **L'ordre porte de l'information** : le morceau suivant a le même artiste dans 28 % des cas ; les derniers morceaux visibles prédisent la suite immédiate deux fois mieux que les premiers. En revanche, seuls 14 % des morceaux masqués partagent un artiste avec l'un des 10 premiers.
- **Métadonnées par morceau** : titre, artiste principal, album, extrait de paroles de 500 caractères (pour 24 % des morceaux), rang de popularité externe.
- **Embeddings fournis** : un embedding collaboratif de 128 dimensions, appris sur les cooccurrences en playlists et en sessions d'écoute, disponible pour 59 % des morceaux (88 % des occurrences) ; un embedding audio de 1 024 dimensions.

## Où nous en sommes

- **Baseline des organisateurs** (XGBoost pointwise sur 3 000 candidats populaires) : 0,036.
- **Notre soumission actuelle : 0,172** (NDCG@50 0,209, Recall@50 0,147). C'est un voisinage par playlists : chaque morceau visible pèse en raison inverse de sa fréquence, on garde les 1 000 à 3 000 playlists d'entraînement les plus proches, on élève leurs similarités au carré, et on somme. Pour « titre seul », on compte les morceaux des playlists de même titre exact.
- **Scores locaux par scénario** : titre seul 0,11 ; titre + 1 morceau 0,15 ; 5 ou 10 premiers morceaux 0,17 à 0,18 ; 25 morceaux au hasard 0,27.
- **Ce qui ne bouge plus** : faire varier le nombre de voisines ou l'exposant d'amplification déplace le score de moins de 0,004. Ajouter le score de titre aide un peu avec un seul morceau visible et dégrade dès qu'il y en a dix.
- **Ce que nous connaissons déjà de la littérature** : les recettes des équipes classées 1re, 7e et 9e du RecSys Challenge 2018 (voisinage pondéré, fusion de modèles de premier étage, re-ranking par boosting avec features de paire candidat–morceaux visibles). Inutile de nous les réexpliquer ; dis-nous ce qui a fait mieux depuis.

## Questions précises

1. **Depuis 2018**, quels modèles ou quelles combinaisons ont battu les ensembles gagnants sur la continuation de playlists (Million Playlist Dataset ou tâche équivalente) ? De combien, et ces résultats ont-ils été reproduits ?
2. **Quels générateurs de candidats complètent le mieux un voisinage par playlists** sur un catalogue de 8 millions de morceaux : voisinage morceau-à-morceau, marches aléatoires sur graphe (RP3beta), modèles linéaires (SLIM, EASE et leurs variantes creuses), factorisation implicite, auto-encodeurs, réseaux de graphe ? Lesquels passent à cette échelle sur une machine de 16 Go, et à quel coût ?
3. **Re-ranking** : quelles features, quel objectif (LambdaMART, rang par paires), quel échantillonnage des négatifs et quelle construction du jeu d'entraînement donnent le plus ? Quel gain attendre sur un premier étage déjà bon, et quels pièges de fuite d'information éviter ?
4. **Titres courts, multilingues et diffus** : comment en tirer plus que la correspondance exacte ? Embeddings de phrases multilingues, n-grammes de caractères, factorisation titre × morceaux, modèle texte-vers-morceau, expansion par un LLM open source. Les organisateurs du challenge de 2018 ont conclu que personne n'avait su bien exploiter les titres : quelqu'un y est-il parvenu depuis ?
5. **Playlists dérivées et ordre** : quelles méthodes exploitent le mieux les quasi-doublons et la séquence (appariement de préfixes, transitions entre morceaux, modèles de session, continuation d'album) sans réseau de neurones lourd ?
6. **Longue traîne et embeddings fournis** : comment les meilleures solutions utilisent-elles des embeddings collaboratifs ou audio pré-calculés pour recommander des morceaux rares ou jamais vus ? Recherche par plus proches voisins, modèle à deux tours, features de re-ranker ?
7. **Modèles neuronaux séquentiels** (transformers de prochain item et variantes récentes) avec un vocabulaire de plusieurs millions de morceaux : est-ce réaliste en moins de 6 heures, sur 1 à 8 GPU de 48 Go ? Existe-t-il des preuves qu'ils battent un bon voisinage sur cette tâche précise ?
8. **Optimisation de la métrique** : avec exactement 50 prédictions et une moyenne harmonique NDCG/rappel, y a-t-il mieux à faire que trier par pertinence estimée ? Correction du biais de popularité, calibration par scénario, fusion de listes.
9. **Savoir-faire de compétition** : conception d'une validation locale fidèle, limitation du sur-apprentissage d'un classement public avec une vingtaine de soumissions, usage des morceaux visibles du test comme données d'entraînement supplémentaires, pseudo-étiquetage, empilement de modèles.
10. **Idées hors des sentiers battus** : toute approche peu répandue mais plausible ici. Signale à part celles qui exigent des données externes.

## Contraintes à respecter dans tes recommandations

- **Temps** : environ 20 heures de travail, une soumission par heure, une vingtaine au total. Le classement public ne porte que sur une partie du test ; le classement final sur le reste.
- **Machines** : de façon certaine, un ordinateur portable à 12 threads et 16 Go de RAM, sans GPU NVIDIA. Peut-être 1 à 8 GPU cloud de 48 Go. Donne le coût de chaque technique dans les deux cas.
- **Règlement** : bibliothèques et modèles open source autorisés ; tout le code doit être écrit pendant l'événement ; l'usage de données externes n'est pas confirmé.

## Ce que nous attendons en retour

Un rapport en français (termes techniques en anglais), orienté décision :

1. **Synthèse** en cinq lignes : l'architecture que tu recommandes.
2. **Tableau classé par gain attendu par heure de travail**, dix à quinze lignes : technique, preuve (source et chiffre exact), gain attendu, coût sur CPU seul et avec GPU, bibliothèque ou dépôt de référence avec sa licence, risque.
3. **Trois à six idées différenciantes**, réalisables en moins de quatre heures chacune, en séparant ce qui est prouvé de ce qui est spéculatif.
4. **À ne pas faire**, avec la raison.
5. **Points non résolus** : là où les sources se contredisent ou manquent.

Appuie chaque affirmation chiffrée sur sa source primaire (article, dépôt de code, rapport d'équipe), avec le lien, le jeu de données et la métrique. Préfère les comparaisons reproduites par des tiers aux gains annoncés par les auteurs, et dis-le quand un résultat n'a jamais été reproduit.
