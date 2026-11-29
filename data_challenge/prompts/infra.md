# Infrastructure et conventions (orchestrateur → sous-agents), état au 29/11 à 0 h 15

À lire avec `prompts/directive_0h.md` (mission), `prompts/master.md` (faits établis, anti-fuite) et la tête de `submissions/LOG.md` (état, expériences du soir). Ce fichier dit **comment travailler ici** ; il ne se devine pas.

## Où sont les choses

- Dépôt : WSL `/home/wass/track2/Deezer_Hack` (Windows : `\\wsl.localhost\Ubuntu\home\wass\track2\Deezer_Hack`), branche `data-challenge`. Code du pipeline : `data_challenge/dc/*.py`, scripts de jobs : `data_challenge/scripts/`. Outils machines : `/home/wass/track2/tools/`.
- Le portable n'a que 7,6 Go de RAM et pas de GPU : **aucun calcul lourd en local**. Tout tourne sur les deux machines AWS.
- Commandes : depuis l'outil PowerShell, `wsl -d Ubuntu -- bash /chemin/script.sh`. **Ne jamais mettre de `$VAR` dans un `wsl -- bash -c "..."`** : la variable arrive vide. Écris un fichier script (par exemple sous `/home/wass/track2/tools/<préfixe>/`) et lance-le.

## Les deux machines (g7e.12xlarge : 48 vCPU, 499 Go de RAM, 2 GPU de 96 Go, 3,5 To de NVMe sur `/data`)

| | Machine 1 (us-east-1) | Machine 2 (us-west-2) |
|---|---|---|
| Sélecteur | `BOX=1` (défaut) | `BOX=2` |
| Arbre | `/data/Deezer_Hack/data` complet (v8, v9p, blocs px/tk/st, p1, modèles) | `/data/Deezer_Hack/data` (v8, nn, extra px/px2, modèles) + `/data/t2` (arbre à 1 000 candidats, à l'orchestrateur) |

Seul canal : une commande SSM interactive. Les outils l'enveloppent :

- `bash tools/gjob.sh start <nom> <script.sh local>` : copie le script sur la machine et le lance détaché, dans `/data/Deezer_Hack/data_challenge`, avec le Python du venv (`/data/venv`, Python 3.12 : numpy, scipy, pyarrow, polars, numba, scikit-learn, lightgbm, xgboost, faiss-cpu, torch + CUDA) en tête du PATH, `PYTHONPATH` réglé, `DC_PROCS=40`, `LGB_THREADS=44` par défaut. Journal : `/data/logs/<nom>.log`. **Le script voyage en base64 dans la commande : moins de 3 ko.** Mets la logique dans un module Python de `dc/`, pas dans le script.
- `bash tools/gjob.sh log <nom> [lignes] [regex]` : fin du journal et état (RUNNING ou non). `bash tools/gjob.sh ps` : jobs, GPU, RAM, charge.
- `bash tools/gwait.sh <nom> '<regex de fin>' [secondes ≤ 540] ['<regex des lignes à afficher>']` : attend qu'une ligne apparaisse dans le journal.
- `bash tools/gsync_code.sh` : envoie `dc/`, `scripts/`, `evaluate.py` vers la machine (via le volume Modal et le relais ; répond `code in sync`). À relancer après chaque modification de code. Préfixe `BOX=2` pour la machine 2 (toutes les commandes).
- `bash tools/gx.sh <script.sh local> [timeout s]` : exécute un petit script et rend sa sortie (pour un `ls`, un `nvidia-smi`, tuer **ses propres** processus).
- Un job détaché doit se terminer par une ligne repère (`echo "XXX DONE"`). Ne lance jamais deux jobs du même nom.
- Sorties tronquées : les journaux passent par `grep` ; ajoute `--line-buffered` si tu filtres la sortie d'un entraînement.

**Si un `rsync` vers `relay:` répond « Connection refused »** : Modal a redémarré le conteneur du relais sur une autre adresse. Lance `bash /home/wass/track2/tools/relay_refresh.sh` depuis le portable (il remet la bonne adresse sur les deux machines), puis recommence.

Transferts (aucune copie directe depuis le portable) : le volume Modal sert de pivot, à travers un relais rsync. Depuis une machine : `rsync -a <src> relay:/vol/out/aws/<dossier>/` (vers le pivot) et `rsync -a relay:/vol/out/aws/<dossier>/<x> <dst>` (depuis le pivot ; l'autre machine le voit aussitôt). Du pivot vers le portable : `scripts/pull_aws_runs.sh <run> ...` pour des runs. **Aucun job Modal** (budget plafonné à 30 €).

Modal, depuis 3 h 35 : l'ancien compte (volume `deezcovery-dc`, relais) n'a plus que 3,18 $ et reste réservé au relais ; n'y lance rien et garde les sorties du pivot petites (scores par ligne, runs : pas de matrices de features). Un second compte (profil `princesslyy`, 30 $ plafonnés) sert à l'explorateur ; il ne voit pas le volume. Toute copie de données vers ce compte part d'une machine AWS et passe par l'orchestrateur. Aucun jeton dans un fichier du dépôt, un journal ou un message.

Arbre à 1 000 candidats (génération 4, machine 2) : `/data/t2/Deezer_Hack` a ses propres `feats/`, `nn/`, `extra/`, `p1d/` (lignes différentes de l'arbre 1 : 1 000 candidats par requête) et partage par liens `base`, `val`, `meta`, `runs`, `preds`, `models`. On y travaille avec `cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD` ; son `dc/` est une copie de celui de l'arbre 1, à recopier après chaque synchronisation du code.

## Données (dans `/data/Deezer_Hack/data` sur les machines ; `dc/common.py` donne les chemins et les chargeurs)

- `base/val` : 865 000 playlists d'entraînement **sans** aucune playlist de validation (`Base("val")` : `seq`, `indptr`, `freq`, `titles`, `inv()`), `base/full` : tout le train (pour le test). 8 306 919 morceaux (`tid` entier, 0 = le plus fréquent).
- `val/<set>.parquet` : requêtes (`Queries(set)` : `qid`, `scen`, `titles`, `seeds(i)`), `val/<set>_hidden.parquet` : vérité (`load_hidden(q)`).
- Ensembles : `rr_train` (100 000 requêtes, 48,6 M de lignes candidates), `dev`, `dev_uniform`, `holdout` (10 000 requêtes, 4,87 M de lignes chacun), `test` (7 128 requêtes, 3,46 M de lignes). Scénarios (`scen`) : 0 titre seul, 1 titre + 1, 2 cinq sans titre, 3 dix sans titre, 4 titre + 10 (50 %), 5 titre + 25 au hasard, 6 contrôle.
- **Lignes candidates** : `feats/v8/<set>.keys.npz` (`ptr` par requête, `tid`, `qid`, `label` = 1 si masqué) et `feats/v8/<set>.X.npy` (float32, 84 colonnes, noms dans `dc.feats8.FEATURES`). Les 500 candidats par requête viennent du voisinage `knn_ref`. Tout score ou bloc de features s'aligne sur ces lignes.
- `meta/{artist,album,poprank}.npy` (par tid), `meta/cf.npy` (int8 [n, 128], embedding collaboratif normalisé, lignes nulles = absent, 59 % des morceaux) et `meta/cf_norm.npy`, `meta/work.npy` (œuvre = artiste + titre normalisé).
- Scores déjà calculés par ligne v8 : `nn/<nom>/<set>.npy` (`nnp1` : transformer « début → suite », 0,135 seul ; `ease_l3000`, `ease_l300`), blocs `extra/<bloc>/<set>.npy` (`px` : paires et titre conditionnel ; `tk` : mots du titre ; `st`, `prf` : second passage, en cours sur la machine 1).
- Première passe (machine 1, après 0 h 20) : `p1/lr/<set>.npy` = score `lambdarank` v9p par ligne v8, **hors échantillon en 5 plis sur rr_train** (pli = indice de requête modulo 5), modèle complet ailleurs. `preds/<modèle>/<set>.npy` : scores bruts des modèles (`m_lgb_v9p` = meilleur modèle simple, `dev` 0,1972 dans cet arbre).
- Jeu de features courant : **v9p** = v8 + `nnp1` + EASE + bloc `px` (102 colonnes), `feats/v9p/` sur la machine 1.

## Mesurer (les règles ne bougent pas)

- Sélection sur `dev` seulement. **N'ouvre jamais `holdout`** (chaque ouverture est comptée et journalisée, c'est l'orchestrateur qui le fait) et ne lis jamais `lock`.
- Anti-fuite : tout modèle s'entraîne sur `Base("val")` et sur `rr_train` uniquement ; un score utilisé comme feature sur `rr_train` doit être hors échantillon si le modèle a vu les étiquettes de `rr_train`.
- Score seul d'un signal sur `dev` : voir `quick_eval` dans `dc/nn_prefix.py` (ordre du signal sur les lignes v8, `per_query`).
- **Apport au re-ranker** (la mesure qui compte). Écris ton score pour les cinq ensembles dans `nn/<nom>/<set>.npy`, puis sur une machine :
  ```
  export NN_NAMES="nnp1 ease_l3000 ease_l300 <nom>" V9_RAW=px V9_DST=v9x_<nom> LGB_THREADS=22
  python -m dc.feats9 rr_train dev dev_uniform holdout test
  python -m dc.rerank m_<nom> --ver v9x_<nom> --objective lambdarank --n-train 97000 --n-valid 3000 --rounds 3000 --predict dev dev_uniform
  python -m dc.compose_run c_<nom> m_<nom> ref_v0 title_only --sets dev dev_uniform
  python -m dc.harness score c_<nom> --vs m9p
  ```
  `m9p` est le même réglage sans ton score. Le nom de version doit commencer par `v9` et les variables d'environnement doivent être les mêmes pour `feats9` et `rerank`. Compte 8 à 15 min. Pour un banc plus rapide, `--n-train 30000` des deux côtés (entraîne alors ta propre référence). Gain réel = l'intervalle à 90 % du bootstrap apparié exclut 0.
- Un run (top 50 par requête) se note avec `python -m dc.harness score <run> --vs <référence>`.

## Autres sessions (depuis 1 h 50)

- **Explorateur** (`~/track2/Deezer_Hack-explore`) : cherche des signaux, livre des scores par ligne v8 sous `/explore/nn/` du volume ; son voisinage par contraste (`x_cknn_vote`, `x_cknn_item`) est dans le meilleur CSV.
- **Éclaireur** (`~/track2/Deezer_Hack-scout`) : idées très éloignées (LLM open source, données externes jointes par les noms, solutions d'autres compétitions). **L'instance G à la demande de us-west-2 lui est réservée : ne la lance pas.** Ses recettes arrivent à l'orchestrateur, qui les évalue comme celles de l'explorateur.
- **Sous-agents de l'orchestrateur** : S1 (scoreur neuronal, machine 2, notes `notes_s1.md`), S2 (réseaux par liste, machine 1 puis machine 2 pour la génération 4, `notes_s2.md`), S5 (scénario « titre seul », machine 1, `notes_s5.md`, depuis 3 h 45).
- **Lien montant du lieu** : environ 250 ko/s la nuit. Un envoi de données depuis le portable ralentit ou coupe les sessions SSM de tout le monde ; n'en lance pas sans prévenir l'orchestrateur. Un envoi audio réduit tourne jusqu'à 3 h 30 environ, limité à 170 puis 80 ko/s.

## Conventions entre agents

- **Tes fichiers seulement** : crée de nouveaux modules et scripts avec ton préfixe. Ne modifie pas `dc/common.py`, `rerank.py`, `feats9.py`, `harness.py`, `nn_prefix.py`, `stack_feats.py` ni les scripts existants ; s'il te faut un changement partagé, écris-le dans ta note et l'orchestrateur le fera.
- Noms de jobs, de modèles, de dossiers `nn/` et `feats/` avec ton préfixe. Ne tue et ne modifie aucun job que tu n'as pas lancé. Vérifie `nvidia-smi` et la charge avant de lancer ; reste sur les GPU qui te sont attribués.
- Pas de `git commit` ni de `git push` (l'orchestrateur committe). Aucune donnée, aucun CSV, aucun secret dans git. Ne lance aucune machine et n'en arrête aucune.
- Écris le code toi-même (règle du hackathon) ; les articles donnent des idées, pas du code.
- Tiens une note courte et datée `prompts/notes_<piste>.md` : ce qui tourne, chaque mesure avec ses chiffres, la suite prévue. Mets-la à jour à chaque mesure : c'est ce que l'orchestrateur lit entre deux comptes rendus.
- Compte rendu final : mesures (chiffres et intervalles), fichiers produits et où, commande qui reproduit, recommandation. Dis franchement ce qui n'a pas marché.
