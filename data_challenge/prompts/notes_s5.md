# S5 — scénario « titre seul » (29/11, depuis 3 h 40)

Référence : `f20` sur `dev`, `title_only` = `tb_v0` : 0,1046 (NDCG 0,1249, rappel 0,0899, 1 003 requêtes).

## Faits relevés (sonde `dc/s5_probe.py`)
- Base `val` : 865 000 playlists, toutes titrées, 94 805 titres bruts distincts (88 170 normalisés). Titre exact connu pour 95,6 % des requêtes `title_only` de `dev` (96,0 % normalisé).
- Longueur des cibles : `title_only` médiane 53 (rr_train) / 56 (dev) ; titre + 1 : 55 ; titre + 10 : 62 (au moins 20 morceaux) ; 25 au hasard : 77. Rejouer les requêtes titrées en « titre seul » (cible = visibles + masqués) garde une distribution proche ; titre + 25 et titre + 10 un peu plus longues.

## Méthode `tb_v1` (`dc/s5_title.py`, `scripts/s5_v1.sh`)
- Candidats (~900/requête) : union top 300 part du titre exact normalisé, top 300 score `tb_v0`, top 150 part par mots, top 150 vote des 30 titres voisins en n-grammes de caractères (TF-IDF char_wb 2-4, sim ≥ 0,3, titre propre exclu), 50 plus populaires.
- 25 features : parts exactes (brute, pondérée 1/√longueur, pondérée favoris), parts artiste/album dans les playlists du titre et des mots, lift, parts par mot (moyenne idf, max, min), deux mots, score `tb_v0`, vote n-grammes, popularité, rangs, cosinus CF au centroïde du titre.
- LightGBM `lambdarank` sur rr_train : requêtes titrées (titre seul, titre + 1, 25 au hasard, 20 000 titre + 10) rejouées en « titre seul » ; validation propre = vraies requêtes « titre seul » de rr_train avec qid % 5 == 0 (≈ 2 000).

## Mesures

| Heure (Paris) | Essai | `title_only` dev | Δ vs `tb_v0` [IC 90 %] | Valid. propre rr_train | Verdict |
|---|---|---|---|---|---|
| 03 h 46 | `tb_v1` = LGB s5m1 (176 arbres), composé `s5c1` = f20 + tb_v1 | **0,1024** (f20 : 0,0994 ; NDCG 0,1269, rappel 0,0859) | **+0,0030 [+0,0012 ; +0,0049]** ; total dev +0,0003 [+0,0001 ; +0,0005] ; dev_uniform title_only +0,0045 [+0,0022 ; +0,0066], total +0,0004 [+0,0002 ; +0,0007] | 0,1049 vs tb 0,1016 (+0,0033, n = 2 015) | gain réel → livré |

| 04 h 06 | v2 (PRF + artistes, 84 M lignes) | — | — | — | arrêté (machine saturée, v3 le contient) |
| 04 h 15 | **`tb_v2`** (= `tb_v3c`) : features v3 (+ embedding de titre e5), lignes de rang min < 200 toutes sources (~670/requête), 40 000 requêtes d'entraînement (toutes les vraies « titre seul » + rejouées), LR 0,08 ; composé `s5c3c` | **0,1059** (NDCG 0,1306, rappel 0,0890) | **vs tb_v1 : +0,0034 [+0,0019 ; +0,0051]**, total +0,0003 [+0,0002 ; +0,0005] ; dev_uniform +0,0034 [+0,0017 ; +0,0051] ; **vs f20 (tb_v0) : +0,0065 sur le scénario** | 0,1074 (tb 0,1016 ; v1 0,1049) | gain réel → livré `tb_v2` |

| 04 h 21 | `tb_v3d` : mêmes features, rang min < 400, 70 000 requêtes, 127 feuilles | 0,1064 | vs tb_v2 : +0,0005 [−0,0006 ; +0,0016] ; dev_uniform −0,0003 | 0,1076 | non significatif : plus de données/lignes n'apporte rien, il faut de nouveaux signaux |
| 04 h 37 | `tb_v4a` / `tb_v4s` : v4 (`dc/s5_title4.py` : + ste K10 et K100, PRF amorcé par l'embedding, masse d'artiste dans le vote) ; 1 graine / moyenne de 3 graines | 0,1057 / 0,1060 | vs tb_v2 : −0,0002 [−0,0012 ; +0,0008] / +0,0001 [−0,0010 ; +0,0012] ; dev_uniform +0,0006 [−0,0003 ; +0,0015] (3 graines) | 0,1078 | non significatif ; nouvelles variantes d'embedding sans apport |

| 04 h 38 | v5 (`dc/s5_title5.py` : + parts exactes pondérées 1/longueur et 1/min(longueur, 50)) | — | — | — | arrêté : seules elles font moins bien que p0 (dev 0,0926 / 0,0945 vs 0,0977) |

| 04 h 49 | objectifs `rank_xendcg` / `binary` (réglages tb_v2, `scripts/s5_obj.sh`) | 0,1068 / 0,1067 | vs tb_v2 : +0,0009 [−0,0009 ; +0,0026] / +0,0009 [−0,0008 ; +0,0024] ; dev_uniform +0,0004 / −0,0003 | 0,1089 / 0,1084 | non significatif → arrêt |

| 06 h 40 | `tb_v3x` (`dc/s5_xfeat.py`, `scripts/s5_x.sh`) : tb_v2 + x_cknn_ens12_vote/item et s1_ens8 lus sur les lignes v8 (valeur + rang, NaN hors v8 et NaN sur toutes les requêtes rejouées de rr_train), mêmes réglages et données ; ~415 candidats sur ~1 300 par requête sont des lignes v8 | 0,1060 | vs tb_v2 (composés avec f23) : +0,0002 [−0,0008 ; +0,0011] ; dev_uniform +0,0005 [−0,0004 ; +0,0014] | 0,1080 (tb_v2 0,1074) | non significatif, part de gain des nouvelles colonnes ≈ 0,6 % → non livré, piste close |

**Bilan (04 h 50)** : livrable = `tb_v2` (+0,0065 sur le scénario contre tb_v0, +0,0034 contre tb_v1). Le scénario plafonne vers 0,106 sur dev ; les titres à ≥ 100 playlists (53 %) restent à 0,086 quoi qu'on fasse (lift, popularité, pondérations, objectifs déjà testés).

`tb_v2R` (04 h 40, `scripts/s5_v2R.sh`) : s5m3c réentraîné avec les vraies « titre seul » de dev et dev_uniform, prédit holdout et test seulement, `relay:/vol/out/aws/runs/tb_v2R`. **En attente de l'accord de l'utilisateur (entraînement sur dev), ne pas utiliser sans.**

`nn/s5_t1` (04 h 45, `scripts/s5_t1rows.sh`, `dc/s5_t1eval.py`) : score du re-rangeur titre (s5m4_x1, entraîné sans requête scénario 1) sur les lignes v8 de « titre + 1 », NaN ailleurs ; 60 % des lignes couvertes ; seul sur « titre + 1 » : dev 0,1076, dev_uniform 0,1115 ; poussé sur `relay:/vol/out/aws/nn/s5_t1`.

Encodeur : e5-large au lieu d'e5-base pour le vote par titres voisins seul : dev 0,1026 vs 0,1022, dev_uniform 0,1098 vs 0,1091 → piste morte (écart négligeable).
`ste2` (éclaireur, réglé pour le plafond @500) : plafond @500 0,233 sur dev, sous celui de mon union (0,30 à ~1 300 candidats) ; disponible seulement pour les vraies requêtes scénario 0 (pas pour les rejouées de l'entraînement) → non intégré.

Ventilation dev par nombre de playlists de même titre (n0) — modèle / tb / ste : 0 (40 q) 0,065 / 0,032 / 0,061 ; 1-4 (105) 0,144 / 0,114 / 0,119 ; 5-19 (131) 0,136 / 0,126 / 0,127 ; 20-99 (200) 0,127 / 0,121 / 0,126 ; ≥ 100 (527) 0,086 / 0,088 / 0,087. Le gain vient des titres rares ; les titres fréquents ne bougent pas (léger −0,002).
Features les plus utiles (gain) : rk_ste 0,38, rk_tb 0,10, ste 0,07, rk_ste_w, rk_prf, prf_top, art_rk.

**À FINALISER `tb_v2`** (machine 1 `data/runs/tb_v2`, poussé sur `relay:/vol/out/aws/runs/tb_v2`) : `DC_PROCS=24 HF_HOME=/data/hf CUDA_VISIBLE_DEVICES=1 python -m dc.s5_title3 feats dev dev_uniform rr_train holdout test` (≈ 8 min, GPU ~2 Go) puis `bash scripts/s5_v3c.sh` (entraînement s5m3c ≈ 1,5 min à 24 threads, run `tb_v3c`, copié en `tb_v2`). Remplace `tb_v0`/`tb_v1` : `python -m dc.compose_run <run> ens_<run> tb_v2 title_only --sets dev dev_uniform holdout test`.

NB : la référence `title_only` de f20 sur **dev** est 0,0994 (0,1046 est celle de `dev_uniform`). Plafond de rappel des ~477 candidats : 0,208 (dev) : le rappel@50 actuel (0,086) en est loin.

**Plafonds de rappel (dev `title_only`, min(50, trouvés)/cibles)** :
- v1 (union ~477 candidats) : 0,208.
- v2 (`dc/s5_title2.py` : + vote PRF de playlists partageant les 30 meilleurs morceaux du titre, + 15 morceaux les plus fréquents des 20 artistes du titre, pools plus larges ; ~1 200 cand.) : 0,292 (dev_uniform 0,300). Par source : top 500 de `tb` 0,229, top 1 000 0,282 ; PRF 0,227 / 0,286. PRF seul classe à 0,0944 (tb 0,0996).
- v3 (`dc/s5_title3.py` = v2 + embedding de titre e5 `dc/s5_ste.py`, K=30 τ=0,03 et large K=200 τ=0,1 ; ~1 300 cand.) : 0,299 (dev_uniform 0,307). ste seul 0,1022 (= éclaireur), ste large 0,0753 ; top 500/1 000 de ste large 0,208 / 0,278.

**Secondaire « titre + 1 » (dev, 974 q, `dc/s5_t1ceil.py`, `scripts/s5_t1.sh`)** : plafond des 500 lignes v8 = 0,301 (489 hors seed) ; ∪ candidats titre de rang min < 50 : 0,307 (508) ; < 100 : 0,312 (544) ; < 200 : 0,324 (642) ; < 500 : 0,354 (1 003). Les candidats du titre seuls (~1 300) : 0,296. Le générateur titre relève nettement le plafond de « titre + 1 » (+0,023 pour +150 candidats), à condition que le re-rangeur principal sache s'en servir (features titre déjà présentes dans v9).

**À FINALISER `tb_v1`** (machine 1 `data/runs/tb_v1`, poussé sur `relay:/vol/out/aws/runs/tb_v1`) : `DC_PROCS=12 LGB_THREADS=12 bash scripts/s5_v1.sh` (features dev, dev_uniform, rr_train, holdout, test → `python -m dc.s5_title train s5m1` → `python -m dc.s5_title run s5m1 tb_v1 dev dev_uniform holdout test`). À utiliser à la place de `tb_v0` : `python -m dc.compose_run <run> ens_<run> tb_v1 title_only --sets dev dev_uniform holdout test`. Chiffres : dev title_only +0,0030 [+0,0012 ; +0,0049], total +0,0003 ; dev_uniform +0,0045, total +0,0004.
