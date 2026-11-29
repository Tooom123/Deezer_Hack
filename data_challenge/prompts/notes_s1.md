# Notes S1 — scoreur neuronal à l'échelle (machine 2)

## Rétroaction de pertinence (04:40, mission de l'orchestrateur)

- Code : `score_rows_prf` dans `dc/s1_prefix.py` (`NN_PRF=k`, `NN_P1=p1c/lr`), job `scripts/s1_prf.sh`. Préfixe = visibles (tronqués aux 32 − k derniers, ou aux 32 − k premiers en « 25 au hasard », donc 22 visibles sur 25 pour k = 10) + les k meilleures lignes de `p1c/lr` (hors échantillon), dans l'ordre décroissant. **Lignes pseudo-morceaux** : la ligne classée j-ième (j = 0..k−1) est scorée depuis l'état « visibles + les j pseudo-morceaux classés avant elle » (le modèle est causal : même passe avant, aucun NaN ajouté). Les requêtes « titre seul » reçoivent ainsi un préfixe (titre + pseudo-morceaux).
- Premiers membres (score seul `dev`) : `s1_f0_6` 0,1701 → **0,1724 (k = 5) / 0,1726 (k = 10)** ; `s1_g1_7` 0,1691 → **0,1721 / 0,1726**. Titre seul : 0,091 → 0,083 (baisse ; sans effet sur les arbres, où « titre seul » prend la référence).

Résultats (04:46, score seul `dev`, requêtes avec un visible) :

| Score | k = 5 | k = 10 |
|---|---|---|
| membres seuls, sans → avec rétroaction | f0_6 0,1701 → 0,1724 ; g1_7 0,1691 → 0,1721 ; f0_4 0,1688 → 0,1717 ; g1_3 0,1680 → 0,1712 ; r5 0,1667 → 0,1680 ; f0_3 0,1675 → 0,1688 | 0,1726 ; 0,1726 ; 0,1720 ; 0,1719 ; 0,1673 ; 0,1687 |
| moyenne des 6 (`s1p5_ens`, `s1p10_ens`) | 0,1815 | 0,1813 |
| témoin : mêmes 6 sans rétroaction (`s1_e6base`) | 0,1820 | |
| moyenne avec `s1_ens18` (`s1p5_mix18`, `s1p10_mix18`) | **0,1849** | **0,1854** |
| témoin : `s1_e6base` + `s1_ens18` | 0,1835 | |
| `s1_ens18` seul | 0,1836 | |

Lecture : chaque membre gagne +0,001 à +0,003, mais les membres avec rétroaction se ressemblent davantage (mêmes pseudo-morceaux) et leur moyenne n'est pas meilleure que le témoin sans rétroaction (0,1815 contre 0,1820). Leur valeur est dans le mélange avec l'ensemble sans rétroaction : **+0,0018 (k = 10) au-dessus du témoin à composition égale**. Gain modeste ; à juger par S2 et dans les arbres.
- Poussé sur le pivot (04:46) : `s1p5_ens`, `s1p10_ens` ; puis `s1p5_mix18`, `s1p10_mix18`.
- Extension à 18 membres (k = 10, 04:56) : `s1p10_ens18` 0,1818 (moins que `s1_ens18` sans rétroaction, 0,1836) ; mélangé à `s1_ens18` (`s1p10_mix36`) 0,1848, moins bien que le mélange avec 6 membres (0,1854). **L'extension ne paie pas : on garde `s1p10_ens` (6 membres) et `s1p10_mix18`.** Non poussés : `s1p10_ens18`, `s1p10_mix36`.
- 05:25 arbre à 1 000 candidats : p1d prêt à 05:05, rescoring lancé ; premiers membres (score seul `dev`, 1 000 lignes) : f0_6 0,1675 → **0,1713 (k = 10) / 0,1705 (k = 5)** ; g1_7 → 0,1701 / 0,1693. Depuis 05:08 le job avance à peine : charge de la machine 2 à 1 080 (gen4, `x_cknnp_t2`, jobs S2), GPU à 0 %. Livraison T2 retardée d'autant. 05:33 : charge ~900-1 000, chaque membre prend ~13 min (57 s de CPU en 13 min) ; le 3e membre (f0_4) finit vers 05:45, les 6 vers 06:30. Livraison partielle préparée (`s1_prf_t2_3`) : dès que f0_4 est fini, `/data/t2/Deezer_Hack/data/nn/s1p10_ens3` (k = 10, 3 membres) et `s1p10_mix18_3` (mélange avec `s1_ens18`). Le job complet continue et écrira `s1p5_ens`, `s1p10_ens`, `s1p5_mix18`, `s1p10_mix18` sur T2 à la fin.
- **T2 PRF PRÊT (05:40)** : `/data/t2/Deezer_Hack/data/nn/{s1p5_ens, s1p10_ens, s1p5_mix18, s1p10_mix18}/<set>.npy`, avec les 6 mêmes membres que l'arbre 1 et p1d comme première passe. Score seul `dev` sur 1 000 lignes : `s1p5_ens` 0,1808, `s1p10_ens` 0,1806 ; **`s1p10_mix18` 0,1850**, `s1p5_mix18` 0,1843, contre `s1_ens18` 0,1824 sur le même arbre (+0,0026 pour k = 10). Livraison partielle à 3 membres : `s1p10_ens3` 0,1772, `s1p10_mix18_3` 0,1848.
- Arbre à 1 000 candidats : `s1_prf_t2` attend « GEN4 P1 DONE » (p1d) puis fait la même chose sous `/data/t2/Deezer_Hack/data/nn/` (mêmes noms).

## Bilan (04:05) — piste terminée

- Livrable final : `nn/s1_ens18/<set>.npy` (arbre 1, machine 2, et pivot) et `/data/t2/Deezer_Hack/data/nn/s1_ens18/<set>.npy` (arbre à 1 000 candidats). Moyenne des z-scores par requête de 18 transformers (`dc/s1_prefix.py`, `dc/s1_avg.py`). Score seul `dev` 0,1836 contre 0,135 pour nnp1.
- Re-ranker (ajout à nnp1, contre m9p, `dev`) : 4 modèles +0,0029 [+0,0024 ; +0,0034] ; 6 modèles +0,0034 [+0,0029 ; +0,0039] ; 8 modèles +0,0035 [+0,0030 ; +0,0040] (8 contre 6 : n. s.). Le canal « colonne dans les arbres » sature vers +0,0035.
- Ce qui a payé : vecteur d'item hybride (id + artiste + album + cf), régularisation (dropout 0,2, fenêtre décalée, L2), plus de négatifs (65 536-131 072), cible « 10 morceaux suivants », moyenne de graines. Ce qui n'a pas payé : taille (d 384, 6 couches) à recette égale, régularisation plus forte (r2), négatifs durs « même artiste » (r6), projection audio (score seul identique).
- Recette du meilleur membre seul (0,1701) : `NN_TITLE=1 NN_HYB=1 NN_DROP=0.2 NN_SHIFT=0.5 NN_L2=1e-3 NN_NNEG=131072 NN_NEXT=10 NN_D=384 NN_LAYERS=6 NN_MINUTES=18 python -m dc.s1_prefix`.
- `s1_g1_8` (audio, 0,1664) a fini à 04:03, poussé seul, hors de `s1_ens18`. Plus aucun job S1 ne tourne, les deux GPU de la machine 2 sont libres (04:06).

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
| 01:25 | `s1_r3` fini (d 384, 6 couches, 30 min) | 0,1636 | | | = r1 : la taille n'aide pas |
| 01:25 | `s1_r6` (r1 + 16 384 négatifs « même artiste ») | 0,1567 à 14 000 pas (r1 : 0,1584) | | | négatifs durs : pas de gain |
| 01:25 | `s1_r5` (r1 + 131 072 négatifs) | 0,1560 à 6 000 pas (r1 : 0,1533), 2× plus lent par pas | | | un peu mieux par pas |
| 01:27 | **moyenne r1 + r3** (z-score par requête, `dc/s1_avg.py` → `nn/s1_e13`) | **0,1707** | | | **l'ensemble paie beaucoup (+0,007 pour 2 modèles)** → flotte de graines |
| 01:35 | **banc `s1_r1` à la place de nnp1** (v9x_s1_r1, 519 itérations, valid 0,3663 contre 0,3633) | | | `dev` 0,1990 contre 0,1972 : **+0,0018 [+0,0013 ; +0,0022] gain réel** ; `dev_uniform` +0,0026 [+0,0021 ; +0,0032] | 0,163 seul → le canal arbres répond |
| 01:38 | `s1_r5` (131 072 négatifs) | 0,1628 à 16 min, lr encore 3e-4 | | | |
| 01:38 | `s1_r6` (négatifs durs) | 0,1606 à 20 min | | | |
| 01:44 | `s1_r5` fini (131 072 négatifs, 25 min, 21 400 pas) | **0,1667** (meilleur modèle seul) | | | plus de négatifs paie → flotte GPU 1 passée à 65 536 négatifs (`s1_g1_*`) |
| 01:44 | `s1_r6` fini (négatifs durs) | 0,1616 | | | = r1, pas de gain |
| 01:45 | **moyenne r1 + r3 + r5 + r6** (`nn/s1_ens`, poussée sur le pivot) | **0,1762** | | banc en cours (ajout à nnp1) | 1 → 0,163 ; 2 → 0,171 ; 4 → 0,176 |
| 02:02 | flotte : `s1_f0_1` (32 768 négatifs, 16 min) / `s1_g1_1` (65 536 négatifs, 16 min) | 0,1657 / 0,1664 | | | poussés ; GPU 0 passé à 131 072 négatifs, 20 min (`s1_fleet0b`) |
| 02:07 | **banc `s1_ens` (4 modèles) ajouté à nnp1** (v9x_s1_ens_a, 351 itérations, valid **0,3703** contre 0,3633) | 0,1762 | | `dev` **0,2001** contre 0,1972 : **+0,0029 [+0,0024 ; +0,0034] gain réel** ; `dev_uniform` +0,0032 [+0,0027 ; +0,0038]. Par scénario (`dev`) : titre + 1 +0,0049, 5 sans titre +0,0014, 10 sans titre +0,0039, titre + 10 +0,0037, 25 au hasard −0,0003 | le gain suit le score seul : 0,150 → +0,0009 ; 0,163 → +0,0018 ; 0,176 → +0,0029 |
| 02:09 | moyenne de 6 (r1 r3 r5 r6 f0_1 g1_1) → `nn/s1_ens2` (poussé, nouveau nom ; `s1_ens` reste intact) | **0,1783** | | banc en cours | 4 → 0,176 ; 6 → 0,178 : rendements décroissants |
| 02:22 | membres `s1_f0_2` (131 072 nég., 20 min) / `s1_g1_2` (65 536 nég., d 384) | 0,1670 / 0,1666 | | | |
| 02:22 | **palier 8** → `nn/s1_ens8` (poussé) : r1 r3 r5 r6 f0_1 f0_2 g1_1 g1_2 | **0,1797** | | | 4 → 0,1762 ; 6 → 0,1783 ; 8 → 0,1797 |
| 02:31 | **banc `s1_ens2` (6 modèles) ajouté à nnp1** (336 itérations, valid 0,3703) | 0,1783 | | `dev` **0,2006** : **+0,0034 [+0,0029 ; +0,0039]** ; `dev_uniform` +0,0039 [+0,0033 ; +0,0046] | 4 modèles : +0,0029 |
| 02:38 | `s1_g1_3` : cible « 10 morceaux suivants » (`NN_NEXT=10`), 65 536 nég., 16 min | **0,1680** (meilleur modèle seul) ; titre seul 0,090 | | | la cible courte aide et diversifie |
| 02:50 | **banc `s1_ens8` ajouté à nnp1** (298 itérations, valid 0,3706) | 0,1797 | | `dev` **0,2008** : **+0,0035 [+0,0030 ; +0,0040]** ; `dev_uniform` +0,0037 [+0,0031 ; +0,0044]. Contre le palier 6 : +0,0001 [−0,0002 ; +0,0004] n. s. (`dev_uniform` −0,0002 n. s.) | le canal arbres sature vers +0,0035 : plus de graines n'y ajoutent plus rien de mesurable |
| 02:42 | `s1_f0_3` (131 072 nég., 18 min) | 0,1675 | | | |
| 02:58 | `s1_g1_4` : + projection audio (ACP 64) | 0,1666 (même recette sans audio : 0,1664) | | | l'audio n'aide pas le score seul ; gardé pour la diversité |
| 03:01 | `s1_f0_4` : « 10 suivants » + d 384 + 131 072 nég., 18 min | **0,1688** (meilleur modèle seul) | | | |
| 03:02 | **palier 12** → `nn/s1_ens12` (poussé) : r1 r3 r5 r6 f0_1..4 g1_1..4 | **0,1824** | | | 8 → 0,1797 ; 12 → 0,1824 : l'ajout des membres « 10 suivants » relance la courbe |
| 03:13-03:42 | membres `s1_g1_5` (10 suivants) / `s1_f0_5` / `s1_g1_6` (audio) / `s1_f0_6` (10 suivants, d 384, 131 072) | 0,1681 / 0,1674 / 0,1660 / **0,1701** | | | « 10 suivants » + d 384 + 131 072 négatifs = meilleure recette seule |
| 03:48 | **palier 16** → `nn/s1_ens16` (poussé, cinq ensembles) | **0,1832** | | | 12 → 0,1824 ; 16 → 0,1832 : la courbe s'aplatit |
| 03:55 | `s1_f0_7` / `s1_g1_7` (10 suivants) | 0,1671 / 0,1691 | | | |
| 04:02 | **palier 18 = ensemble FINAL** → `nn/s1_ens18` (poussé, cinq ensembles) | **0,1836** | | | 16 → 0,1832 ; 18 → 0,1836 : plateau |

**T2 PRÊT (FINAL, 04:02)** : `/data/t2/Deezer_Hack/data/nn/s1_ens18/<set>.npy` (cinq ensembles, mêmes 18 membres que `nn/s1_ens18` de l'arbre 1 ; score seul sur les 1 000 lignes de `dev` 0,1824).

Membres de `s1_ens18` : s1_r1 s1_r3 s1_r5 s1_r6 s1_f0_1..7 s1_g1_1..7. `s1_g1_8` (audio) finit vers 04:08 et sera poussé seul ; il n'entre pas dans le final (gain attendu ~0,0002, pas le risque de rater 04:15). Flotte arrêtée ensuite.

**T2 PRÊT (palier 16, 03:48)** : `/data/t2/Deezer_Hack/data/nn/s1_ens16/<set>.npy` (mêmes 16 membres ; score seul sur les 1 000 lignes de `dev` 0,1821).

**T2 PRÊT (palier intermédiaire, 03:07)** : `/data/t2/Deezer_Hack/data/nn/s1_ens12/<set>.npy` (cinq ensembles, mêmes 12 membres que `nn/s1_ens12` de l'arbre 1 ; score seul sur les 1 000 lignes de `dev` 0,1811). Les membres rescorés sont dans `/data/t2/Deezer_Hack/data/nn/s1_*`. Le palier final suivra sous le même schéma (`scripts/s1_t2fin.sh`).

02:55 : arbre à 1 000 candidats (`/data/t2`) : `dc/s1_*.py` copiés, lien `data/audio_small`, rescoring des membres depuis leurs points de sauvegarde (`scripts/s1_t2a.sh`, ~20 s par membre). Le code ne suppose nulle part 500 lignes par requête (tout passe par `ptr`). Score seul sur les 1 000 lignes de `dev` : r1 0,1584, r3 0,1590.

Audio : matrice ACP récupérée sur la machine 2 (`data/audio_small/`, 4 897 132 morceaux × 64 int8 + échelle par ligne) ; le membre `s1_g1_4` l'utilise.

**02:12, flotte réorientée vers la diversité** (consigne de l'orchestrateur) : GPU 0 (`s1_fleet0c`) recette r5 (131 072 négatifs, 18 min), membres pairs en cible « 10 morceaux suivants » (`NN_NEXT=10`) et d 384 ; GPU 1 (`s1_fleet1c`) 65 536 négatifs, 16 min, membres impairs « 10 suivants », pairs avec la projection audio (`NN_AUDIO=1`, matrice ACP de `relay:/vol/out/audio_small/` récupérée par `s1_getaudio`). Derniers membres finis vers 04:08. Paliers poussés sous `nn/s1_ens<N>` (N = nombre de modèles).

Banc `s1_r1` ajouté à nnp1 : arrêté (CPU saturé, charge 55) au profit du banc de l'ensemble.

**Décision 01:27** : la courbe d'un modèle seul plafonne à ~0,163 (taille, régularisation plus forte, négatifs durs n'y changent rien), mais deux modèles moyennés donnent 0,171. Je lance une flotte de graines (`s1_fleet0` GPU 0, `s1_fleet1` GPU 1 : recette r1, 16 min chacun, d 256 et 384 en alternance) jusqu'à 04:15, chaque modèle poussé sur le pivot dès qu'il est scoré. Banc final : la moyenne de tous, ajoutée à nnp1.

**Livré (01:08)** : `nn/s1_r1/<set>.npy` et `nn/s1_hybt/<set>.npy` (cinq ensembles, toutes lignes scorées) poussés sur le pivot `relay:/vol/out/aws/nn/`. Vecteurs d'items de `s1_r1` (float16 [8 306 919, 256], indexés par tid, `models/s1_items_s1_r1.npy`) en cours d'export puis poussés sous `relay:/vol/out/aws/models/`. 01:47 : aussi `models/s1_items_s1_r5.npy` (meilleur modèle seul, même format) poussé. Scores poussés : `s1_hybt`, `s1_r1`, `s1_r2`, `s1_r3`, `s1_r5`, `s1_r6`, `s1_e13`, `s1_ens` (moyenne r1 r3 r5 r6) ; la flotte pousse chaque membre (`s1_f0_*`, `s1_g1_*`). Le score d'une ligne = produit scalaire du vecteur de requête (sortie du transformer) et de ce vecteur d'item.

Note outil : depuis 00:30 `tools/gx.sh` (bash -lc) bloque sur la machine 2 (charge 40-50) ; j'utilise des copies `tools/s1/gx2.sh`, `gjob2.sh`, `gwait2.sh` en `bash -c`, qui marchent.
