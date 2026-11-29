# Idées pour le re-ranking : revue de littérature (35 min)

Contexte : candidats issus d'un kNN de voisinage (top 500), re-ranker LightGBM lambdarank avec environ 100 features. Score actuel environ 0,20 (recall@50 0,167, NDCG@50 0,24). Plafond d'un re-ranker parfait : recall 0,345 à 500 candidats.

Les idées sont classées par gain attendu par heure de travail. Les gains « rapportés » viennent des sources citées ; les estimations pour notre pipeline sont les miennes et sont signalées comme telles.

---

## 1. Features « playlist × morceau » de contenu (artiste, album, similarité latente)

- **Idée.** Pour chaque candidat, calculer des statistiques contre les morceaux de la graine :
  - nombre et fraction de morceaux de la graine du même artiste ou du même album ;
  - même artiste que le dernier morceau de la graine ;
  - cosinus moyen, max et min entre l'embedding CF 128-d du candidat et ceux de la graine (idem avec l'embedding audio) ;
  - écart de popularité et de durée du candidat par rapport à la moyenne de la playlist.
- **Mécanisme.** Ces signaux de similarité passent par les métadonnées, pas par la co-occurrence. Ils couvrent donc la longue traîne, où la co-occurrence est trop rare pour servir.
- **Gain rapporté.** Le 1er de RecSys Challenge 2018 écrit que ce groupe de features a apporté « the biggest improvement over the first stage ». Le second étage complet fait passer le R-precision de 0,1866 (blend) à 0,1985 (+6 % relatif) et le NDCG de 0,3728 à 0,3846. L'article ne donne pas d'ablation chiffrée par groupe de features. Source : https://www.cs.toronto.edu/~mvolkovs/recsys2018_challenge.pdf (section 2.2, Table 1).
- **Coût.** 1,5 à 2 h (jointures vectorisées sur les 500 candidats × graine).
- **Déjà couvert ?** Partiellement : le « prefix alignment » et la co-occurrence item-item existent. Vérifier que les comptes artiste/album et les stats de cosinus CF et audio sont bien là. Sinon, c'est la piste n°1.

## 2. Features d'homogénéité (playlist et morceau)

- **Idée.**
  - Homogénéité de la playlist : similarité moyenne entre les morceaux de la graine et leur centroïde (CF et audio), dispersion des artistes (nombre d'artistes distincts divisé par la longueur).
  - Homogénéité du morceau : similarité moyenne entre le morceau et les playlists d'entraînement qui le contiennent (précalculable une fois pour les 8,3 M morceaux).
- **Mécanisme.** Ces features disent au GBDT quand faire confiance au contenu ou à l'artiste et quand s'en remettre au voisinage. C'est une interaction que le modèle ne peut pas inventer seul.
- **Gain rapporté.** Le 1er de 2018 décrit l'homogénéité comme « one of the most important features » de son groupe, sans chiffre. Même source que l'idée 1.
- **Coût.** 1 h.
- **Déjà couvert ?** Probablement non.

## 3. Variantes des scores de voisinage avec dé-biaisage de popularité

- **Idée.** Ajouter comme features les scores user-user et item-item multipliés par popularité^-(1-β), pour plusieurs valeurs de β. Le 1er de 2018 a retenu β = 0,6 en user-user et β = 0,9 en item-item. Ajouter aussi une pondération IDF des morceaux dans la similarité playlist-playlist.
- **Mécanisme.** Le GBDT voit le même signal à plusieurs niveaux de pénalisation de popularité. Il peut alors remonter les morceaux de niche bien ancrés dans le voisinage. Cela aide surtout le recall, car les morceaux populaires sont déjà bien classés.
- **Gain rapporté.** Le 1er de 2018 écrit « significantly improving the accuracy of both User-User and Item-Item » (source de l'idée 1, section 2.1). L'IDF est un ingrédient central du kNN classé 3e du creative track (Ludewig et al., https://web-ainf.aau.at/pub/jannach/files/Workshop_RecSys_Challenge_2018.pdf).
- **Coût.** 1 h : réutiliser le code kNN et sortir 2 ou 3 colonnes de plus.
- **Déjà couvert ?** À vérifier. Si le kNN n'a qu'une seule normalisation, c'est quasi gratuit.

## 4. Embeddings de morceaux composés de métadonnées dans le transformeur causal

- **Idée.** Dans le petit transformeur « préfixe → morceaux suivants », représenter un morceau par la somme des embeddings de son id, de son artiste, de son album et de buckets de popularité et de durée. Augmenter aussi la taille du modèle et la durée d'entraînement : nous avons 2 gros GPU.
- **Mécanisme.**
  - Les morceaux rares héritent du signal de leur artiste et de leur album, alors qu'un id seul n'apprend rien sous 5 occurrences.
  - L'objectif « prédire n'importe quel morceau futur » plutôt que « le suivant » est celui que le 1er de 2018 jugeait crucial : un modèle entraîné sur le seul morceau suivant se focalise sur le dernier morceau.
- **Gain rapporté.**
  - Sur ce même jeu d'un million de playlists (500 recommandations, 1 à 10 morceaux visibles), le transformeur à features (FM-Transformer) atteint 40,46 % de recall et 29,21 de NDCG, contre 36,94 % et 27,66 pour SKNN, soit +9,5 % de recall et +5,6 % de NDCG en relatif. La variante id seul (MF-Transformer) fait 39,76 % et 29,04.
  - Attention : SKNN reste meilleur avec 1 ou 2 morceaux visibles.
  - Sources : https://arxiv.org/abs/2304.09061 (Table 2). Pour l'objectif, la source de l'idée 1, section 2.1 « CNN » : ce modèle CNN reçoit le plus gros poids du blend (0,4) alors qu'il est le moins bon seul.
- **Coût.** 3 à 4 h (réentraînement, puis recalcul de la feature pour les 100 k requêtes et le test).
- **Déjà couvert ?** L'objectif est couvert (« prefix → later tracks »). La représentation par métadonnées et la taille du modèle sont peut-être à améliorer.

## 5. Titre : lissage par SVD nom × morceau ou embedding de titre normalisé

- **Idée.** Normaliser les titres : minuscules, suppression des emojis et de la ponctuation, stemming. Puis factoriser par SVD tronquée une matrice où chaque ligne est une playlist (one-hot de son nom) ou un morceau (compte des noms des playlists qui le contiennent). Le score titre → candidat est le produit scalaire.

  En variante, utiliser un petit encodeur de phrases ou fastText sur le titre, puis le cosinus avec un « profil titre » du morceau (moyenne des embeddings de titres des playlists qui le contiennent).
- **Mécanisme.**
  - Les comptes conditionnels au titre exact sont très creux : 92 944 titres uniques en brut contre 17 381 une fois normalisés (https://arxiv.org/pdf/1810.01520, Table 1).
  - La SVD ou l'embedding généralise aux titres voisins (« chill vibes » et « chillin »).
  - L'analyse officielle constate que les modèles faisaient *moins bien* avec le titre à cause du surapprentissage sur ces titres creux (même source, section résultats).
- **Gain rapporté.**
  - En titre seul, la SVD de noms fait 0,1106 de R-precision et 0,2083 de NDCG, contre 0,0395 et 0,0815 pour la popularité (source de l'idée 1, Table 1).
  - Sur ce même scénario titre seul, une source secondaire rapporte 0,1093 et 0,2451 pour une méthode par matrices de similarité (Faggioli et al.) contre 0,0837 et 0,1260 pour fastText avec clusters (Title2Rec, https://iris.polito.it/retrieve/handle/11583/2712365/207115).
- **Coût.** 1,5 h.
- **Déjà couvert ?** En partie, par les comptes conditionnels au titre. Le gain attendu se concentre sur les scénarios « titre seul » et « titre + 1 morceau », qui sont aussi ceux où le kNN est le plus faible.

## 6. Facteurs latents WRMF/ALS entraînés sur tout le catalogue

- **Idée.** Entraîner un ALS implicite sur GPU (rang 128 à 200, α élevé, de l'ordre de 100 dans l'article) sur les 67 M occurrences. Features : produit scalaire playlist × candidat (le vecteur playlist est obtenu par fold-in de la graine), rang du candidat selon ALS, homogénéité ALS (idée 2).
- **Mécanisme.** L'embedding CF pré-entraîné ne couvre que 59 % des morceaux. Un ALS maison couvre 100 % des candidats et capture les motifs globaux que le kNN rate (l'article le dit explicitement : les modèles latents et de voisinage sont complémentaires).
- **Gain rapporté.**
  - Seul, WRMF fait 0,1641 de R-precision contre 0,1772 pour item-item. Dans le blend, il apporte du signal complémentaire.
  - Le blend fait 0,1866 contre 0,1772 pour le meilleur modèle seul (+5 %).
  - Source de l'idée 1, Table 1.
- **Coût.** 1,5 à 2 h (ALS GPU en quelques minutes ; le fold-in et les features prennent l'essentiel du temps).
- **Déjà couvert ?** Partiellement, par EASE et l'embedding pré-entraîné. Si EASE est restreint à un sous-catalogue, l'ALS apporte la couverture complète.

## 7. Bagging et ensemble de rankers GBDT

- **Idée.** Entraîner 3 à 5 rankers avec des graines, des sous-échantillons de requêtes et des objectifs différents (LightGBM lambdarank, LightGBM rank_xendcg, XGBoost rank:ndcg ou CatBoost YetiRank), puis moyenner les rangs normalisés par requête.
- **Mécanisme.** Réduction de variance. C'est la pratique standard des podiums de compétitions à plusieurs étages : les solutions top d'une compétition de recommandation de sessions e-commerce combinent plusieurs folds et plusieurs bags de rankers XGBoost (https://github.com/bschifferer/Kaggle-Otto-Comp).
- **Gain rapporté.** Pas de chiffre public isolé. Les auteurs disent seulement que le passage à 5 folds améliore le leaderboard. Mon ordre de grandeur habituel : +0,5 à +1 % relatif.
- **Coût.** 1 h de travail humain plus du calcul (96 cœurs au total).
- **Déjà couvert ?** Non. C'est un gain faible mais quasi certain, à lancer en fond.

## 8. Cascade : un ranker léger sur 1 000 à 2 000 candidats, puis le ranker complet sur le top 500

- **Idée.** Un premier LightGBM avec 10 à 15 features bon marché (scores des générateurs, popularité, artiste dans la graine) re-classe 1 000 à 2 000 candidats et garde les 500 meilleurs pour le ranker complet.
- **Mécanisme.** Le plafond passe de 0,345 (top 500 du kNN) à environ 0,405 (top 1 000). Plus nouveaux générateurs n'ajoutaient rien *à taille de liste égale*. Ici, c'est le tri des candidats qui change, pas leur source.
- **Gain rapporté.** Le 1er de 2018 re-classait 20 000 candidats (plus de 90 % de recall, environ 60 % dans le top 1 000) au lieu de quelques centaines (source de l'idée 1, introduction). Il n'y a pas d'ablation sur la taille de la liste.
- **Estimation (la mienne).** Le gain est probablement faible, car un morceau classé 500 à 1 000 par le kNN atteint rarement le top 50. À tester d'abord hors ligne : quelle fraction des positifs du top 50 final viendrait des rangs 500 à 1 000 ?
- **Coût.** 2 à 3 h, et le calcul des features double.
- **Déjà couvert ?** Non.

## 9. Ré-ordonnanceur neuronal listwise (self-attention sur la liste de candidats) empilé sur le GBDT

- **Idée.** Un transformeur sans encodage positionnel prend en entrée les 500 candidats d'une requête (les environ 100 features normalisées, plus l'embedding du morceau et le score du GBDT). Il est entraîné avec une loss softmax ou ListNet sur les positifs. Utiliser sa sortie comme feature d'un second GBDT, ou la moyenner avec le GBDT.
- **Mécanisme.** Il modélise les interactions entre candidats (redondance, cohérence de genre de la liste), ce qu'un GBDT point par point ne voit pas. C'est la version apprise de notre second passage à features de contexte de liste.
- **Gain rapporté (honnêtement : faible et incertain).**
  - PRM bat LambdaMART sur Yahoo LETOR et sur des données e-commerce (https://arxiv.org/abs/1904.06813).
  - allRank (self-attention) fait 52,37 de NDCG@5 sur WEB30K contre 51,21 pour le meilleur LightGBM, soit +2,3 % (https://arxiv.org/abs/2005.10084).
  - Une étude Google ICLR 2021 obtient seulement la *parité* avec un GBDT bien réglé (https://research.google/pubs/are-neural-rankers-still-outperformed-by-gradient-boosted-decision-trees/).
  - Une étude industrielle de 2025 trouve des DNN à +2 à +4 % de NDCG sur les clics, mais à -0,3 à -1,8 % sur les commandes. Le transformeur listwise y fait moins bien que prévu, et le gain vient surtout d'une normalisation soignée des features (transformation puissance des features asymétriques) (https://arxiv.org/html/2507.20753v1).
  - En résumé, le gain vient de l'empilement et de la diversité de l'ensemble, pas d'un remplacement du GBDT.
- **Coût.** 4 à 6 h. C'est risqué à quelques heures de la fin.
- **Déjà couvert ?** L'esprit l'est, par le second passage avec features de contexte de liste. À n'entreprendre que si les idées 1 à 7 sont faites.

## 10. Features de contexte de liste par rang (second passage)

- **Idée.** Ajouter le rang de chaque score de générateur dans la requête, l'écart au top 1, le score divisé par le max de la requête, et la part de candidats du même artiste dans le top 50 du premier passage.
- **Mécanisme et gain.** C'est la même chose que l'idée 9 en version GBDT. C'est le schéma courant des compétitions (rang et normalisation par session).
- **Déjà couvert ?** Oui, c'est en cours. Rien à ajouter, sauf la feature « même artiste déjà présent dans le top k du premier passage », qui capte la redondance.

## 11. Scores de modèles séquentiels (GRU ou transformeur) comme features du GBDT

- **Déjà couvert ?** Oui (transformeur causal et transitions séquentielles). Les podiums de compétitions de sessions font exactement cela, avec des scores GRU et transformeur fournis au ranker XGBoost (https://github.com/bschifferer/Kaggle-Otto-Comp).

## 12. Graphes (LightGCN, GNN) et encodeurs contrastifs de playlists

- **Constat.** En 35 minutes, je n'ai trouvé aucune comparaison publiée directe contre un kNN bien réglé sur ce jeu d'un million de playlists, ni au recall@50. Les seules comparaisons solides (idée 4) montrent que les kNN bien réglés restent compétitifs, voire meilleurs pour les graines courtes.
- **Conclusion.** Ne pas investir là-dedans dans le temps imparti.

---

## Ce que la littérature dit du plafond

- **Second étage GBDT au-dessus d'un bon blend.** Le 1er de RecSys Challenge 2018 gagne +6 % relatif en R-precision (0,1866 → 0,1985) et +3 % en NDCG (0,3728 → 0,3846) grâce au second étage XGBoost avec features pairwise. Le blend lui-même gagnait environ +5 % sur le meilleur modèle seul (un kNN). Source : https://www.cs.toronto.edu/~mvolkovs/recsys2018_challenge.pdf.
- **Écart entre les meilleures équipes.** Sur plus de 100 équipes, les 5 premières se tiennent en 4 % de R-precision (0,2153 à 0,2241) et 3 % de NDCG (0,3823 à 0,3946). Le 1er ne bat le 2e que de 0,4 %. Les meilleurs systèmes sont des kNN, des facteurs latents et un GBDT : il n'y a pas de rupture. Sources : même article (Table 3) et https://arxiv.org/pdf/1810.01520.
- **Modèles neuronaux séquentiels contre kNN bien réglé.** Sur le même jeu, le meilleur transformeur gagne +9,5 % de recall@500 et +5,6 % de NDCG sur SKNN, mais SKNN reste meilleur avec 1 ou 2 morceaux visibles. Ce sont des générateurs seuls, sans re-ranker : dans un pipeline kNN + GBDT, l'apport marginal d'un tel modèle en feature est plus petit. Source : https://arxiv.org/abs/2304.09061.
- **Re-rankers neuronaux contre GBDT.** On observe de la parité à +2–4 % au mieux, et pas sur toutes les métriques (voir l'idée 9).
- **Titres.** C'est le point faible connu de toutes les solutions de 2018. En titre seul, les meilleures performances restent environ deux fois plus faibles qu'avec des morceaux.
- **Conclusion honnête.**
  - Sur ce type de tâche, rien dans la littérature n'annonce un gain de ranking « de grande ampleur » au-dessus d'un kNN + GBDT déjà riche (environ 100 features, EASE, transformeur, séquences).
  - Les gains publiés du meilleur système sur un pipeline voisinage + GBDT solide se situent autour de **+3 à +8 % relatifs**.
  - Le plus gros gain documenté vient des features pairwise de contenu (artiste, album, similarités latentes, homogénéité), puis de la diversité des sources de scores.
  - Nous sommes à environ 48 % du plafond de recall (0,167 sur 0,345). Viser 0,205 à 0,215 de score en quelques heures est réaliste. Au-delà, c'est spéculatif.
