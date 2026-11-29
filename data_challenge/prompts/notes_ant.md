# Notes de l'antagoniste (29/11, 10 h 00 – 10 h 25)

Aucun CSV ne bat `f24`. Rien n'a été ouvert sur `holdout`. Fichiers : `dc/ant_meta.py`, `tools/ant/*.sh`, machine 2 `preds/ant_*` (arbre à 1 000).

## Méta-modèle du dernier étage (`dc/ant_meta.py`) : mort
LightGBM résiduel (score initial = −k·log(1 + position dans `mx_c_b2`), les arbres n'apprennent qu'une correction), top 150 par requête,
4 plis sur `dev` + `dev_uniform` (15 000 requêtes d'entraînement par pli), mesures hors pli contre `mx_c_b2` (0,2077 / 0,2172 sur les lignes).

| Variante | `dev` Δ [IC 90 %] | `dev_uniform` Δ |
|---|---|---|
| `ant_m1` : 10 familles (position + score standardisé) + 151 colonnes v9h4, 31 feuilles, 50 arbres | −0,0003 [−0,0004 ; −0,0001] | −0,0004 [−0,0006 ; −0,0002] |
| idem, 400 arbres | −0,0006 [−0,0008 ; −0,0004] | −0,0006 [−0,0009 ; −0,0003] |
| `ant_a` : positions et scores seuls, 7 feuilles, k = 2, 25 arbres | −0,0001 [−0,0002 ; +0,0000] | −0,0001 [−0,0002 ; −0,0000] |
| `ant_b` : + v9h4, 7 feuilles, troncature 100, 25 arbres | −0,0001 | −0,0002 |
| `ant_c` : 30 réseaux individuels, 25 arbres | −0,0002 | −0,0003 |
| `ant_h1` : objectif sur mesure 0,34·ΔNDCG + 0,69·ΔRappel@50 lissé (GPU), 10 à 200 arbres | −0,0009 à −0,0012 | −0,0009 à −0,0013 |
| `ant_h2` : rappel seul | −0,0020 à −0,0050 | −0,0022 à −0,0064 |

Toutes les variantes perdent, et de plus en plus avec le nombre d'arbres : le mélange par positions est au plafond de ces scores.

## Décalage validation / test des features (constat, non corrigé)
`tools/ant/shift.py` : moyenne de chaque colonne v9h4 sur le top 50 de `mx_c_b2`, scénario « titre + 10 ».
58 colonnes sur 151 s'écartent de plus de 5 % entre `test` et `dev`, contre 16 entre `holdout` et `dev`.
Bloc préfixe : `pf_score` ×1,24 (médiane 0,0014 → 0,0029), `pf_before_w` ×1,29, `pf_bi1` ×1,51, `pf_n_half` ×1,29 ; `holdout`/`dev` = 1,00 à 1,05.
Comptages : `knn_score` ×1,15, `n_title_pl` ×1,20, `dup_n` ×1,21 (base `full` = +12 % de playlists).
Les modèles voient donc sur le test des valeurs qu'ils n'ont pas vues à l'entraînement. Effet sur le score non mesurable sans vérité ;
public − `holdout` = −0,001 pour `f24`, donc la perte, s'il y en a une, est petite. Correction possible (non faite, il faudrait tout
recalculer) : features de comptage divisées par la taille de la base, ou base `full` sous-échantillonnée à la taille de `val`.

## Simulation du décalage (10 h 20, `tools/ant/sim.py`, à la demande de l'orchestrateur) : pas de perte
Colonnes de `dev` gonflées du rapport test/dev par scénario (40 à 62 colonnes, rapport médian 1,10 à 1,13), arbres `m_lgb_v9h4` inchangés.
84 colonnes v8 : 0,2048 → 0,2050, Δ +0,0001 [+0,0000 ; +0,0003]. Toutes : +0,0001 [+0,0000 ; +0,0002]. Aucun scénario ne perd.
Inverse sur le test : recouvrement du top 50 avec l'original 0,985 / 0,984. Limite : gonflement uniforme, second passage seul.
Conclusion : le décalage ne coûte rien de mesurable dans les arbres. `f24` reste le finaliste.
