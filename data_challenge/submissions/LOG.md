# Journal des soumissions

## Meilleur CSV à déposer

**`\\wsl.localhost\Ubuntu\home\wass\track2\Deezer_Hack\data_challenge\submissions\2026-11-29_f15w2_s2blend.csv`** — run `f15w2`, prêt depuis le 29/11 à 1 h 00. `dev` 0,1996 et `holdout` 0,2052 (arbre à 100 000 requêtes) : +0,0012 et +0,0017 contre `f14c`, soit environ +0,0048 sur `dev` contre `f11`. Public attendu ≈ 0,205.

Précédents, dans l'ordre : `2026-11-29_f14c_stack.csv` (`dev` 0,1984, `holdout` 0,2034), `2026-11-28_f13a_px.csv` (0,1973 / 0,2023).

Distance à l'objectif de la directive de 0 h : 0,30 visé en public, 0,203 atteint (classement de 23 h 51), `f15w2` attendu vers 0,205, premier du classement à 0,206.

## Décisions en attente

- **Quel CSV a donné 0,203 en public** (`f12b` ou `f13a`) et à quelle heure : à me dire pour caler la référence et l'heure du prochain créneau.
- **Quotas AWS** : le rôle ne couvre que les familles G et P, et chaque `g7e.12xlarge` consomme les 48 vCPU du quota G Spot de sa région (us-east-1 et us-west-2, tous deux utilisés). Pas de « grosse machine CPU » possible avec ce rôle ; les deux machines actuelles ont 48 cœurs chacune. Une hausse du quota G Spot (ou l'accès à une famille CPU) permettrait d'en ajouter.
- **Embeddings audio (demandés à 0 h 58)** : ils ne sont que sur le portable (6,2 Go) et le lien montant du lieu plafonne à 0,3 Mo/s tout en coupant mon accès aux machines ; envoi arrêté à 1 h 07 (106 Mo passés). **Pour les utiliser, il faut les télécharger directement sur une machine AWS** : génère un code de téléchargement sur la plateforme (Mon équipe → Jeux de données, valable 3 h) et donne-le-moi, ou dis-moi de l'utiliser s'il est déjà dans `~/.dc_download_code` ; je lance alors `download-datasets.py --include-audio` sur la machine 1 (quelques minutes à son débit). Sans code, je continue sans audio. L'explorateur était arrivé à la même impasse.
- **GPU supplémentaire (demandé à 0 h 30)** : tentative de `p5.4xlarge` Spot (H100 80 Go, quota P, séparé du quota G déjà plein) à 0 h 45 dans toutes les zones de us-east-1 (a, b, c, d, f) et de us-west-2 (a, b, c, d) : `InsufficientInstanceCapacity` partout. Reste possible sans hausse de quota : une `g6e.2xlarge` à la demande (un L40S de 48 Go, 8 vCPU) par région ; je la lance si S1 ou S2 manquent de GPU (aujourd'hui les quatre GPU de 96 Go ne sont pas saturés en mémoire). Pour davantage : hausse du quota G Spot.
- **Étiquette `owner=deezcovery-hackathon`** : impossible à ajouter aux deux machines existantes (`ec2:CreateTags` refusé au rôle, `UnauthorizedOperation`). Elles portent `Project=wassim-hackathon` (exigé par le rôle) et `Name=wassim-hackathon` / `wassim-hackathon-2` ; je mettrai l'étiquette `owner` à la création des prochaines si le rôle l'accepte. Rien à faire sauf si tu veux qu'un administrateur les étiquette.
- **Modal** : plafonné à 30 € au total (consigne du 28/11 vers 23 h 10) ; je n'y garde que le relais (1 CPU) et le volume.

## Machines (toutes créées par l'orchestrateur, étiquette `Project=wassim-hackathon`)

| Machine | Type, région | Raison | Début | Arrêt |
|---|---|---|---|---|
| 1 — `i-091b4284d90f0881d` | `g7e.12xlarge` Spot (48 vCPU, 499 Go, 2 × 96 Go de VRAM), us-east-1b, environ 6,55 USD/h | arbre à 100 000 requêtes, features, re-rankers, EASE, scoreurs neuronaux | 28/11 21:31 | |
| 2 — `i-0215d2bd3581edcf4` | `g7e.12xlarge` Spot, us-west-2c, environ 5,7 USD/h | arbre à 1 000 candidats, second flux d'entraînements | 28/11 23:31 | |
| Modal | volume `deezcovery-dc`, relais `deezcovery-relay` (1 CPU) | pont de données entre le portable et les machines AWS | 28/11 19:00 | |

## Soumissions

| Date/heure | Modèle | Score local (NDCG@50 / Recall@50) | Score public | Commentaire |
|---|---|---|---|---|
| 28/11 12:45 — déposé | `2026-11-28_knn_v0.csv` : playlists voisines (Kelen), meilleur réglage par scénario, repli titre exact puis popularité ; `eda/knn_full.py` | 0,203 / 0,158 → score 0,178 (2 999 playlists) | **0,172** (NDCG 0,209 / Recall 0,147) | Validé par `validate_submission.py`. Sans les 128 contrôles. Prochain créneau : 13 h 45. |
| 28/11 13:45 — créneau passé | — | — | — | Aucun CSV ne remplit la règle 2 (harnais v2 en construction). Pas de sonde. |
| 28/11 14:45 — créneau passé | — | — | — | Re-ranker v1 en entraînement, pas encore comparé sur `dev`. Pas de sonde. |
| 28/11 15:00 — déposé, **public 0,186** (NDCG 0,226 / rappel 0,158) ; public − `dev` = +0,002, public − `holdout` = −0,002 : local et public concordent | `2026-11-28_f1_rerank_v1.csv` : run `f1` = re-ranker LightGBM `lambdarank` v1 (`data/models/lgb_lr_v1.txt`, 30 features `dc/feats.py`, top 500 de `knn_ref`, 14 267 requêtes de `rr_train`, 134 itérations) ; « titre seul » = référence (comptage du titre exact). Commit `5d1b14c`. | `dev` : **0,1836** (NDCG 0,2245 / rappel 0,1554) contre 0,1678 ; Δ = +0,0159, IC 90 % [+0,0149 ; +0,0168]. `dev_uniform` : 0,1921 contre 0,1749, Δ +0,0172 [+0,0161 ; +0,0183]. **`holdout`** (1re ouverture) : 0,1879 contre 0,1726, Δ +0,0153 [+0,0142 ; +0,0162], même signe ✔. Par scénario sur `dev` : titre + 1 +0,015 ; 5 sans titre +0,010 ; 10 sans titre +0,013 ; titre + 10 +0,017 ; 25 au hasard +0,039 ; titre seul 0. | | Validé par `validate_submission.py` (7 000 + 128 contrôles). Règles 1 à 3 remplies. Public attendu ≈ 0,172 + 0,015 ≈ 0,187 si l'écart local se transpose. |

## Expériences (sur `dev`, comparées par bootstrap apparié)

| Heure | Expérience | Contre | Δ `dev` [IC 90 %] | Δ `dev_uniform` | Verdict |
|---|---|---|---|---|---|
| 14:42 | `lgb_lr_v1` (lambdarank, 30 features, top 500 `knn_ref`) | `ref_v0` | +0,0158 [+0,0148 ; +0,0167] | +0,0170 | gain réel ; « titre seul » −0,001 → on y garde la référence (`f1`) |
| 15:00 | `lgb_bin_v1` (objectif `binary`, mêmes features) | `lgb_lr_v1` | −0,0014 [−0,0019 ; −0,0008] | −0,0012 | perte réelle : on garde `lambdarank` |
| 15:10 | `lgb_lr_v1b` (tout `rr_train` : 25 637 requêtes d'entraînement au lieu de 14 267) | `lgb_lr_v1` | +0,0006 [+0,0003 ; +0,0010] | +0,0007 | petit gain réel |
| 15:20 | `lgb_lr_v2` (features v2 : + 9 colonnes) | `lgb_lr_v1b` | +0,0018 [+0,0014 ; +0,0022] | +0,0021 | gain réel → finaliste `f2` |
| 15:33 | `lgb_lr_v2c800` (top 800 au lieu de 500 ; 12 933 requêtes d'entraînement faute de RAM) | `lgb_lr_v2` | −0,0008 [−0,0012 ; −0,0004] | −0,0004 (n. s.) | perte ; confondu avec la taille d'entraînement → à refaire seulement sur une machine à grosse RAM |
| 15:58 | `lgb_lr_v2h` (lr 0,05, 255 feuilles, min 100, troncature 120 ; 407 itérations) | `lgb_lr_v2` | +0,0006 [+0,0002 ; +0,0009] | | petit gain réel |
| 16:15 | `ens_lgb2` = moyenne des rangs `lgb_lr_v2` + `lgb_lr_v2h` | `lgb_lr_v2h` | +0,0002 [−0,0000 ; +0,0004] | +0,0001 | n. s. : deux LightGBM trop semblables |
| 16:21 | générateur `knn_next` (voisines, morceaux **après** le dernier visible retrouvé, décroissance τ = 20) : plafond réel @500 de l'union avec `knn_ref` | `knn_ref` seul | 0,3676 contre 0,3483 (+0,019) ; @50 0,162 contre 0,142 | | **corrigé à 16:30** : l'écart vient surtout du nombre de candidats (union des deux top 500 = 648 par requête). À taille égale, union 400 + 400 (521 candidats) : 0,3470 contre 0,3483 pour `knn_ref` @500. `knn_next` n'apporte pas de nouveaux candidats ; seulement testé comme feature (v3) |
| 18:34 | lgb_lr_v7 (v6 + score FAISS cf de Devin + second voisinage K1000) | lgb_lr_v6 | +0,0003 [−0,0001 ; +0,0006] | +0,0004 | n. s., écarté |
| 18:50 | lgb_lr_v8 (v6 + co-occurrences morceau-à-morceau) | lgb_lr_v6 | +0,0012 [+0,0008 ; +0,0016] | +0,0015 | gain réel |
| 17:25 | « titre seul » : 8 variantes (titre normalisé, favoris, longueur, position ; dc/title_var.py) | comptage brut | au mieux +0,001 (n. s.) | | on garde le comptage brut |
| 15:36 | « titre seul » : comptage / freq^β, β ∈ [−0,3 ; 0,5] (`dc/title_beta.py`) | β = 0 | β = 0 est le meilleur sur `dev` et `dev_uniform` | | on garde le comptage brut |

### Expériences du soir (arbre à 100 000 requêtes, `dev`, mêmes réglages LightGBM `lambdarank` ; machines AWS)

| Heure | Expérience | Contre | Δ `dev` [IC 90 %] | Verdict |
|---|---|---|---|---|
| 22:25 | v9 = v8 + scoreur neuronal `nnp1` (score, rang, écart) | v8 | +0,0015 [+0,0010 ; +0,0019] | gain réel |
| 22:38 | v9a = v9 + EASE λ 3 000 et 300 | v8 | +0,0017 [+0,0013 ; +0,0021] | EASE : +0,0002 seulement |
| 22:30 | candidats propres d'EASE dans l'union, à taille égale | voisinage seul | −0,0001 à −0,0035 de plafond | aucun candidat nouveau |
| 22:46 | morceaux visibles inconnus retirés (comme le test) ou gardés (comme `dev`) | | 0,0000 [−0,0002 ; +0,0002] | pas d'écart `dev`/`test` à corriger |
| 23:00 | score rééchelonné et z-score par requête (v9z) | v9a | +0,0000 [−0,0003 ; +0,0003] | mort |
| 23:11 | **bloc `px`** : P(candidat \| visible) + titre conditionnel (v9p) | v9a | **+0,0011 [+0,0007 ; +0,0014]** | gain réel → `f13a` |
| 23:22 | objectif `binary` | v9p `lambdarank` | −0,0018 (`dev_uniform`) | perte |
| 23:26 | top 300 au lieu de 500 | v9p top 500 | −0,0026 [−0,0030 ; −0,0023] | perte : plus de candidats aide → top 1 000 en test |
| 23:33 | un modèle par scénario | v9p modèle unique | −0,0009 [−0,0012 ; −0,0005] | perte |
| 23:44 | bloc `px2` (candidat après le visible, poids longueur et favoris, titre à jetons triés) (v9q) | v9p | −0,0004 [−0,0007 ; −0,0000] | mort |
| 00:10 | « titre seul » : générateur à repli par mots du titre de l'explorateur (`dc/gen_title_backoff.py`, run `tb_v0`) à la place du comptage exact | `f13a` | +0,0003 [+0,0001 ; +0,0004] au global ; +0,0025 [+0,0012 ; +0,0043] sur le scénario | gain réel, petit → dans le prochain finaliste |
| 00:46 | **second passage** : bloc `st` (contexte de liste sur la première passe v9p hors échantillon en 5 plis ; v9s) | v9p (`m9p`) | **+0,0009 [+0,0007 ; +0,0012]** ; `dev_uniform` +0,0012 | gain réel, bien en dessous des +0,0029 du banc de l'explorateur (sa seconde passe y était entraînée sur autant de requêtes que la première) → `f14c` |
| 00:45 | bloc `tk` (mots du titre) seul (v9t) | v9p | −0,0003 [−0,0006 ; +0,0001] ; `dev_uniform` +0,0003 n. s. | mort par-dessus le titre conditionnel de `px` |
| 00:59 | cumul du second passage : v9w = v9p + `st` + rétroaction `prf` + `tk` (`m_lgb_v9w`) | v9p ; v9s | +0,0016 [+0,0013 ; +0,0020] contre v9p ; **+0,0007 [+0,0004 ; +0,0010] contre v9s** | gain réel → meilleur modèle à arbres |
| 00:59 | second passage entraîné sur le top 200 de la première passe, ordre gardé au-delà (demande de la directive) | v9w sur les 500 lignes | +0,0001 [−0,0002 ; +0,0003] ; `dev_uniform` −0,0004 [−0,0008 ; −0,0001] | pas mieux : on garde les 500 lignes |
| 01:10 | réseau S2 (4 graines) + `m_lgb_v9w` ×2 (`f16w2`) | `f15w2` | +0,0004 [+0,0003 ; +0,0006] ; `dev_uniform` +0,0005 | petit gain réel, `dev` 0,2001 ; gardé comme base du prochain finaliste (avec plus de graines de S2) |
| 01:12 | **S3 — top 1 000 candidats** au lieu de 500 (arbre `/data/t2` de la machine 2, mêmes features v9k, même réglage ; `scripts/aws2_k1000.sh`) | top 500 dans le même arbre | **+0,0008 [+0,0004 ; +0,0012]** ; `dev_uniform` +0,0012 [+0,0007 ; +0,0017] | gain réel → chaîne complète relancée dans cet arbre (`scripts/aws2_k1000b.sh` : première passe hors échantillon, `st`, `prf`, second passage), fin vers 3 h |
| 01:07 | embeddings audio : envoi depuis le portable par le relais | | 0,3 Mo/s réels (6 h pour 6,2 Go) et l'accès SSM aux machines coupe pendant l'envoi | arrêté ; voir « Décisions en attente » |
| | transformer avec le titre en entrée (`nnp5t`) | `nnp1` | n'apprend pas (perte 10,5) | abandonné |
| | `nnp2`, `nnp3`, `nnp4` (grand vocabulaire ou plan long à lr 1e-3) | `nnp1` | divergent après 45 000 à 60 000 pas | meilleur état gardé désormais (`nnp6`) |

## Organisation depuis 14 h 40

- Code poussé sur `origin/data-challenge` (accord donné le 28/11 vers 14 h 35). Quatre sessions Devin en mode Ultra codent les chantiers (transitions, titre, FAISS + préfixes, re-ranker v2) sur des **données synthétiques** (`dc/synth.py`) : aucune donnée Deezer ne quitte le portable (choix de l'équipe). Brief commun : `prompts/devin_brief.md`. Chaque session ouvre une PR vers `data-challenge` ; l'orchestrateur relit, fusionne, lance sur les vraies données et renote.
- GPU : aucun disponible. Portable AMD RX 6500M (pas de CUDA) ; la clé AWS `murmell-gpu-compute` n'a ni `ec2:RunInstances` ni `ec2:StartInstances` (vérifié à blanc, toutes régions et types testés) ; VM Devin sans GPU.
| 28/11 16:00 — déposé, **public 0,189** (NDCG 0,229 / rappel 0,161), 1er ; public − `dev` = +0,003, cohérent avec `f1` | `2026-11-28_f2_rerank_v2.csv` : run `f2` = re-ranker LightGBM `lambdarank` v2 (`data/models/lgb_lr_v2.txt`, 39 features = v1 + `dc/feats2.py` : transitions depuis les derniers visibles, position habituelle, masse d'artiste et d'album ; 25 637 requêtes de `rr_train`, 222 itérations) ; « titre seul » = référence. Commit `cf8095f`. | `dev` : **0,1861** (NDCG 0,2277 / rappel 0,1574) ; contre `f1` (meilleure soumission, rejouée) Δ +0,0025 [+0,0020 ; +0,0029]. `dev_uniform` Δ +0,0028 [+0,0023 ; +0,0033]. **`holdout`** (ouverture n° 2, `f2` contre `f1`) : 0,1906 contre 0,1879, Δ +0,0027 [+0,0023 ; +0,0032], même signe ✔. Tous les scénarios ≥ 0. | | Validé par `validate_submission.py`. Public attendu ≈ 0,188 à 0,189. |
| 28/11 17:00 — **à déposer à l'ouverture** | `2026-11-28_f3b_blend_v3.csv` : run `f3b` = moyenne des rangs de `lgb_lr_v3` (42 features = v2 + score/rang/relatif de `knn_next`) et `lgb_lr_v2h` ; « titre seul » = référence. Commit `ce8c1b4` (+ scripts `f3_candidates.sh`). | `dev` : **0,1880** ; contre `f2` (soumis, rejoué) Δ +0,0019 [+0,0016 ; +0,0023] ; `dev_uniform` +0,0015 [+0,0011 ; +0,0019]. **`holdout`** (ouverture n° 3, `f3b` contre `f2`) : 0,1921 contre 0,1906, Δ +0,0015 [+0,0012 ; +0,0019], même signe ✔. Alternative écartée : `f3a` (v3 seul) +0,0013. | | Validé par `validate_submission.py`. Public attendu ≈ 0,190 à 0,191. |
| 28/11 17:02 — `f3b` déposé, **public 0,191** (NDCG 0,231 / rappel 0,162) ; Double track à 0,199 | | | | |
| 28/11 18:02 — **à déposer à l'ouverture** | `2026-11-28_f5a_rerank_v5.csv` : run `f5a` = `lgb_lr_v5` (57 features = v4 [v3 + score/rang du générateur `prefix` de Devin] + `dc/feats5.py` : quasi-doublons, transitions normalisées, cosinus avec les 3 derniers visibles ; 290 itérations) ; « titre seul » = référence. | `dev` : **0,1919** ; contre `f3b` (soumis, rejoué) Δ +0,0038 [+0,0031 ; +0,0045] ; `dev_uniform` +0,0041. **`holdout`** (ouverture n° 4, `f5a` contre `f3b`) : 0,1972 contre 0,1921, Δ +0,0051 [+0,0044 ; +0,0059] ✔. Écarté : `f5b` (v5×2 + v3 + v2h) +0,0025 seulement. | | Validé. Public attendu ≈ 0,195. |
| 28/11 18:04 — `f5a` déposé, **public 0,195** (NDCG 0,237 / rappel 0,166), 2ᵉ derrière Double track 0,199 ; public − `dev` = +0,003, constant depuis `f1` | | | | |
| 28/11 19:04 — **à déposer à l'ouverture** | 2026-11-28_f8b_blend_v8.csv : run 8b = moyenne des rangs lgb_lr_v8 ×2 (84 features = v6 + co-occurrences morceau-à-morceau dc/feats8.py) + lgb_lr_v6 + lgb_lr_v5 ; « titre seul » = référence. Remplace 6b (v6 + v5 ; dev 0,1933, holdout ouverture n° 5 : +0,0010), prêt mais jamais soumis. | dev : **0,1944** ; contre 5a (soumis, rejoué) Δ +0,0025 [+0,0021 ; +0,0028] ; dev_uniform +0,0025. **holdout** (ouverture n° 6) : 0,1993 contre 0,1972, Δ +0,0021 [+0,0017 ; +0,0024] ✔. | | Validé. Public attendu ≈ 0,197–0,198. |
| 28/11 vers 19:04 — `f8b` déposé, **public 0,198** (NDCG 0,241 / rappel 0,168), 3ᵉ ; public − `dev` = +0,004. Ligne écrite à 19 h 45 d'après le classement public (heure exacte du dépôt non notée, WSL a redémarré à 19 h 38). | | | | |
| 28/11 20:04 — **à déposer à l'ouverture** | `2026-11-28_f9_blend.csv` : run `f9` = moyenne des rangs `lgb_lr_v8` ×2 + `lgb_lr_v8h` ×2 (v8, lr 0,05, 255 feuilles) + `lgb_lr_v7` + `lgb_lr_v6` + `lgb_lr_v5` ; « titre seul » = référence. Commit `9dd7d5e`. | `dev` : **0,1950** ; contre `f8b` (soumis, rejoué) Δ +0,0006 [+0,0004 ; +0,0008] ; `dev_uniform` +0,0006 [+0,0003 ; +0,0008]. **`holdout`** (ouverture n° 7, recalculée à 19 h 44 sans nouveau choix) : 0,1998 contre 0,1993, Δ +0,0005 [+0,0003 ; +0,0007] ✔. Gain réel mais petit (sous le seuil de 0,003 de la règle 3) : soumis au titre de « aucun créneau à vide si un gain validé existe ». | | Validé par `validate_submission.py` (7 000 + 128 contrôles). Public attendu ≈ 0,198 à 0,199. |
| 28/11 vers 20:00 — `f9` déposé, **public 0,199** (score rapporté par l'équipe ; NDCG et rappel non relevés, le classement public affichait encore 0,198 à 20 h 01) ; public − `dev` = +0,004, comme `f8b`. Prochain créneau vers 21 h 00. | | | | |
| 28/11 21:10 — **à déposer tout de suite** (créneau ouvert depuis 20 h 06, laissé vide en attendant Modal) | `2026-11-28_f10_modal_v8b.csv` : run `f10` = `m_lgb_v8b` seul = LightGBM `lambdarank` v8 (84 features) entraîné sur Modal avec `rr_train` porté à 100 000 playlists (92 054 requêtes utiles, 45,4 M de lignes ; lr 0,08, 127 feuilles, 397 itérations, NDCG@50 de validation 0,3547), puis **prédit en local** sur les features v8 du portable (`scripts/m8_local.sh`, `scripts/f10_final.sh`) ; « titre seul » = référence. Les 70 000 playlists ajoutées sont disjointes de `dev`, `holdout`, `lock` (`dc/split_more.py`). | `dev` : **0,1965** (NDCG 0,2405 / rappel 0,1662) ; contre `f9` (soumis, rejoué) Δ +0,0016 [+0,0012 ; +0,0019] ; `dev_uniform` +0,0016 [+0,0011 ; +0,0021]. **`holdout`** (ouverture n° 8) : 0,2017 contre 0,1998, Δ +0,0018 [+0,0015 ; +0,0022] ✔. Écartés : mélanges avec les modèles locaux (`f10a` +0,0010, `f10b` +0,0014) : le modèle Modal seul est meilleur. | | Validé par `validate_submission.py` (7 000 + 128 contrôles). Public attendu ≈ 0,200 à 0,201. **Remplacé par `f11` avant dépôt, jamais soumis.** |
| 28/11 21:14 — **à déposer tout de suite** | `2026-11-28_f11_modal_blend.csv` : run `f11` = moyenne des rangs `m_lgb_v8` (lr 0,05, 255 feuilles, 401 itérations, validation 0,3564) + `m_lgb_v8b`, les deux entraînés sur Modal (`rr_train` 100 000) et prédits en local ; « titre seul » = référence (`scripts/f11_final.sh`). | `dev` : **0,1969** (NDCG 0,2410 / rappel 0,1665) ; contre `f9` (soumis, rejoué) Δ +0,0019 [+0,0016 ; +0,0023] ; `dev_uniform` +0,0020 [+0,0015 ; +0,0024]. **`holdout`** (ouverture n° 9) : 0,2020 contre 0,1998, Δ +0,0022 [+0,0018 ; +0,0025] ✔. `m_lgb_v8` seul : +0,0018 sur `dev`. | | Validé par `validate_submission.py`. Public attendu ≈ 0,201. |
| 28/11 vers 21:20 — `f11` déposé, **public 0,200** (score rapporté par l'équipe à 22 h 37 ; NDCG et rappel non relevés) ; public − `dev` = +0,003, constant. Créneau de 22 h 15 passé sans dépôt (rien de validé au-dessus de `f11`). | | | | |
| 28/11 22:45 — **à déposer tout de suite** (créneau ouvert depuis environ 22 h 20) | `2026-11-28_f12_f12b.csv` : run `f12b` = moyenne des rangs `m_lgb_v9a` ×2 + `m_lgb_v8` + `m_lgb_v8b`. `m_lgb_v9a` = LightGBM `lambdarank` sur les features **v9a** = v8 + score, rang et écart du scoreur neuronal `nnp1` (`dc/nn_prefix.py` : transformer « début de playlist → morceaux suivants », entraîné 35 min sur le GPU de Modal, base `val` seule) + EASE λ 3 000 et λ 300 (`dc/ease.py`, 70 000 morceaux, GPU AWS) ; 289 itérations, NDCG@50 de validation 0,3598 contre 0,3547 pour le même réglage sur v8. Tout est produit dans l'arbre à 100 000 requêtes copié sur la machine AWS (`scripts/aws_v9a.sh`, `aws_p1.sh`) ; runs rapatriés et notés ici (`scripts/f12_final.sh`). « Titre seul » = référence. | Référence `f11t` = le `f11` soumis reconstruit dans le même arbre (**sur le test, identique à `f11` : mêmes 50 morceaux et même ordre pour 100 % des playlists** ; sur `dev` il vaut 0,1948 et non 0,1969 car la base `val` de cet arbre a 70 000 playlists de moins). `dev` : **0,1965** contre 0,1948, Δ +0,0017 [+0,0014 ; +0,0019] ; `dev_uniform` +0,0015 [+0,0011 ; +0,0018]. **`holdout`** (ouverture n° 10) : 0,2017 contre 0,2001, Δ +0,0016 [+0,0013 ; +0,0019] ✔. Tous les scénarios ≥ 0 ; « 25 au hasard » +0,004. `m9a` seul : +0,0013. Gain réel mais sous le seuil de 0,003. | | Validé par `validate_submission.py` (7 000 + 128 contrôles). Public attendu ≈ 0,201 à 0,202. |
| 28/11 23:16 — **à déposer au prochain créneau ; remplace `f12b` s'il n'a pas été déposé** | `2026-11-28_f13a_px.csv` : run `f13a` = moyenne des rangs `m_lgb_v9p` ×3 + `m_lgb_v9a` + `m_lgb_v8` + `m_lgb_v8b`. `m_lgb_v9p` = LightGBM `lambdarank` sur **v9p** = v9a + bloc `px` (`dc/pairx.py`, 9 colonnes) : P(candidat \| morceau visible) max, moyenne et nombre de visibles co-apparaissant au moins 2 fois, sur tous les visibles et sur les 3 derniers ; **titre conditionnel** = parmi les playlists de même titre exact qui partagent au moins un morceau visible, nombre et part qui contiennent le candidat, et leur effectif (part moyenne 0,15 sur les masqués contre 0,05 sur les autres). 504 itérations, validation 0,3633 (v9a : 0,3598 ; v8 : 0,3547). Arbre AWS, `scripts/aws_px.sh`, `aws_f13.sh`, `f13_final.sh`. « Titre seul » = référence. | Contre `f11t` (= `f11` soumis, même arbre) : `dev` **0,1973** contre 0,1948, Δ +0,0024 [+0,0021 ; +0,0028] ; `dev_uniform` +0,0025 [+0,0021 ; +0,0029]. **`holdout`** (ouverture n° 11) : 0,2023 contre 0,2001, Δ +0,0022 [+0,0019 ; +0,0025] ✔. Tous les scénarios ≥ 0 (« 25 au hasard » +0,005 ; titre + 10 +0,0025). Contre `f12b` : `dev` +0,0007 [+0,0005 ; +0,0010]. `m9p` seul contre `m9a` : +0,0011 [+0,0007 ; +0,0014]. | | Validé par `validate_submission.py`. Public attendu ≈ 0,202 à 0,203. |
| 28/11 entre 22:45 et 23:50 — dépôt de `f12b` ou de `f13a` par l'équipe (à confirmer), **public 0,203** (NDCG 0,246 / rappel 0,172) lu au classement à 23 h 51. | | | | |
| 29/11 00:49 — **à déposer au prochain créneau** | `2026-11-29_f14c_stack.csv` : run `f14c` = **second passage** `m_lgb_v9s` (LightGBM `lambdarank` sur v9s = v9p + bloc `st` de 27 colonnes de contexte de liste, `dc/stack_feats.py` : score de première passe standardisé dans la requête, rang, précision au rang, groupes artiste / album / œuvre, écart au 50ᵉ, cohérence d'embedding ; première passe = `m_lgb_v9p`, hors échantillon en 5 plis par requête sur `rr_train`, 500 itérations contre 504 pour le modèle complet) ; sur « titre seul », générateur à repli par mots du titre (`dc/gen_title_backoff.py`, run `tb_v0`) à la place du comptage exact. Scripts : `scripts/aws_oof.sh`, `aws_stack.sh`, `aws_tb.sh`, `aws_f14.sh`, `f14_final.sh`. | Contre `f13a` : `dev` **0,1984** contre 0,1973, Δ +0,0012 [+0,0008 ; +0,0015] ; `dev_uniform` +0,0013 [+0,0008 ; +0,0018]. **`holdout`** (ouverture n° 12) : 0,2034 contre 0,2023, Δ +0,0011 [+0,0007 ; +0,0015] ✔. Scénarios : titre seul +0,0025, titre + 1 +0,0026, 25 au hasard +0,0017, titre + 10 +0,0009, les autres ≈ 0. Écartés : mélanges avec les modèles de première passe (`f14a` +0,0010, `f14b` +0,0011). | | Validé par `validate_submission.py` (7 000 + 128 contrôles). Public attendu ≈ 0,204. |
| 29/11 01:00 — **à déposer au prochain créneau (remplace `f14c`)** | `2026-11-29_f15w2_s2blend.csv` : run `f15w2` = moyenne des rangs de **4 graines du re-ranker neuronal par liste** `s2_v2b` (piste S2, sous-agent : `dc/s2_prep.py`, `dc/s2_train.py` ; transformer à 3 couches, d = 192, auto-attention entre les 256 premiers candidats de la première passe, attention croisée vers les morceaux visibles, embedding collaboratif du candidat, features v9p en quantiles, perte softmax par liste, 25 époques en 3 min sur un GPU ; au-delà du top 256, ordre de la première passe) ×1 chacune, et du **second passage** à arbres `m_lgb_v9s` ×2 ; « titre seul » = repli par mots du titre (`tb_v0`). Scripts : `scripts/aws_f15.sh`, `finalist.sh`. | Contre `f14c` : `dev` **0,1996** contre 0,1984, Δ +0,0012 [+0,0009 ; +0,0015] ; `dev_uniform` +0,0022 [+0,0017 ; +0,0026]. **`holdout`** (ouverture n° 13) : 0,2052 contre 0,2034, Δ +0,0017 [+0,0014 ; +0,0021] ✔. Tous les scénarios ≥ 0. Autres poids : arbres ×4 +0,0011, ×8 +0,0008, réseau seul +0,0009 (`dev_uniform` +0,0019). Le réseau moyenné sur 4 graines bat LightGBM v9p seul de +0,0018 sur `dev`. | | Validé par `validate_submission.py`. Public attendu ≈ 0,205. |

## Référence à battre (règle 1)

Recette du CSV de 12 h 45, rejouée à l'identique par le harnais v2 (`dc.gen_knn ref` → `dc.make_run ref_v0 knn_ref` → `dc.harness score ref_v0`). Réglage par scénario retrouvé en rejouant la grille d'origine (`data/logs/ref_grid_replay.log`, 0,1780 sur les 2 999 playlists, identique au journal) : titre seul → comptage du titre exact ; titre + 1 → K 3 000, α 2, titre 0,07 ; 5 sans titre → K 300, α 1 ; 10 sans titre → K 3 000, α 2 ; titre + 10 → K 3 000, α 2, poids de position 1 ; titre + 25 au hasard → K 1 000, α 2.

Base `val` : train moins les 65 000 playlists de validation (rr_train 30 000, dev 10 000, dev_uniform 10 000, holdout 10 000, lock 5 000). 10 000 playlists par tirage, proportions exactes du test.

| Run `ref_v0` | Score | NDCG@50 | Recall@50 | Titre seul | Titre + 1 | 5 sans titre | 10 sans titre | Titre + 10 | Titre + 25 hasard |
|---|---|---|---|---|---|---|---|---|---|
| `dev` (au moins 10 masqués) — **tirage principal** | **0,1678** | 0,2041 | 0,1424 | 0,0993 | 0,1492 | 0,1770 | 0,1672 | 0,1644 | 0,2647 |
| `dev_uniform` | 0,1749 | 0,1992 | 0,1559 | 0,1040 | 0,1620 | 0,1667 | 0,1764 | 0,1738 | 0,2725 |
| Public (28/11 12:45) | 0,172 | 0,209 | 0,147 | | | | | | |

Écart public − `dev` filtré : +0,004 (NDCG +0,005, rappel +0,005). La base `val` a 6,5 % de playlists en moins que la base complète, ce qui va dans ce sens.

### Plafond réel du re-ranking sur `dev` (rappel@50 d'un classement parfait des N premiers candidats)

| Générateur | Scénario | @50 (actuel) | @300 | @500 | @1 000 |
|---|---|---|---|---|---|
| `knn_ref` | Titre seul | 0,083 | 0,183 | 0,214 | 0,254 |
| `knn_ref` | Titre + 1 | 0,125 | 0,262 | 0,304 | 0,359 |
| `knn_ref` | 5 sans titre | 0,150 | 0,310 | 0,357 | 0,412 |
| `knn_ref` | 10 sans titre | 0,144 | 0,310 | 0,361 | 0,428 |
| `knn_ref` | Titre + 10 | 0,141 | 0,304 | 0,355 | 0,421 |
| `knn_ref` | Titre + 25 hasard | 0,222 | 0,419 | 0,472 | 0,530 |
| `knn_ref` | **Tous** | **0,142** | 0,300 | **0,348** | 0,409 |

## Classement public

- 28/11 23:51 : 12 0,206 (NDCG 0,249 / rappel 0,176) ; Double track 0,206 ; **Deezcovery 0,203 (0,246 / 0,172), 3ᵉ** ; theodoraTEAM 0,202 ; chopin42 0,197 ; ABAPE_RECO 0,195 ; Kira 0,195. Notre 0,203 vient d'un dépôt fait entre 22 h 45 et 23 h 50 (`f12b` ou `f13a`, à confirmer par l'équipe).
- 28/11 20:01 : 12 0,206 ; **Double track 0,204** (NDCG 0,246 / rappel 0,174, +0,005 en une heure) ; Deezcovery 0,198 affiché (0,199 après `f9`) ; theodoraTEAM 0,196 ; chopin42 0,193 ; ABAPE_RECO 0,192.
- 28/11 19:43 : 12 0,206 (NDCG 0,248 / rappel 0,175) ; Double track 0,199 ; **Deezcovery 0,198 (3ᵉ)** ; theodoraTEAM 0,196 ; chopin42 0,193 ; ABAPE_RECO 0,192 ; 7okkathon 0,189 ; Kira 0,182. Écart au 1er : 0,008, hors de portée d'un simple mélange de LightGBM → il faut le pipeline Modal (rr_train à 100 000) ou de nouveaux candidats.
- 28/11 15:02 : **Deezcovery 0,186 (1er)** ; 7okkathon 0,184 ; theodoraTEAM 0,184 ; ABAPE_RECO 0,181 ; Double track 0,176 ; chopin42 0,173. Prochain créneau : 16 h 00.
- 28/11 13:36 : theodoraTEAM 0,180 (NDCG 0,217 / rappel 0,154) ; 7okkathon 0,172 (0,209 / 0,147) ; Deezcovery 0,172 (0,209 / 0,147) ; baseline 0,036. **Nous ne sommes plus premiers.**

## Ouvertures de `holdout` et `lock`

Voir `HOLDOUT.md` (écrit automatiquement par le harnais à chaque ouverture).
