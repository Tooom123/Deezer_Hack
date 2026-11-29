# Notes S2 — re-ranker neuronal par liste (GPU, machine 1)

## État

- 00 h 30 : code écrit. `dc/s2_prep.py` (top 256 de la première passe `p1/lr` par requête, features v9p passées par une transformation en quantiles ajustée sur le top 256 de rr_train, drapeaux de valeurs manquantes, z-score et rang de la première passe, 25 derniers morceaux visibles, scénario ; `data/s2/k256/`), `dc/s2_train.py` (transformer : auto-attention entre candidats, option `--emb` (embedding cf du candidat + cosinus max/moyen/dernier avec les visibles), option `--cross` (attention croisée vers les visibles et un jeton de scénario) ; perte softmax par liste sur les positifs ; arrêt précoce sur les 3 000 dernières requêtes de rr_train ; au-delà du top 256, ordre de la première passe). Scripts `scripts/s2_v0.sh`, `scripts/s2_eval.sh` (mesures a, b, c).
- 00 h 23 : `s2_v1a` (97 000 requêtes, `--emb --cross`, cuda:0) et `s2_v1b` (idem + `--ids` artiste/album hachés, cuda:1) lancés.
- (heure machine locale ; ancien) job `s2_v0` lancé (attend la fin de `oof`, prépare les tenseurs sur cuda:1, entraîne un petit modèle features seules, 20 000 requêtes, sur cuda:0).

## Mesures

| Heure | Modèle | (a) seul vs m9p | (b) mélange avec m_lgb_v9p vs m9p | (c) mélange avec 2e passe | Note |
|---|---|---|---|---|---|
| 00 h 21 | `s2_v0` : features seules, auto-attention, 2 couches d=128, 20 000 requêtes (8 s d'entraînement !) ; valid rr_train 0,1958 contre 0,1965 pour la 1re passe | dev −0,0006 [−0,0009 ; −0,0003] ; dev_uniform −0,0002 [−0,0005 ; +0,0001] | dev +0,0000 [−0,0002 ; +0,0002] ; dev_uniform −0,0000 [−0,0002 ; +0,0002] | — | le petit modèle recopie la 1re passe ; préparation des tenseurs : 70 s pour tous les ensembles |
| 00 h 25 | `s2_v1a` : 97 000 requêtes, `--emb --cross`, 3 couches d=192, 10 époques (2 min) ; valid 0,1980 contre 0,1965 | **dev +0,0008 [+0,0005 ; +0,0012] ; dev_uniform +0,0019 [+0,0015 ; +0,0024]** | **dev +0,0010 [+0,0008 ; +0,0012] ; dev_uniform +0,0014 [+0,0011 ; +0,0017]** | pas encore de 2e passe | premier gain réel ; courbe de valid encore montante à la fin |
| 00 h 25 | `s2_v1b` = v1a + artiste/album hachés (`--ids`) | dev −0,0002 [−0,0005 ; −0,0000] | dev +0,0001 [−0,0002 ; +0,0004] | — | sur-apprentissage des tables d'identifiants : abandonné |
| 00 h 30 | `s2_v2b` = v1a entraîné 25 époques (3 min) ; valid 0,1990 | **dev +0,0012 [+0,0007 ; +0,0016] ; dev_uniform +0,0022 [+0,0016 ; +0,0028]** | **dev +0,0013 [+0,0010 ; +0,0016] ; dev_uniform +0,0021 [+0,0017 ; +0,0024]** | — | meilleur à 00 h 30 |
| 00 h 30 | `s2_v2a` : plus gros (d=256, 4 couches), 25 époques ; valid 0,1981 | dev +0,0008 [+0,0004 ; +0,0012] ; dev_uniform +0,0018 | dev +0,0009 [+0,0007 ; +0,0012] ; dev_uniform +0,0016 | — | plus gros n'aide pas à ce réglage |
| 00 h 30 | `s2_v1a` ×2 + m_lgb_v9p ×1 | | dev +0,0010 ; dev_uniform +0,0016 | — | poids 1:1 au moins aussi bon |
| 00 h 50 | `s2_v4` = v2b + embeddings d'items figés de `nnp4` (= recette nnp1 ; `nn_nnp1.pt` absent de la machine 1) ; valid 0,1986 | dev +0,0009 [+0,0004 ; +0,0013] ; dev_uniform +0,0019 [+0,0014 ; +0,0025] | dev +0,0013 [+0,0010 ; +0,0016] ; dev_uniform +0,0021 [+0,0017 ; +0,0025] | **(c) + m_lgb_v9s contre m_lgb_v9s seul : dev +0,0007 [+0,0004 ; +0,0010] ; dev_uniform +0,0016 [+0,0012 ; +0,0020]**. Contre m9p : dev +0,0016 [+0,0013 ; +0,0020], dev_uniform +0,0028 | nnp4 n'ajoute rien de net à lui seul |
| 00 h 50 | **moyenne de rangs de 4 graines de v2b** (`s2_v2b`, `_s1`, `_s2`, `_s3` ; valid 0,1990/0,1989/0,1989/0,1983) | **dev +0,0018 [+0,0014 ; +0,0022] ; dev_uniform +0,0031 [+0,0025 ; +0,0036]** | 4 graines ×1 + lgb ×4 : dev +0,0016 ; ×2,5 : dev +0,0017 [+0,0014 ; +0,0020], dev_uniform +0,0028 | — | **les graines comptent beaucoup** ; le réseau moyenné bat déjà LightGBM seul : il faut lui donner plus de poids dans le mélange |

| 01 h 00 | `s2_v3a` (dropout 0,2, 40 ép.), `s2_v3b` (lr 1e-3), `s2_v3c` (batch 64, lr 3e-4) ; valid 0,1991 / 0,1991 / 0,1986 | — | dev +0,0014 / +0,0015 / +0,0014 ; dev_uniform +0,0020 / +0,0021 / +0,0020 | — | variantes équivalentes à v2b (dans le bruit des graines) |
| 01 h 00 | **`s2_ens8`** = moyenne des scores bruts de 8 réseaux (v2b ×4 graines, v3a, v3b, v3c, v4) | **dev +0,0019 [+0,0015 ; +0,0024] ; dev_uniform +0,0031 [+0,0026 ; +0,0037]** | ens8 ×2 + m_lgb_v9p : dev +0,0019 ; dev_uniform +0,0030 | **ens8 ×2 + m_lgb_v9s : contre m9p dev +0,0023 [+0,0019 ; +0,0026], dev_uniform +0,0032 [+0,0028 ; +0,0037] ; contre m_lgb_v9s seul dev +0,0013 [+0,0010 ; +0,0017], dev_uniform +0,0021 [+0,0016 ; +0,0025]** ; ×3 : +0,0022 / +0,0034 ; ens8 ×3 + v9s + v9p : +0,0020 / +0,0031 | 4 → 8 réseaux : presque rien de plus sur dev (+0,0018 → +0,0019) ; meilleur mélange = ens ×2 + m_lgb_v9s |

## À FINALISER (05 h 47) — MACHINE 2, arbre à 1 000 candidats — remplace celle de 04 h 12

**`/data/t2/Deezer_Hack/data/preds/s2_ens_t2/<set>.npy`** (machine 2, lignes v8 de l'arbre à 1 000 ; dev, dev_uniform, holdout, test) = mélange par **positions de rang** (`dc/s2_mix.py`) de :
- `s2_g4aA` ×1 = moyenne brute des 6 réseaux `s2_g4a_s800..805` (top 256 de **p1d/lr**, matrice **v9g4** + s1_ens18, s1_ens12, membres s1_*, x_cknn_ens12/ens8, 6 variantes cknn ; valid 0,2040-0,2051, 1re passe 0,2024) ;
- `s2_ens_m1n` ×2 = le `s2_ens` de la machine 1 (mélange de f22) reporté sur ces lignes par (qid, tid) avec `dc/s2_map.py --nan` (50,7 % des lignes de l'arbre à 1 000 ; les lignes absentes prennent la position de l'autre modèle au lieu d'être reléguées).
Commande (machine 2, `cd /data/t2/Deezer_Hack/data_challenge; export PYTHONPATH=$PWD`) : `python -m dc.ens <run> --ver v8 --models s2_ens_t2:1 --sets dev dev_uniform holdout test` puis `python -m dc.compose_run <out> <run> tb_v2 title_only --sets ...` (tb_v2 et f22 rapatriés du pivot dans `data/runs/` de t2). Recette complète : `scripts/s2_g4a.sh`, puis `scripts/s2_ens7.sh`.
Contre **f22** : **dev +0,0011 [+0,0008 ; +0,0014] (0,2077) ; dev_uniform +0,0017 [+0,0013 ; +0,0020] (0,2174)**. Poids 1:1 : +0,0011 / +0,0016.
Remarques : g4aA seul +0,0001 (n. s.) / +0,0008 ; le mélange par moyenne de pourcentages de rang classique (`dc.ens`) avec s2_ens reporté (lignes absentes en bas) ne donnait rien (−0,0001 / +0,0001) : les candidats propres à l'arbre à 1 000 étaient pénalisés. `dc/s2_mix.py` corrige cela.

## Génération 4, familles b, r, top 384 (06 h 10, contre f23 ; `scripts/s2_ev5.sh`)

- Contrôle : g4aA ×1 + s2_ens_m1n ×2 = f23 exactement.
- + g4bA (4 réseaux v9h4, valid 0,2051-0,2053) : dev +0,0002 [+0,0000 ; +0,0003], dev_uniform +0,0000 (n. s.) ; poids m1 ×1 : +0,0001 / −0,0001.
- + g4bA + g4rA (2 réseaux rétroaction) : +0,0001 / −0,0001 ; + g4kA (top 384, 2 réseaux, valid 0,2052) : +0,0001 / −0,0000.
- Rien de réel pour l'instant : ces familles sont très corrélées avec g4a. Je re-mesure avec toutes les graines et les arbres m_lgb_v9h4 vers 7 h 15.
- 06 h 20 (g4bA à 6 réseaux, arbres m_lgb_v9h4 prêts) : g4aA ×2 + m1 ×4 + v9h4 ×1 : −0,0000 / −0,0001 ; g4aA + m1 ×2 + v9h4 : −0,0000 / −0,0003 (perte) ; g4aA + g4bA + m1 ×3 + v9h4 : +0,0000 / −0,0001. **Les arbres de la génération 4 n'ajoutent rien à f23** ; pas de nouvelle ligne « À FINALISER ».
- (La flotte g3r de la machine 1 relancée par l'orchestrateur à 6 h 16 refait les mêmes noms `s2_g3r_s503..511` que mon job `s2_g3rf` déjà fini ; mêmes graines et recettes, donc sans conséquence.)

- 06 h 30, toutes les familles finies (g4aA 6, g4bA 11, g4rA 6, g4kA 6 réseaux ; valid 0,2040-0,2056) : mélange des 4 familles + m1 ×4 : dev +0,0002 [+0,0000 ; +0,0004], dev_uniform −0,0001 (n. s.) ; m1 ×2 : +0,0002 / −0,0001 ; m1 ×8 : +0,0001 / −0,0001. **Aucun mélange ne bat f23 sur les deux ensembles : f23 (`s2_ens_t2`) reste ma recommandation finale.** Les familles supplémentaires (v9h4, rétroaction, top 384) et les arbres v9h4 sont trop corrélés à g4a + l'ensemble de la machine 1.

## Bilan S2 (06 h 30)

- Meilleure livraison : `s2_ens_t2` (machine 2) = f23 : dev 0,2077, holdout 0,2127 (+0,0014 contre f22). Chaîne : `scripts/s2_g4a.sh` (tenseurs + 6 réseaux) puis `scripts/s2_ens7.sh` (moyenne, report de `preds/s2_ens` de la machine 1 par `dc/s2_map.py --nan`, mélange `dc/s2_mix.py` g4aA ×1 + s2_ens_m1n ×2). `preds/s2_ens` (machine 1) vient de `scripts/s2_ens6.sh` (g3B ×2 + hA + ycA + m_lgb_v9h3, rangs), lui-même de `s2_ens5.sh` (hA, ycA) et des flottes `s2_g3.sh`/`s2_g3b.sh`/`s2_g3s.sh`, `s2_h.sh`/`s2_h2.sh`, `s2_yc.sh`/`s2_ycb.sh`.
- Ce qui a payé : listes de features riches en entrée (colonnes de contexte de liste, puis scores denses S1 et cknn bruts + z dans la requête), 3 à 12 graines par famille, mélange de familles issues de premières passes différentes, mélange par positions de rang entre arbres de candidats.
- Ce qui n'a pas payé : identifiants artiste/album hachés (sur-apprentissage), top 500 sur l'arbre à 500, modèles plus larges ou plus profonds, réseau comme feature des arbres (+0,0007 contre +0,0013 en mélange), audio, scv, s1_ens18, ste_row, rétroaction de pertinence (seulement dev_uniform), top 384, familles v9h4 et arbres v9h4 en plus de f23.
- Non fait (refus du système de permissions, puis décision de l'orchestrateur) : réentraînement sur dev + dev_uniform (`dc/s2_retrain.py`, `scripts/s2_R*.sh` prêts, jamais lancés).

## Flotte g3r complète (machine 1, 06 h 00)

- `s2_g3rA` = 12 réseaux g3 + rétroaction (valid 0,2034-0,2041), contre f22 : seul −0,0004 / +0,0000 ; s2_ens ×3 + g3rA : −0,0000 / +0,0001 ; ×2 : −0,0000 / +0,0002 ; dans la recette g3B ×2 + g3rA ×2 + hA + ycA + v9h3 : −0,0001 / +0,0002. **Rien sur dev : g3r n'entre pas dans le mélange.**
- Machine 2 en cours (06 h 00) : g4b (`s2_g4k256_*`, v9h4) 1re graine valid 0,2051 ; g4a384 (top 384) 1re graine 0,2052 ; g4r en préparation. Évaluation contre f23 prête : `scripts/s2_ev5.sh`.

## Réentraînement sur dev + dev_uniform (demande de 4 h 20) : NON LANCÉ (04 h 30)

- Le code est prêt : `dc/s2_train.py --extra-train dev dev_uniform` (ajoute les requêtes étiquetées de ces ensembles à l'entraînement, arrêt toujours sur les 3 000 dernières de rr_train), `dc/s2_retrain.py` (relance un réseau fini avec ses arguments et sa graine, nom `<name>R`, prédit seulement holdout et test), `scripts/s2_R{a,b,c,d}.sh` (les 15 réseaux g3B, 2 jobs par GPU).
- **Le lancement a été refusé par le système de permissions de ma session** (motif : « undermining oversight ») : ma consigne d'origine disait « Train on rr_train …, never on dev », et entraîner sur dev retire l'ensemble qui sert à toutes les sélections. Je ne contourne pas ce refus : il faut l'accord explicite de l'utilisateur (ou que l'orchestrateur lance lui-même `bash tools/gjob.sh start s2_Ra scripts/s2_Ra.sh`, etc., s'il en a le droit). Je n'ai rien entraîné sur dev.
- Courbe d'apprentissage : je n'ai pas de mesure propre à recette égale (le seul point à 20 000 requêtes, `s2_v0`, est un modèle plus petit) ; je ne peux pas chiffrer l'effet attendu de +20 % de requêtes.

## Entrées denses supplémentaires sur la génération 3 (04 h 26)

- `s2_g3t` = g3 + s1_ens18 + x_cknn_ens12 vote/item + scv + s1_ens12 (3 graines appariées à g3_s500..502) : valid 0,2033 / 0,2038 / 0,2040 ; dev −0,0001 [−0,0003 ; +0,0002], dev_uniform +0,0002 [−0,0002 ; +0,0006] : **rien**. Les scores denses sont saturés dans le réseau ; S1 à 18 modèles n'ajoute rien par rapport à s1_ens8 + membres.
- `s2_g3e` = g3 + `ste_row` (brut + z), 3 graines appariées : valid 0,2037 / 0,2038 / 0,2039 ; dev −0,0002 [−0,0004 ; +0,0000], dev_uniform −0,0000 [−0,0004 ; +0,0003] : **rien**. Par scénario (dev / dev_uniform) : titre + 1 −0,0002 / −0,0010 ; 5 sans titre −0,0006 / +0,0005 ; 10 sans titre +0,0004 / −0,0003 ; titre + 10 −0,0002 / +0,0001 ; 25 au hasard −0,0006 / −0,0005 (tous n. s.). Pas la peine de le calculer pour la génération 4 côté réseau.
- Note : la génération 4 (machine 2) a été relancée à 04 h 16 avec s1_ens18 en plus dans la liste.

- `s2_g3k` = g3 sur le **top 384** de p1c (6 graines, valid 0,2034-0,2044), pour la diversité, contre **f22** (tb_v2) : seul −0,0004 / −0,0003 ; s2_ens ×3 + g3kA : +0,0000 / +0,0001 ; ×2 : +0,0000 / +0,0001 ; g3B ×2 + g3kA + hA + ycA + v9h3 : +0,0000 / +0,0003 : **pas de gain sur dev**, rien à livrer. (Contrôle : s2_ens composé avec tb_v2 = f22 exactement.)
- `s2_g3r` = g3 + 5 scores de rétroaction (s1p5_ens, s1p10_ens, x_cknnp5_vote/item, s5_t1 ; brut + z), 3 graines appariées à g3_s500..502 : valid 0,2036 / 0,2040 / 0,2041 (g3 : 0,2035 / 0,2038 / 0,2038). **dev +0,0002 [−0,0001 ; +0,0004] (n. s.) ; dev_uniform +0,0007 [+0,0002 ; +0,0011] (réel)**. Par scénario dev / dev_uniform : titre + 1 +0,0007 / +0,0002 ; 5 sans titre −0,0002 / +0,0015 ; 10 sans titre −0,0001 / +0,0011 ; titre + 10 +0,0002 / +0,0007 [+0,0001 ; +0,0012] ; 25 au hasard +0,0004 / +0,0005. Faiblement positif, du même ordre que scv. → génération 4 : première famille sans (lancée dès GEN4 READY), seconde famille avec les scores de rétroaction disponibles sur l'arbre à 1 000 (`s2_g4r`).

## Génération 4 (préparé, 04 h 30)

- Machine 2 : `s2_g4256a` / `s2_g4256b` attendent « GEN4 READY » (top 256 de p1d, v9h4 + denses ; 12 graines). Évaluation prête : `scripts/s2_g4eval.sh` (job machine 2 ; compose avec tb_v0, compare à f20 et à c_u_ens = run de s2_ens de 04 h 12, rapatriés du pivot).
- `dc/s2_map.py` : reporte des scores par ligne d'un arbre de candidats sur un autre par (qid, tid). Validé : s2_ens (machine 1) reporté sur les lignes à 1 000 candidats redonne exactement le même run (Δ = 0,0000). Mélange s2_ens_m1 + m_lgb_v9g4 (arbre 1 000) : −0,0002 à −0,0004 contre s2_ens seul.

## À FINALISER (04 h 12) — remplace celle de 03 h 27

**`preds/s2_ens/`** = moyenne des rangs dans la requête de **`s2_g3B` ×2, `s2_hA` ×1, `s2_ycA` ×1, `m_lgb_v9h3` ×1** (`scripts/s2_ens6.sh` ; les arbres sont déjà dedans) :
- `s2_g3B` = moyenne brute de 15 réseaux génération 3 : `s2_g3_s500..s511` (top 256 de p1c, v9h3 + s1_ens8, x_cknn_ens8_*, s1 individuels, 6 variantes cknn ; valid 0,2033-0,2043) et `s2_g3s_s500..s502` (idem + scv + s1_ens12 ; valid 0,2035-0,2043) ;
- `s2_hA` (12 réseaux génération 2) et `s2_ycA` (9 réseaux) : inchangés depuis 03 h 27.
Commande : `python -m dc.ens <run> --ver v8 --models s2_ens:1 --sets dev dev_uniform holdout test` puis `python -m dc.compose_run <out> <run> tb_v0 title_only --sets ...`.
Contre **f20** : dev **+0,0007 [+0,0005 ; +0,0010]** (0,2060), dev_uniform **+0,0007 [+0,0004 ; +0,0011]** (0,2150).
Variantes : sans arbres (g3B ×2 + hA + ycA) +0,0006 / +0,0006 ; m_lgb_v9h3 ×2 : +0,0006 / +0,0005.
scv + s1_ens12 en entrée (3 graines appariées) : dev +0,0001 (n. s.), dev_uniform +0,0005 [+0,0002 ; +0,0009] : effet faible, ces réseaux sont seulement ajoutés à la moyenne.

## (périmé) À FINALISER (03 h 27)

**`preds/s2_ens/`** = moyenne des rangs 1:1 de `s2_hA` (12 réseaux génération 2 : `s2_h_s300..s311`, valid 0,2029-0,2042) et `s2_ycA` (9 réseaux : `s2_yc_s0..s8`, valid 0,2027-0,2039) ; `scripts/s2_ens5.sh` (→ `s2_ens4.sh`).
Commande : `python -m dc.ens <run> --ver v8 --models s2_ens:1 --sets dev dev_uniform holdout test` puis `python -m dc.compose_run <out> <run> tb_v0 title_only --sets ...`.
Contre **f19** : dev **+0,0010 [+0,0007 ; +0,0014]** (0,2055), dev_uniform **+0,0012 [+0,0008 ; +0,0017]** (0,2145).
Variantes (dev / dev_uniform contre f19) : hA ×2 + ycA ×1 : +0,0011 / +0,0013 ; hA ×2 + ycA ×2 + m_lgb_v9h ×1 : +0,0011 / +0,0012 ; s2_ens ×2 + m_lgb_v9u : +0,0010 / +0,0010 ; + s2_y16 : +0,0009 / +0,0011. Toutes dans le bruit les unes des autres : je recommande la plus simple, s2_ens seul.

## Génération 3 (03 h 54, 5 réseaux g3 sur 12)

- `s2_g3_*` : top 256 de p1c, v9h3 + s1_ens8, x_cknn_ens8_*, s1 individuels, variantes cknn (`data/s2/k256_v9h3_g3`) ; valid 0,2035-0,2038 (1re passe p1c 0,2008).
- Contre **f20** (`scripts/s2_bl7.sh`) : g3A seul +0,0001 / +0,0000 (n. s.) ; g3A + hA + ycA : +0,0005 [+0,0004 ; +0,0007] / +0,0004 ; g3A ×2 + hA + ycA : +0,0005 / +0,0005 ; g3A + s2_ens : +0,0006 / +0,0004 ; **g3A ×2 + hA + ycA + m_lgb_v9h3 : +0,0008 [+0,0006 ; +0,0010] / +0,0005 [+0,0001 ; +0,0008]**. Gains petits mais réels ; livraison quand la flotte g3 sera complète (~04 h 15).
- Machine 2 : `s2_g4256a` (cuda:1, construit `k256_v9h4_g4k256`) et `s2_g4256b` (cuda:0) attendent « GEN4 READY » dans `/data/logs/gen4.log`, code copié dans `/data/t2/Deezer_Hack/data_challenge/dc/`.
- `s2_g3s` (cuda:0, machine 1) attend « SCV AVG DONE » : 3 graines g3 + scv + s1_ens12, comparaison appariée avec g3_s500..502.

## Autres mesures (03 h 40)

- Génération 2 (`s2_h_*`, top 256 de p1b, v9h + denses) : valid 0,2029-0,2042 (1re passe p1b : 0,2004 sur la même valid). Seule (3 réseaux) contre f19 : +0,0003 / +0,0007 ; avec ycA : voir « À FINALISER ».
- **Audio** (bloc `extra/au`, 10 colonnes, `S2_RAW=au`, `data/s2/k256_v9h_ha`) : 2 graines contre les mêmes graines/recettes sans audio : dev +0,0003 [−0,0000 ; +0,0006], dev_uniform +0,0002 [−0,0001 ; +0,0006] : **non significatif, non retenu**.
- En attente : `s2_g3` (cuda:1) et `s2_g3b` (cuda:0) attendent `p1c/lr` et `feats/v9h3` (génération 3), avec s1_ens8, x_cknn_ens8_* en plus des scores denses.

## (périmé) À FINALISER (03 h 12)

**`preds/s2_ens/` = moyenne des rangs 1:1 de `s2_hA` et `s2_ycA`** (`scripts/s2_ens4.sh`) :
- `s2_hA` = moyenne brute de `s2_h_s300`, `s2_h_s301`, `s2_h_s306` : génération 2, top 256 de **p1b/lr**, features **v9h** + s1_r1, r3, r5, r6, f0_1, g1_1 + x_cknn _n10/_last/_noid (vote, item), chacun brut + z dans la requête (`data/s2/k256_v9h_h`) ;
- `s2_ycA` = moyenne brute de `s2_yc_s0..s6` : top 256 de p1/lr, features v9w + s1_r1, s1_r3, x_cknn_vote/item + les 6 variantes cknn (`data/s2/k256_v9w_yc`).
Commande : `python -m dc.ens <run> --ver v8 --models s2_ens:1 --sets dev dev_uniform holdout test` puis `python -m dc.compose_run <out> <run> tb_v0 title_only --sets ...`.
Contre **f19** : dev **+0,0008 [+0,0005 ; +0,0012]** (0,2053), dev_uniform **+0,0010 [+0,0005 ; +0,0015]** (0,2143). Avec arbres `s2_ens:2 m_lgb_v9u:1` : +0,0008 / +0,0007 (pas mieux) ; `s2_hN:2 m_lgb_v9h:1` : +0,0005 / +0,0006.
Lecture : les deux générations de réseaux sont complémentaires (h seul +0,0003, yc seul +0,0002, les deux +0,0009) ; les arbres n'ajoutent plus rien. D'autres graines h (s302-305, s307-311) et yc (s7, s8) arrivent : nouvelle livraison si gain.

## (périmé) À FINALISER (02 h 01)

**`preds/s2_ens/` = moyenne brute de `s2_y_s0`, `s2_y_s1`, `s2_y_s2`** (réseaux sur `data/s2/k256_v9w_y` = features v9w + scores par ligne s1_r1, s1_r3, x_cknn_vote, x_cknn_item, chacun brut + z-score dans la requête ; `--emb --cross --layers 3 --d 192 --heads 6` ; graine 0 : 25 époques lr 5e-4, graine 1 : dropout 0,2 40 époques, graine 2 : lr 1e-3 25 époques).
Commande : `python -m dc.ens <run> --ver v8 --models s2_ens:2 m_lgb_v9y:1 --sets dev dev_uniform holdout test` puis `python -m dc.compose_run <out> <run> tb_v0 title_only --sets ...`.
Contre **f17w3** : dev **+0,0033 [+0,0029 ; +0,0037]** (0,2042), dev_uniform **+0,0024 [+0,0020 ; +0,0029]** (0,2131). Poids 3:1 : identique (+0,0033 / +0,0025) ; 1:1 : +0,0028 / +0,0022 ; réseaux seuls : +0,0032 / +0,0023 ; ajouter s2_w17 n'aide pas (+0,0030 / +0,0024).
Attention : s1_r1/s1_r3 viennent du pivot (`relay:/vol/out/aws/nn/`) copiés dans `data/nn/` de la machine 1 ; le CSV test exige ces scores pour test (présents).
Plus de graines y arrivent (s3-s14) : nouveau s2_ens dès qu'ils sont finis.

## (périmé) À FINALISER (01 h 52)

**`preds/s2_ens/` = `s2_w17`** = moyenne brute des 17 réseaux entraînés sur les features v9w (`s2_w_s0..s12, s14..s17`, top 256 de p1/lr, `--data k256_v9w --emb --cross --layers 3 --d 192 --heads 6`, recettes alternées : 25 époques lr 5e-4 / dropout 0,2 40 époques / lr 1e-3 25 époques).
Commande : `python -m dc.ens <run> --ver v8 --models s2_ens:1 m_lgb_v9y:1 --sets dev dev_uniform holdout test` puis `python -m dc.compose_run <out> <run> tb_v0 title_only --sets ...`.
Contre **f17w3** : dev **+0,0009 [+0,0006 ; +0,0012]**, dev_uniform **+0,0008 [+0,0005 ; +0,0011]** (job `s2_bl3`, revérifié par `s2_ens2`). Poids 2:1 (réseau:arbres) : +0,0008 / +0,0006 ; w17 ×2 + p19 + v9y ×2 : +0,0008 / +0,0007 ; réseaux seuls sans arbres : +0,0003 (n. s.).
Arrive ensuite : réseaux sur v9w + s1_r1, s1_r3, x_cknn_vote, x_cknn_item (`s2_y_*`, valid 0,2022 contre 0,2000 pour v9w : nettement mieux) ; je livrerai un nouveau `s2_ens` s'il bat celui-ci.

## Mesures après 01 h 10

| Heure | Modèle | (a) seul vs m9p | (b) + m_lgb_v9p vs m9p | (d) réseau ×2 + m_lgb_v9s (titre seul `tb_v0`) vs **f15w2** | Note |
|---|---|---|---|---|---|
| 01 h 15 | **`s2_w2`** = 2 graines (v2b) sur les features **v9w** (v9p + st + prf + tk, 227 colonnes après drapeaux) ; valid 0,2000 / 0,1992 | **dev +0,0029 [+0,0025 ; +0,0033] ; dev_uniform +0,0036 [+0,0031 ; +0,0042]** | dev +0,0022 ; dev_uniform +0,0026 | dev +0,0007 [+0,0004 ; +0,0010] ; dev_uniform +0,0000 [−0,0003 ; +0,0004] | les colonnes de contexte de liste en entrée aident nettement le réseau seul (2 graines v9w > 8 graines v9p) |

| 01 h 17 | mélanges contre f15w2 (`scripts/s2_bl2.sh`) ; `s2_p19` = moyenne brute des 19 réseaux v9p (v2b ×4, v3a, v3b, v3c, v4, v3a_s11..14, v4_s21..23, v3b_s31..34) | p19 seul : +0,0001 / +0,0001 (n. s.) ; w2 seul : +0,0008 [+0,0004 ; +0,0011] / +0,0003 (n. s.) | | p19 ×2 + v9s : +0,0002 / +0,0001 ; w2 ×2 + v9s : +0,0007 / +0,0000 ; w2 ×2 + m_lgb_v9w : +0,0008 / +0,0004 ; w2 ×2 + p19 + v9s : +0,0008 / +0,0005 ; **w2 ×1 + p19 ×1 (sans arbres) : +0,0010 [+0,0007 ; +0,0012] / +0,0008 [+0,0004 ; +0,0011]** | les arbres n'apportent plus rien au mélange de réseaux |
| 01 h 18 | **livré : `preds/s2_ens/` = moyenne des rangs dans la requête de s2_w2 ×1 et s2_p19 ×1** (`python -m dc.s2_avg s2_ens --rank s2_w2:1 s2_p19:1`) ; composé avec `tb_v0` | | | **contre f15w2 : dev 0,2006, +0,0009 [+0,0007 ; +0,0012] ; dev_uniform +0,0007 [+0,0004 ; +0,0011]** | **recette recommandée : s2_ens seul (poids m_lgb_v9s = 0)**, titre seul = tb_v0 |

| 01 h 25 | `s2_k500x2` : top 500 (toute la liste), v9p, 2 graines ; valid 0,1989 / 0,1988 | dev +0,0018 [+0,0013 ; +0,0022] ; dev_uniform +0,0027 | dev +0,0015 ; dev_uniform +0,0022 | contre f15w2 : −0,0001 / −0,0007 [−0,0010 ; −0,0004] | top 500 n'apporte rien par rapport au top 256 : abandonné |

| 01 h 21 | **réseau comme feature des arbres** : 5 réseaux par plis (v9p, recette v2b ; pli = indice mod 5) → `nn/s2nn` (logit standardisé dans la requête, hors échantillon sur rr_train, moyenne des 5 plis ailleurs) ; LightGBM v9s + s2nn (`m_lgb_v9x_s2nn`, `feats/v9x_s2nn`) | | | contre m_lgb_v9s : dev +0,0007 [+0,0004 ; +0,0010], dev_uniform +0,0015 [+0,0010 ; +0,0019] ; contre m9p : +0,0016 / +0,0026 | **moins bon que le mélange par rangs** (ens8 ×2 + v9s : +0,0023 / +0,0032 contre m9p) : l'empilement n'est pas la bonne voie |

Référence depuis 01 h 32 : **f16w2** (4 graines s2_v2b ×1 + m_lgb_v9w ×2, tb_v0 ; dev 0,2001, dev_uniform 0,2100). `s2_eval.sh` ajoute (f) réseau ×1 + m_lgb_v9w ×1 contre f16w2 et (g) réseau seul (tb_v0) contre f16w2.

| 01 h 50 | **`s2_y3`** = 3 graines sur v9w + s1_r1, s1_r3, x_cknn_vote, x_cknn_item (brut + z dans la requête ; `data/s2/k256_v9w_y`) ; valid 0,2022 / 0,2024 / 0,2026 | **dev +0,0066 [+0,0061 ; +0,0072] ; dev_uniform +0,0068 [+0,0061 ; +0,0076]** | dev +0,0050 ; dev_uniform +0,0051 | (g) seul, tb_v0, contre f16w2 : **+0,0041 [+0,0036 ; +0,0045] / +0,0030 [+0,0024 ; +0,0036]** ; (f) ×1 + m_lgb_v9w contre f16w2 : +0,0033 / +0,0023 | **saut net** : le réseau exploite beaucoup mieux les scores S1 et cknn que les arbres. Mélanges contre f17w3 en cours (`s2_bl4`), graines 3-14 en cours (`s2_ya`, `s2_yb`) |
| 01 h 52 | 17 graines v9w (`s2_w17`) | | | contre f17w3 : seul +0,0003 (n. s.) ; ×1 + m_lgb_v9y ×1 : +0,0009 [+0,0006 ; +0,0012] / +0,0008 | livré comme s2_ens provisoire |

| 02 h 10 | graines y : valid 0,2019 à 0,2029 (s3..s13) ; `s2_yv3` = y + vecteurs d'items cknn2 figés (`dc/s2_vec.py`, `--vec cknn2`) : valid 0,2023-0,2027, (a) +0,0064 / +0,0070 contre m9p (= y3) ; `s2_z_s0` (v9w + s1_ens, r1, r3, r5, r6, f0_1, g1_1 + cknn) : valid 0,2023 (= y) | | | | les vecteurs cknn2 et les scores S1 supplémentaires n'ajoutent rien de visible au réseau |
| 02 h 12 | **`s2_y16`** = moyenne de 16 réseaux y (y_s0-7, s9-13, yv_s0-2) contre **f19** | seul : −0,0001 / −0,0001 (n. s.) | | ×1 + m_lgb_v9u ×1 : +0,0000 / +0,0003 ; ×2 + v9u ×1 : +0,0003 [+0,0001 ; +0,0005] / +0,0002 (n. s.) ; ×2 + v9u ×3 : −0,0003 ; + v9y : −0,0002 | **saturation des graines** : 3 → 16 réseaux ne rapporte que +0,0003 ; pas de nouvelle livraison. Le levier restant est la génération 2 (p1b + v9h, job `s2_h` en attente de « GEN2 DONE ») et l'architecture (`s2_yl` : plus large / plus profond) |

| 02 h 30 | architecture sur y : `s2_yl_a` (4 couches d=256, lr 3e-4) valid 0,2017 ; `s2_yl_b` (6 couches d=128) 0,2023 | | | | ni plus large ni plus profond : la recette 3 couches d=192 reste la bonne |

| 02 h 56 | **`s2_yc3`** = y + 6 encodeurs par contraste de l'explorateur (x_cknn_vote/item _n10, _last, _noid ; `data/s2/k256_v9w_yc`), mêmes graines et recettes que y_s0..s2 ; valid 0,2032 / 0,2030 / 0,2035 (y : 0,2022 / 0,2024 / 0,2026) | | | contre `s2_y3` (seuls, tb_v0) : **dev +0,0004 [+0,0001 ; +0,0007] ; dev_uniform +0,0005 [+0,0001 ; +0,0009]** | les variantes cknn paient en entrée du réseau (pas dans les arbres) : gardées, ajoutées aussi à la génération 2 |

En attente (02 h 57) : `s2_hc` (cuda:1) et `s2_h2c` (cuda:0) attendent p1b + feats/v9h (gen2), entrées = v9h + s1 individuels + 6 variantes cknn ; `s2_ycb` (cuda:0) : graines 3-8 de yc.

(ancien) En attente : `s2_hb` (cuda:1) et `s2_h2b` (cuda:0) attendent `p1b/lr` et `feats/v9h` du job gen2 de l'orchestrateur, puis tenseurs `data/s2/k256_v9h_h` (top 256 de p1b, features v9h + s1_r1, r3, r5, r6, f0_1, g1_1) et 12 graines.

En cours (01 h 37) : graines v9w 2-19 (`s2_wb`, `s2_wc` sur cuda:1, `s2_wd` sur cuda:0) ; `s2_y2` (cuda:0) = v9w + scores par ligne s1_r1, s1_r3, x_cknn_vote, x_cknn_item (brut + z-score dans la requête), tenseurs `data/s2/k256_v9w_y`.

En cours (01 h 16) : 12 graines de plus sur v9w (`s2_wb`, `s2_wc`, cuda:1), top 500 (`s2_k500`, cuda:0), réseaux par plis + LightGBM avec le score du réseau en feature (`s2_oof`), mélanges contre f15w2 (`s2_bl2`).

## Incident (01 h 04)

- Un job `s2_w` a démarré avec l'ancien code (synchronisation pas encore faite) et a réécrit `data/s2/k256/` (contenu identique : mêmes features v9p, mêmes nœuds de quantiles) entre 00 h 03 et 00 h 05 UTC. Les réseaux qui ont lu ces fichiers pendant la réécriture (`s2_oof_f0`, `_f1`, `s2_v3a_s11..13`, `s2_v4_s21..22`, `s2_v3b_s31`) sont re-prédits depuis leurs poids (`dc/s2_repred.py`, job `s2_rp1`). Les valid rr_train sont normales. Tous les réseaux seront re-prédits avant la moyenne finale par précaution.

## Message de l'orchestrateur (1 h 02) pris en compte

- Référence à battre : `f15w2` (4 graines s2_v2b ×1 + m_lgb_v9s ×2, titre seul = `tb_v0`, dev 0,1996). `scripts/s2_eval.sh` mesure désormais (d) réseau ×2 + m_lgb_v9s, composé avec `tb_v0`, contre `f15w2`.
- Moyenne livrée sous `preds/s2_ens/` à chaque amélioration.
- (c) colonnes st en entrée : job `s2_w2` = réseau sur la matrice v9w (= v9p + st + prf + tk), tenseurs `data/s2/k256_v9w/`.

## Suite prévue (01 h 00)

- `s2_oof` : 5 réseaux par plis (pli = indice de requête mod 5, comme p1/lr) → `nn/s2nn/` (logit standardisé dans la requête, hors échantillon sur rr_train, NaN au-delà du top 256), puis LightGBM v9s + s2nn (22 threads) contre m_lgb_v9s. Si ça gagne plus que le mélange par rangs, c'est la voie à recommander à l'orchestrateur.

## Suite prévue (00 h 52)

- En cours : `s2_ba` (4 graines dropout 0,2 / 40 époques, cuda:0), `s2_bb` (3 graines de v4 avec nnp4, cuda:1), `s2_v3` (variantes lr, batch).
- Ensuite : moyenne de toutes les graines (`dc/s2_avg.py` → `preds/s2_ens/`), mélange avec m_lgb_v9s / m_lgb_v9p en donnant plus de poids au réseau.

## Suite prévue initiale

1. v0 → chiffres a/b.
2. v1 : + embeddings cf et attention croisée, 97 000 requêtes.
3. Passage à l'échelle (d, couches, graines) sur les deux GPU si le mélange gagne.
