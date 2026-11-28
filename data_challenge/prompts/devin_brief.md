# Brief commun des sessions Devin — Data Challenge Deezer × Unaite (piste 2)

Tu es une session Devin lancée par l'orchestrateur de l'équipe Deezcovery (une session Claude Code sur le portable de l'équipe). Tu écris et testes du code ; **l'orchestrateur lance les calculs sur les vraies données et revérifie tout à partir des fichiers.** Ce document vaut pour toutes les sessions ; ton prompt dit quel chantier est le tien. Réponds en français, code et identifiants en anglais.

## Le challenge, en bref
- Pour chaque playlist de test, proposer 50 morceaux classés, sans ceux déjà fournis. Score = moyenne harmonique du NDCG@50 moyen et du Recall@50 moyen (pertinence binaire). Au niveau actuel, **un point de rappel vaut deux points de NDCG** : choisir les bons 50 compte plus que leur ordre.
- Six scénarios : titre seul (10 %), titre + 1er morceau (10 %), 5 premiers sans titre (10 %), 10 premiers sans titre (10 %), titre + 10 premiers (50 %), titre + 25 morceaux tirés au hasard (10 %). Sauf « 25 au hasard », les morceaux visibles sont le **début** de la playlist : on prédit la **suite**.
- Données réelles : 1 000 000 de playlists d'entraînement, 66,9 M d'occurrences, 8,3 M de morceaux distincts (55 % n'apparaissent qu'une fois), métadonnées (artiste, album, `popularity_rank`, embedding collaboratif int8 de 128 dimensions, vide pour 41 % des morceaux).
- Fin du challenge : **dimanche 29/11 à 12 h (Paris)**. Une soumission par heure. Chaque heure compte : livre vite quelque chose qui marche, puis améliore.

## Où en est-on (28/11, 14 h 40)
- Référence soumise (voisinage par playlists, recette de Kelen et al. 2018) : **0,1678** sur `dev` (score local), 0,172 en public. Une équipe est à 0,180.
- Plafond réel du re-ranking (rappel@50 d'un classement parfait des N premiers candidats du voisinage) : 0,300 @300, **0,348 @500**, 0,409 @1 000, contre 0,142 aujourd'hui. Par scénario @500 : titre seul 0,214 ; titre + 1 0,304 ; 5 sans titre 0,357 ; 10 sans titre 0,361 ; titre + 10 0,355 ; 25 au hasard 0,472.
- Re-ranker LightGBM v1 sur le top 500 du voisinage : en entraînement sur le portable.

## Le dépôt
- `data_challenge/dc/` : tout le pipeline. Lis `dc/common.py` en entier avant d'écrire une ligne : chemins, `Base` (playlists ordonnées d'une base, index inversé `inv()`), `Queries`, **contrat de fichiers** des candidats (`data/cands/<générateur>/<ensemble>.parquet` : `qid`, `tid`, `score`, ≤ 1 000 lignes par requête, aucun morceau visible), `run_generator` (même code pour tous les ensembles, workers forkés), métriques et bootstrap apparié.
- Générateurs existants, à prendre comme modèles : `dc/gen_knn.py` (voisinage), `dc/gen_title.py` (titre exact). Harnais : `dc/harness.py` (`score <run> --vs <ref>`, `ceiling <gen>...`). `dc/make_run.py` transforme des candidats en top 50 ; `dc/feats.py` + `dc/rerank.py` : re-ranker v1.
- `dc/gen_trans.py`, `dc/gen_title_ng.py`, `dc/gen_cf.py`, `dc/gen_prefix.py` : **brouillons inachevés** d'agents interrompus, jamais mesurés, état inconnu. Reprends-les ou réécris-les.
- `prompts/master.md` : le plan complet (architecture, features, règles). Lis les sections « Architecture cible », « Validation et anti-fuite » et l'Annexe A.
- Ensembles : `rr_train` (30 000, entraînement du re-ranker), `dev` (10 000, toutes les mesures), `dev_uniform`, `holdout` et `lock` (**n'y touche jamais**), `test`. Les bases (`data/base/val` pour la validation, `data/base/full` pour le test) excluent déjà toutes les playlists de validation. Un générateur ne lit **jamais** `data/val/*_hidden.parquet`.

## Pas de données réelles sur ta VM
Les données Deezer sont réservées au hackathon et ne quittent pas le portable de l'équipe. **N'essaie jamais de les télécharger.** Tu travailles sur des données synthétiques aux mêmes formats :
```
cd data_challenge && uv sync
uv run python -m dc.synth          # SYN_PLAYLISTS=160000 SYN_TRACKS=200000 par défaut
uv run python -m dc.split && uv run python -m dc.build_inv && uv run python -m dc.build_meta
uv run python -m dc.gen_title && uv run python -m dc.gen_knn ref && uv run python -m dc.make_run ref_v0 knn_ref
uv run python -m dc.harness score ref_v0 && uv run python -m dc.harness ceiling knn_ref title_exact
```
(`run.sh` est propre au portable : sur ta VM, lance depuis `data_challenge/` avec `PYTHONPATH=.` si besoin.) **Les scores synthétiques ne disent rien de la qualité réelle** : ils servent à vérifier que le code est correct, sans fuite, et à mesurer temps et mémoire. Ne règle aucun paramètre sur eux. Expose les paramètres (variables d'environnement ou arguments) et propose une petite grille : l'orchestrateur la balaie sur les vraies données.

## Contraintes de la machine réelle (impératives)
- Portable WSL2 : 12 threads, **7,6 Go de RAM au total**, partagés avec d'autres calculs. Un générateur complet doit tenir en **≤ 3 Go résidents au total** (workers compris : ils sont forkés, donc ce qui est construit avant le fork est partagé en copie sur écriture), sur la base réelle : 935 000 playlists, 61,9 M d'occurrences, 8,3 M de morceaux, ~72 000 requêtes au total (rr_train 30 000, dev 10 000, dev_uniform 10 000, holdout 10 000, lock 5 000, test 7 128).
- Utilise `base.seq`, `base.indptr`, `base.inv()` (memmap), numba pour les boucles, pas de matrice morceau × morceau. Pour estimer temps et mémoire à l'échelle, génère un synthétique plus gros (`SYN_PLAYLISTS=1000000 SYN_TRACKS=3000000`) et mesure le pic de RSS (`/usr/bin/time -v`). Donne le temps par requête.
- Python 3.12 et versions figées dans `data_challenge/pyproject.toml` (lightgbm, catboost, xgboost, faiss-cpu, numba, scikit-learn, polars, duckdb…). N'ajoute pas de dépendance sans le dire.

## Git
- Pars de `origin/data-challenge`. Travaille sur ta branche `devin/<chantier>`, pousse-la, ouvre une **pull request vers `data-challenge`** (jamais vers `main`), **ne la fusionne pas** : l'orchestrateur relit, fusionne et lance.
- Ne modifie pas `common.py`, `harness.py`, `split.py`, `gen_knn.py`, `gen_title.py`, `make_run.py` sauf nécessité absolue ; dans ce cas, changement minimal, rétrocompatible, signalé en tête de la PR. Les autres sessions travaillent en parallèle sur les autres fichiers de `dc/`.
- Aucune donnée, aucun CSV, aucun secret dans git. Pas de données externes, pas d'API payante.
- Le code doit être écrit pendant ce hackathon : les dépôts des équipes de 2018 servent de référence d'idées, **ne copie pas leur code**.

## Livrable
La PR, et en sortie structurée : la branche, l'URL de la PR, **les commandes exactes à lancer sur les vraies données** (dans l'ordre), le temps et le pic mémoire mesurés à l'échelle synthétique la plus grosse que tu as testée, la grille de paramètres à balayer, et ce qui est inachevé ou douteux — dis-le franchement. Vise une première PR utilisable en **moins de 90 minutes**, puis améliore-la par commits successifs sur la même branche si ton prompt le demande.
