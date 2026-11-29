# Notes S1 — scoreur neuronal à l'échelle (machine 2)

## Ce qui tourne (00:45)

- `s1_score_hybt` (CPU) : banc re-ranker de `s1_hybt` (`scripts/s1_bench_hybt.sh` : remplacement de nnp1, puis ajout à nnp1, contre m9p).
- `s1_r1` (GPU 1) : `s1_hybt` régularisé (dropout 0,2 ; fenêtre décalée au hasard une fois sur deux ; L2 1e-3 sur les vecteurs de morceaux), 20 min ; son banc suit (`s1_bench_r1`).
- `s1_r2` (GPU 0) : régularisation plus forte (dropout 0,3 ; décalage 70 % ; L2 3e-3), 30 min.

## Runs

- `s1_hyb` : `dc/s1_prefix.py`, vecteur de morceau hybride (id si fréq ≥ 3 + artiste + album + projection de `meta/cf.npy`), pas de titre, 32 768 négatifs partagés tirés sur tout l'espace des morceaux, écrêtage global du gradient (tables creuses comprises), logits en float32. Arrêté à 16 000 pas (sur-apprentissage net).
- `s1_hybt` : même chose + titre comme jeton en position 0 (titre normalisé, vu ≥ 2 fois : 53 988 titres). **Le titre apprend** (perte 7,4 à 2 000 pas, normale). Arrêté à 12 000 pas.

## Diagnostic de départ

- nnp6 (machine 2) : ~48 pas/s, plateau 0,133 dès ~25 000 pas. 25 000 pas × 512 playlists ≈ 12,8 M échantillons ≈ 15 passes sur les 865 000 playlists : le plateau ressemble à du sur-apprentissage (perte qui baisse, dev plat), pas à un manque de calcul. D'où la priorité donnée à la régularisation et au partage de paramètres (artiste, album, cf) plutôt qu'à l'entraînement long ou multi-GPU.

## Mesures

| Heure | Run | Score seul `dev` (lignes candidates) | Lignes sans score | Banc re-ranker | Remarque |
|---|---|---|---|---|---|
| ref | `nnp1` | 0,135 | 0,14 | m9p (référence) | |
| 00:20 | `s1_hyb` (hybride, sans titre) | **0,1469** (pic à 6 000 pas, 3 min) puis 0,1418 à 16 000 | 0,088 (= requêtes sans morceau visible) | | sur-apprend vite |
| 00:24 | `s1_hybt` (hybride + titre) | **0,1504** (meilleur état, rescoré) ; titre seul 0,082 (popularité 0,060) ; toutes requêtes 0,144 | 0,000 | en cours | sur-apprend après 10 000 pas |
| 00:46 | banc `s1_hybt` à la place de nnp1 (v9x_s1_hybt, 97 000 requêtes, 330 itérations, valid 0,3632 contre 0,3633 pour m9p) | | | `dev` 0,1973 contre 0,1972 : **+0,0001 [−0,0003 ; +0,0005] n. s.** ; `dev_uniform` +0,0009 [+0,0004 ; +0,0015] | +0,015 seul ne se traduit pas en re-ranker |
| 01:08 | banc `s1_hybt` **ajouté** à nnp1 (v9x_s1_hybt_a, 359 itérations, valid 0,3650 contre 0,3633) | | | `dev` 0,1981 contre 0,1972 : **+0,0009 [+0,0005 ; +0,0013] gain réel** ; `dev_uniform` +0,0009 [+0,0004 ; +0,0015] ; titre + 1 +0,0022, titre + 10 +0,0013 | les deux scoreurs ensemble aident |
| 00:43 | `s1_r1` (hybride + titre, dropout 0,2, fenêtre décalée 50 %, L2 1e-3) | **0,1609** à 24 000 pas (15 min) et monte encore | 0,000 | en file (`s1_bench_r1`) | la régularisation paie : +0,011 sur `s1_hybt` |
| 01:05 | `s1_r1` fini (20 min, 32 000 pas) | **0,1629** (meilleur état) ; titre seul 0,082 ; toutes requêtes 0,155 | 0,000 | banc en cours | |
| 01:08 | `s1_r2` (dropout 0,3, décalage 70 %, L2 3e-3) | 0,1597 à 25 min | | | trop régularisé : moins bien que r1 |
| 01:08 | `s1_r3` (recette r1, d 384, 6 couches) | 0,1608 à 21 min (r1 : 0,160 au même nombre de pas) | | | la taille n'aide pas |

**Livré (01:08)** : `nn/s1_r1/<set>.npy` et `nn/s1_hybt/<set>.npy` (cinq ensembles, toutes lignes scorées) poussés sur le pivot `relay:/vol/out/aws/nn/`. Vecteurs d'items de `s1_r1` (float16 [8 306 919, 256], indexés par tid, `models/s1_items_s1_r1.npy`) en cours d'export puis poussés sous `relay:/vol/out/aws/models/`. Le score d'une ligne = produit scalaire du vecteur de requête (sortie du transformer) et de ce vecteur d'item.

Note outil : depuis 00:30 `tools/gx.sh` (bash -lc) bloque sur la machine 2 (charge 40-50) ; j'utilise des copies `tools/s1/gx2.sh`, `gjob2.sh`, `gwait2.sh` en `bash -c`, qui marchent.
