# CLAUDE.md — Piste 2 : Data Challenge (continuation de playlists)

> Contexte propre à la piste 2. Les règles, le planning et l'organisation communs sont dans [../CLAUDE.md](../CLAUDE.md).
> **Ne jamais gaspiller le quota horaire** : chaque CSV passe par `validate_submission.py` puis est noté dans `submissions/LOG.md`.

---

## 1. Accès

- Dataset (portail Unaite, même dataset) : `https://unaite.deezer.events/dataset`.
- Plateforme Data Challenge : **9,9 Gio au total**, 34 fichiers Parquet : playlists d'entraînement (8 fichiers, 2,3 Gio), test-input (2 fichiers, 1,4 Mio), métadonnées des morceaux (6 fichiers, 1,9 Gio), embeddings audio (18 fichiers, 5,8 Gio).
- Embeddings audio : optionnels, **5,8 Gio** (le portail affichait 9,53 Go + 43,38 Go : chiffres à ne pas utiliser).

### 1.0 ✅ Dataset téléchargé (samedi 28, vers 12 h 15) : `data_challenge/dataset/`

34 fichiers Parquet, 10 Gio, sommes de contrôle vérifiées par le script. **Ignoré par git.** Ne pas re-télécharger : une copie par équipe (la partager sur le réseau local ou par disque si besoin).

```
dataset/
├── playlists/train/        playlists_train-part-0001..0007.parquet + playlists_train-controls-v1.parquet
├── playlists/test-input/   playlists_test_input-000000000000.parquet + playlists_test_input-controls-v1.parquet
├── tracks/                 tracks_metadata-part-0001..0006.parquet
└── embeddings-audio/       tracks_audio_embeddings-part-0001..0018.parquet
```

Les fichiers `*-controls-v1.parquet` : rôle inconnu (contrôles d'intégrité ? playlists témoins ?) → à vérifier sur la page Info avant de les utiliser. ⚠️ Disque presque plein (environ 8 Go libres) : surveiller la taille des matrices et des candidats.
- Script Python de téléchargement fourni (reprise après interruption, vérification des fichiers). Liens valables 6 h. Une copie par équipe suffit.


### 1.1 Plateforme du Data Challenge

1. **Connexion** : `/datachallenge auth` (en DM avec le bot ou dans un salon autorisé). Identifiant et mot de passe reçus en privé → `https://hackdeezer.unaite.fr/login`.
2. **Équipe** : Mon équipe → Membres (ou `/datachallenge team create`, `/datachallenge team invite`, `/datachallenge team join`). 4 personnes maximum. Une fois l'équipe complète, **demander à un admin de la valider**.
3. **Infos** : `https://hackdeezer.unaite.fr/info` (explications, format du CSV, métriques NDCG@50 et Recall@50, **script d'évaluation** et **notebook de départ**).
4. **Données** : une fois l'équipe validée, Mon équipe → Jeux de données, ou `/datachallenge download` → liens personnels par DM, **valables 3 h**.
5. **Soumission** : CSV dans Mon équipe → Mes soumissions. **Quota : 1 soumission valide par heure et par équipe.** Un CSV refusé peut être corrigé et renvoyé tout de suite (il ne consomme pas le quota). Scores sur la page, ou `/datachallenge submissions`.
6. **Classement** : `https://hackdeezer.unaite.fr/leaderboard` ou `/datachallenge leaderboard`.

---

## 2. Énoncé (ce qu'on sait)

- **Tâche** : pour chaque playlist de test, recommander **50 morceaux**, **en excluant les morceaux déjà fournis** dans la playlist.
- **Métriques** : **NDCG@50** et **Recall@50**. Vérifier sur la page Info laquelle sert au classement et comment les ex-aequo sont départagés.
- **Données** : playlists d'entraînement, `test-input` (playlists partielles à compléter), métadonnées des tracks ; embeddings audio en option (9,9 Gio au total, dont 5,8 Gio d'audio).
- Fournis : **script d'évaluation** et **notebook de départ** (page Info). Le format exact du CSV est sur la page Info.
- **Quota : 1 soumission valide par heure.** De samedi environ 12 h à dimanche 12 h, ça fait **au maximum une vingtaine de soumissions**. Chacune compte.

> ⚠️ Claude Code : **ne devine pas le schéma.** Commence par inspecter les fichiers (`pyarrow`/`polars` : colonnes, types, tailles, nombre de playlists, distribution des longueurs, nombre de tracks uniques, présence de titres de playlist, d'artistes, d'albums, de dates). Puis lis le notebook de départ et le script d'évaluation, et **réutilise exactement leur format de sortie et leur calcul de métrique**.

## 3. Méthode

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

## 4. Plan de soumissions (1 par heure)

| Créneau | Soumission |
|---|---|
| Samedi environ 12-13 h | Popularité, pour valider le format et verrouiller un score |
| Samedi après-midi | Item-kNN par co-occurrence, puis artistes et albums mélangés |
| Samedi soir | EASE, puis fusion EASE + kNN |
| Nuit | Ajout de l'ALS et du cold start audio ; re-ranker LightGBM v1 |
| Dimanche matin | Re-ranker v2 (plus de features, hyperparamètres) ; **dernière soumission sûre avant environ 11 h** |

Lancer les entraînements longs (EASE sur beaucoup d'items, embeddings audio) **la nuit**. Garder un `submissions/LOG.md` : date, modèle, score local, score public.

## 5. Contraintes d'ingénierie

- 9,5 Go de données principales : utiliser **polars** ou **pyarrow** (lecture paresseuse), des matrices creuses `scipy.sparse.csr_matrix` en int32 / float32, et réindexer les identifiants de tracks en entiers contigus.
- Embeddings audio (5,8 Gio, déjà téléchargés) : utiles pour le cold start et les features. Les charger en `np.memmap` ou en float16 ; FAISS (`IndexFlatIP` ou IVF) pour les plus proches voisins.
- Liens de téléchargement valables 3 h (plateforme Data Challenge) ou 6 h (portail) : télécharger tôt, une seule copie pour l'équipe, vérifier les sommes de contrôle.
- Tout le code dans `data_challenge/`, avec des scripts reproductibles : `prepare.py`, `split.py`, `candidates_*.py`, `rerank.py`, `make_submission.py`, `validate_submission.py`.

---

## 6. Inconnues à lever (à cocher et compléter)

- [ ] Format du CSV, métrique de classement (NDCG@50 ou Recall@50), départage des ex-aequo.
- [ ] Protocole de masquage du test-input (début de playlist ou tirage aléatoire ?), nombre de playlists de test.
- [x] Équipe Data Challenge validée par un admin (données téléchargées).
- [x] Dataset téléchargé (jeu principal + embeddings audio).
- [ ] Rôle des fichiers `*-controls-v1.parquet` ?
- [ ] Embeddings audio : les identifiants correspondent-ils au jeu principal ?
