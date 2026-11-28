# Brief des sessions Devin locales (sur le portable, avec les vraies données)

Ce texte **prévaut** sur `prompts/devin_brief.md`, écrit pour des VM cloud sans données ; lis quand même ce dernier pour le contexte du challenge, l'état des scores et les contraintes de taille. Tu tournes sur le portable de l'équipe, qui a les vraies données. L'orchestrateur (une session Claude Code) lance les calculs complets, fusionne et soumet. Réponds en français, code et identifiants en anglais.

## État au 28/11, 15 h
- Référence (voisinage `knn_ref`) : 0,1678 sur `dev`. **Re-ranker v1** (`dc/feats.py`, `dc/rerank.py`, LightGBM `lambdarank` sur le top 500 du voisinage, 30 features) : **0,1836 sur `dev`**, 0,1879 sur `holdout` ; c'est la soumission en cours. Gain LightGBM : `knn_rank` 38 %, `knn_share` 18 %, `knn_rel_max` 5,5 %, `n_same_album` 3,8 %, `cos_centroid` 3,4 %.
- La suite du gain viendra (1) de **nouveaux candidats** que le voisinage ne voit pas (plafond réel @500 du voisinage : 0,348 ; l'union avec le titre exact n'ajoute que 0,018) et (2) de **features de paire** pour le re-ranker.

## Installation (une fois, dans WSL Ubuntu)
Le dépôt est `/home/wass/track2/Deezer_Hack` (vu de Windows : `\\wsl.localhost\Ubuntu\home\wass\track2\Deezer_Hack`). L'orchestrateur y travaille : **ne modifie rien dans ce dossier**. Crée ton propre arbre de travail :
```
export PATH="$HOME/.local/bin:$PATH"
cd /home/wass/track2/Deezer_Hack
git worktree add /home/wass/track2/wt-<chantier> -b devin/<chantier> data-challenge
ln -s /home/wass/track2/Deezer_Hack/data /home/wass/track2/wt-<chantier>/data
cd /home/wass/track2/wt-<chantier>/data_challenge && uv sync
```
Puis toutes tes commandes depuis `/home/wass/track2/wt-<chantier>/data_challenge`, préfixées de `PYTHONPATH=. uv run python -m ...`. Depuis Windows, passe par `wsl -- bash <script>.sh` ; n'écris jamais `$VAR` dans un `wsl -- bash -c '...'` (la variable arrive vide sur cette machine) : écris un fichier script.

## Règle mémoire — impérative, sinon tout le monde plante
Le portable n'a que **7,6 Go de RAM**, partagés avec l'orchestrateur et les autres sessions.
- Tu ne lances **que des essais sur échantillon** : `DC_SAMPLE=20` (les 500 premières requêtes de `dev` ; sorties dans `data/cands_s20/`, `data/runs_s20/`), avec `DC_PROCS=2` au plus. `DC_SAMPLE=5` (2 000 requêtes) seulement si 500 ne suffisent pas à trancher. **Jamais de calcul complet** (`DC_SAMPLE` absent) : c'est l'orchestrateur qui le lance.
- Avant chaque essai : `free -m`. Si `available` est sous 2 500 Mo, ou si le fichier `data/.heavy.lock` existe, attends une minute et réessaie.
- Reste sous 1,5 Go résidents : pas de `base.M()` / `base.MT()` ; utilise `base.seq`, `base.indptr`, `base.inv()` (memmap) et numba.
- N'écris jamais dans `data/cands/`, `data/runs/`, `data/feats/`, `data/models/`, `data/val/`, `data/base/` (les fichiers en taille réelle) ; ne lance jamais `dc.split`, `dc.build_inv`, `dc.build_meta`, `dc.synth`.

## Validation et anti-fuite
- Mesure uniquement sur `dev` (en échantillon) : `PYTHONPATH=. uv run python -m dc.harness score <run> --vs ref_v0 --sets dev` et `... dc.harness ceiling knn_ref <ton générateur> --sets dev`. Les fichiers de référence en taille réelle (`knn_ref`, `title_exact`, `ref_v0`, `lgb_lr_v1`) existent ; le mode échantillon les relit automatiquement.
- **Ne touche jamais à `holdout` ni à `lock`.** Un générateur ou une feature ne lit jamais `data/val/*_hidden.parquet`. Les bases excluent déjà les playlists de validation.
- 500 requêtes, c'est bruité : ne sur-règle pas, préfère des choix robustes, et expose les paramètres en variables d'environnement avec une petite grille que l'orchestrateur balaiera en taille réelle.

## Git
- Commits sur ta branche `devin/<chantier>`, dans ton arbre de travail. **Pas de `git push`**, pas de commit sur `data-challenge` ni `main`. Ne modifie pas `common.py`, `harness.py`, `split.py`, `gen_knn.py`, `gen_title.py`, `make_run.py`, `feats.py`, `rerank.py` ; si un changement y est indispensable, minimal et rétrocompatible, signale-le.
- Aucune donnée, aucun CSV, aucun secret dans git ; ne lis pas `.env`. Pas de données externes. Code écrit pendant le hackathon : ne copie pas le code des dépôts de 2018.

## AWS et GPU
- Tu as accès à AWS par la CLI configurée dans WSL (`~/.local/bin/aws`, profil `default`, région `eu-west-3`, utilisateur IAM `murmell-gpu-compute`), avec l'accord de l'équipe. Ce que ces droits permettent réellement (vérifié le 28/11 à 14 h 50, à blanc) : lire l'état des instances et les quotas. Ils **ne permettent ni** `ec2:RunInstances` **ni** `ec2:StartInstances` (toutes régions et types GPU testés), ni SageMaker, ni Batch, ni SSM.
- GPU repérés : deux instances arrêtées en `us-east-1`, `i-0d942e1ff0a51b5d8` (g6e.4xlarge, 1 × L40S 48 Go, étiquette `Project=meta-hackathon`, clé `track2-api64`) et `i-0cb0e42119f428010` (g6e.2xlarge, `avp-bench-devstral-gpu`, à ne pas toucher). Quota GPU à la demande en `us-east-1` : 8 vCPU.
- **Le compte est partagé avec de la production** : ne modifie, n'arrête et ne supprime aucune ressource que tu n'as pas créée ; ne crée rien de payant sans que l'orchestrateur ou l'équipe l'ait confirmé dans la conversation ; n'affiche jamais une clé ; n'écris aucun secret dans un fichier du dépôt.
- Si un GPU devient accessible (instance démarrée par l'équipe, ou droits élargis), il sert d'abord aux rankers (XGBoost / CatBoost `device=cuda`) et aux balayages de paramètres ; copier des données Deezer vers cette machine demande l'accord explicite de l'équipe. Écris ton code pour qu'il tourne aussi bien sur CPU : le plan n'attend jamais les GPU.

## Livrable
Dès qu'une première version marche (objectif : **moins de 60 minutes**), un message court :
1. la branche et le dernier commit ;
2. les commandes exactes à lancer en taille réelle, et le temps et la mémoire attendus (mesurés sur l'échantillon et extrapolés à ~72 000 requêtes, 6 processus) ;
3. le tableau du harnais sur l'échantillon (score seul ; plafond réel de l'union @300/@500/@1000 contre `knn_ref` seul, par scénario), avec les paramètres retenus ;
4. ce qui est inachevé ou douteux, franchement.
Puis continue à améliorer par commits successifs sur la même branche.

---

## Chantier 1 — `trans` : transitions séquentielles + features de transition
Fichier `dc/gen_trans.py` (un brouillon inachevé y est : reprends-le ou réécris-le) → `data/cands/trans/`, via `run_generator("trans", ...)`.
- Pour chaque morceau visible, parcourir avec l'index inversé les playlists de la base qui le contiennent et accumuler un score sur les morceaux situés **après** lui (positions +1 à +w), avec décroissance par distance, poids de **récence** côté visible (les derniers pèsent plus), IDF du morceau visible, normalisation éventuelle par la longueur de la voisine. Variante « session » (VSKNN) : poids d'une voisine selon le nombre de visibles qu'elle contient. Pour `title+25rand` (visibles tirés au hasard) : pas de récence, fenêtre symétrique. Plafond déterministe du nombre de playlists parcourues pour les morceaux très fréquents.
- Puis, dans `dc/pairfeats.py`, une fonction `transition_features(base, queries, ptr, tid)` qui renvoie, pour chaque (requête, candidat) donné : nombre de transitions dernier visible → candidat (distance 1, et ≤ 3), même chose depuis les 3 derniers visibles, score `trans` du candidat. Le re-ranker v2 s'en servira.

## Chantier 2 — `title_ng` : titres
Fichiers `dc/gen_title_ng.py` (brouillon inachevé) → `data/cands/title_ng/`, puis `dc/gen_title_svd.py` → `data/cands/title_svd/`.
- « Titre seul » est notre pire scénario (0,099 sur `dev`, plafond @500 0,214) : le re-ranker n'y gagne rien.
- (1) Normalisation des titres (accents, ponctuation, émojis, années, pluriels simples) et voisinage de titres par TF-IDF de n-grammes de caractères (`char_wb` 3 à 5) vers les titres **distincts** de la base ; score d'un morceau = Σ sim^p × comptage pondéré ; le titre exact garde un poids dominant. (2) Débiaisage de popularité (count / freq^β), favoris (`base.favs`), normalisation par la longueur. (3) SVD tronquée titres distincts × morceaux (fréquence ≥ 5, 64 à 128 dimensions, float32).
- Mesure sur `title_only` et `title+1` d'abord ; `DC_SAMPLE=5` est permis ici (50 requêtes « titre seul » par échantillon de 20, c'est trop peu).

## Chantier 3 — `cf` et `prefix`
- `dc/gen_cf.py` → `data/cands/cf/` : FAISS sur les embeddings collaboratifs (`data/meta/cf.npy` int8 [8 306 919, 128] en `mmap_mode="r"`, `cf_norm.npy`, 0 = pas de vecteur). Index cosinus quantifié (SQ8, IVF ou HNSW, ≤ 0,6 Go) des morceaux de la base, construit une fois par base et mis en cache dans `data/base_cache_devin/<mode>/` (pas dans `data/base/`) ; requêtes : centroïde des visibles et derniers visibles ; fusion somme ou max. **La construction de l'index en taille réelle dépasse l'échantillon** : écris-la, teste-la sur un sous-ensemble des morceaux (par exemple les 300 000 plus fréquents), et donne la commande complète à l'orchestrateur.
- `dc/gen_prefix.py` → `data/cands/prefix/` : playlists de la base qui contiennent beaucoup des visibles, dans le même ordre ou non ; les morceaux qui **suivent** le dernier morceau apparié sont des candidats forts. Plus une fonction `alignment_features(base, queries, ptr, tid)` dans `dc/pairfeats_prefix.py` (le candidat suit-il immédiatement un préfixe commun, à quelle distance, combien de playlists très recouvrantes le contiennent).
