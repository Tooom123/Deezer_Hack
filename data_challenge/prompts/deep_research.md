# Brief de recherche — état de l'art « playlist continuation » pour un hackathon de 24 h

Sujet large : découpe-le en **5 axes sans recouvrement** (listés plus bas), un sous-agent par axe, puis une seule passe de compléments. Nous sommes en compétition contre la montre : vise un rapport utilisable en 30 minutes, pas l'exhaustivité.

## Pourquoi cette recherche

Nous participons à un data challenge de recommandation musicale (fin dimanche 29 novembre 2026 à 12 h, heure de Paris). Nous savons déjà entraîner des modèles classiques. Ce que nous attendons de toi : **savoir où mettre nos heures** — quelles briques rapportent le plus sur ce problème précis, lesquelles sont des pièges, et quelles idées peu répandues peuvent nous différencier des 14 autres équipes qui feront toutes « kNN + boosting ».

## Le problème (faits mesurés, à prendre comme donnés)

- **Tâche** : pour 7 000 playlists de test partiellement masquées, proposer 50 morceaux classés, sans reproposer les morceaux visibles.
- **Score** : moyenne harmonique de NDCG@50 et Recall@50, chacun moyenné par playlist. Pertinence binaire. Le dénominateur du rappel est le nombre total de morceaux masqués (médiane ≈ 44), donc le rappel moyen est plafonné vers 0,80. IDCG calculé sur min(50, nombre de masqués).
- **Six scénarios de test** : titre seul (702 playlists) ; titre + 1er morceau (682) ; 5 premiers morceaux sans titre (710) ; 10 premiers sans titre (722) ; titre + 10 premiers (3 500, soit la moitié) ; titre + 25 morceaux tirés au hasard (684). Sauf dans le dernier cas, les morceaux visibles sont **le début** de la playlist et il faut prédire **la suite**.
- **Entraînement** : environ 1 million de playlists complètes d'un service de streaming, chacune avec un titre, la liste **ordonnée** de ses morceaux, et quelques compteurs (nombre de morceaux, d'artistes distincts, d'albums distincts, de favoris). Longueur : médiane 50, moyenne 67, 10 % sous 14, 10 % au-dessus de 149, maximum 250. Pas de doublon dans une playlist.
- **Titres** : présents sur 100 % des playlists d'entraînement, déjà normalisés en minuscules, très courts (médiane : 1 mot, 8 caractères), multilingues (français, portugais du Brésil, anglais, espagnol), surtout des genres, humeurs, activités, artistes ou œuvres. 96 % des titres de test existent à l'identique dans le train, mais un même titre recouvre des morceaux très divers : sous un titre fréquent, 77 % des occurrences sont des morceaux différents.
- **Catalogue à très longue traîne** : 8,3 millions de morceaux distincts pour 67 millions d'occurrences, dont 56 % vus une seule fois ; les 100 000 morceaux les plus fréquents ne couvrent que 52 % des occurrences, le premier million 80 %.
- **Beaucoup de playlists dérivées les unes des autres** : pour 13 % des playlists de test à 10 morceaux visibles, une playlist d'entraînement contient ces 10 morceaux ; pour 67 %, au moins 5. Un préfixe ordonné strictement identique existe pour 3 à 4 % du test.
- **L'ordre compte** : deux morceaux adjacents se retrouvent adjacents dans une autre playlist 7 fois plus souvent que deux morceaux quelconques de la même playlist.
- **Métadonnées par morceau** : titre, artiste principal, album, un extrait de paroles de 500 caractères au plus (facultatif), un rang de popularité (1 à 1 000 000), un embedding collaboratif pré-calculé de 128 dimensions (appris sur les cooccurrences en playlists **et** en sessions d'écoute, disponible pour 59 % des morceaux soit 88 % des occurrences), et un embedding audio de 1 024 dimensions. Les deux sont quantifiés en int8 avec une échelle par morceau.
- **Où nous en sommes** : la baseline officielle (XGBoost pointwise sur 3 000 candidats populaires) obtient 0,036. Notre première soumission, un voisinage par playlists (poids de fréquence inverse, un à trois milliers de voisines, similarités élevées au carré, repli sur le titre exact), obtient **0,172** au classement public (NDCG@50 0,209, Recall@50 0,147). Par scénario, en local : titre seul 0,11 ; titre + 1 morceau 0,15 ; 5 ou 10 premiers morceaux 0,17 à 0,18 ; 25 morceaux au hasard 0,27. Faire varier le nombre de voisines ou l'amplification ne change presque plus rien. La question n'est donc plus « par quoi commencer » mais **« qu'ajouter à un bon voisinage »**.
- **Contraintes** : environ 23 h restantes ; **une soumission par heure**, soit une vingtaine au total ; le classement public porte sur un sous-ensemble du test, le classement final sur le reste. Bibliothèques et modèles open source autorisés ; tout le code doit être écrit pendant l'événement.
- **Machines** : sûr, un portable 12 threads / 16 Go de RAM sans GPU NVIDIA. Possible mais non garanti, de 1 à 8 GPU cloud de 48 Go. Pour chaque technique, donne donc le coût en CPU seul **et** avec GPU.

Ce problème reprend presque à l'identique le protocole du **RecSys Challenge 2018 (Spotify Million Playlist Dataset)**. Différences à garder en tête : 50 prédictions au lieu de 500, métrique différente, catalogue plus grand et plus long, embeddings fournis.

## Les 5 axes (un sous-agent chacun)

1. **Recettes gagnantes de l'analogue direct.** Solutions du top 10 du RecSys Challenge 2018 (pistes main et creative) : architecture, traitement par scénario (titre seul, premiers morceaux, morceaux aléatoires), features du re-ranker, résultats d'ablation chiffrés. Puis les articles de 2019 à 2026 qui s'évaluent sur le Million Playlist Dataset : un modèle seul a-t-il depuis battu ces ensembles, et de combien ?
2. **Génération de candidats sur un catalogue de plusieurs millions d'items.** Voisinage et modèles linéaires (ItemKNN et ses variantes, RP3beta, SLIM, EASE et ses versions creuses ou passant à l'échelle), factorisation implicite bien réglée, auto-encodeurs, modèles de graphe. Pour chacun : qualité relative établie par des comparaisons **reproduites**, coût mémoire et temps à cette échelle, bibliothèque open source fiable. Dis clairement lesquels ne passent pas à 5–10 millions d'items.
3. **Modèles sensibles à l'ordre et modèles neuronaux.** Transformers de prédiction du prochain item et leurs variantes récentes, entraînement avec un vocabulaire de plusieurs millions d'items (softmax échantillonné, négatifs in-batch, identifiants sémantiques), recettes multi-GPU tenant en moins de 6 h. Existe-t-il des preuves qu'ils battent un bon voisinage **sur la continuation de playlists** ? Quelles pondérations simples de position exploitent l'ordre sans réseau de neurones ?
4. **Démarrage à froid et information annexe** (20 % du test n'a que le titre, ou le titre et un morceau). Appariement de titres courts et multilingues (n-grammes de caractères, embeddings de phrases multilingues, expansion par LLM), titre → playlists voisines → morceaux, modèles texte-vers-morceau. Usage d'embeddings collaboratifs et audio pré-calculés pour les morceaux rares. Signale à part tout ce qui nécessite des données externes : leur usage n'est pas confirmé par le règlement.
5. **Re-ranking, fusion et optimisation de la métrique.** Features et objectifs des rankers par boosting utilisés par les gagnants, alternatives neuronales, fusion de listes (reciprocal rank fusion, stacking). Astuces propres à la compétition : usage transductif des morceaux visibles du test, modèles par scénario, détection de playlists quasi dupliquées, continuation d'album ou de discographie. Conception d'une validation locale fidèle et moyens d'éviter le sur-apprentissage du classement public avec 20 soumissions.

Les noms cités ci-dessus sont des **pistes à vérifier, pas des conclusions**. Cherche activement les résultats qui les contredisent, et ajoute ce que nous n'avons pas listé.

## Règles de travail

- Vérifie chaque affirmation chiffrée sur la source primaire (article, dépôt de code, rapport de l'équipe), pas sur un résumé. Cite le chiffre exact et son contexte (jeu de données, métrique).
- Préfère les comparaisons reproduites par des tiers aux gains annoncés par les auteurs. Dis-le quand un résultat n'a jamais été reproduit.
- Période : 2018 à aujourd'hui, en privilégiant les solutions de compétition et les dépôts de code exécutables.
- Dans tes requêtes web, n'utilise que des termes techniques publics. N'y mets aucun nom d'équipe, d'événement ou d'extrait de données.

## Livrable

Écris le rapport **en français** (termes techniques en anglais) dans `data_challenge/research/SOTA.md`, 3 pages au maximum hors tableau, avec citations cliquables :

1. **Synthèse en 5 lignes** : l'architecture que tu recommandes pour ce problème et ce délai.
2. **Tableau classé par gain attendu par heure de travail** (10 à 15 lignes) : technique · preuve (source et chiffre) · gain attendu · coût CPU seul / avec GPU · bibliothèque ou dépôt (avec licence) · risque.
3. **Idées différenciantes** (3 à 6) : peu répandues, plausibles en moins de 4 h chacune, avec la preuve disponible et ce qui reste spéculatif.
4. **À ne pas faire** : techniques populaires mais à faible rendement ici, avec la raison.
5. **Non résolu** : points où les sources se contredisent ou manquent.
