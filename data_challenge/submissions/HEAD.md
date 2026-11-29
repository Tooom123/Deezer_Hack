# Journal des soumissions

## À ton réveil (mis à jour le 29/11 à 11 h 15)

1. **À déposer tout de suite, dernier créneau** : `\\wsl.localhost\Ubuntu\home\wass\track2\Deezer_Hack\data_challenge\submissions\2026-11-29_f24Rx_refit.csv` — run `f24Rx`, `holdout` 0,2138 contre 0,2133 pour `f24` (+0,0004 [+0,0003 ; +0,0006], gain réel ; +0,0037 contre `f20`). Réseaux réentraînés sur `rr_train` + `dev` + `dev_uniform` (accord de 10 h 40), « titre seul » `tb_v3x`. CSV validé. Public attendu ≈ 0,213.
2. **En ligne** : `f24`, public 0,212 (NDCG 0,258 / rappel 0,181), 1er seul devant 12 (0,211). Fermeture à 12 h 00 : il ne reste qu'un dépôt.
3. **À épingler pour le classement final** : `f24Rx` une fois déposé (meilleur `holdout` : 0,2138), s'il s'affiche à 0,212 ou plus ; sinon `f24` (`holdout` 0,2133, public 0,212).

## Meilleur CSV à déposer

**`\\wsl.localhost\Ubuntu\home\wass\track2\Deezer_Hack\data_challenge\submissions\2026-11-29_f24Rx_refit.csv`** — run `f24Rx`, prêt depuis le 29/11 à 11 h 10. `holdout` 0,2138 : +0,0004 contre `f24`, +0,0037 contre `f20`. `dev` ne peut plus le juger (les réseaux l'ont vu à l'entraînement) ; `f24`, son équivalent non réentraîné, faisait 0,2082 sur `dev`.

Précédents, dans l'ordre : `2026-11-29_f24_aug.csv` (`dev` 0,2082, `holdout` 0,2133, **en ligne depuis 9 h 00 : public 0,212**), `2026-11-29_f26_seedvar.csv` et `2026-11-29_f25_mixw.csv` (variantes de qualité égale à `f24`, `holdout` 0,2133, non déposées), `2026-11-29_f23_gen4a.csv` (0,2077 / 0,2127), `2026-11-29_f22_tbv2.csv` (0,2067 / 0,2113), `2026-11-29_f21_s2gen3.csv` (0,2063 / 0,2109), `2026-11-29_f20_s2gen2.csv` (0,2053 / 0,2101, public 0,210), `2026-11-29_f19_s1s2.csv` (0,2044 / 0,2092, public 0,209), `2026-11-29_f17w3_cknn.csv` (0,2010 / 0,2065), `2026-11-29_f15w2_s2blend.csv` (0,1996 / 0,2052), `2026-11-29_f14c_stack.csv` (0,1984 / 0,2034), `2026-11-28_f13a_px.csv` (0,1973 / 0,2023).

Distance aux objectifs : 0,216 visé depuis 9 h 45 (0,30 dans la directive de 0 h), **0,212 atteint en public**, 1er seul au classement de 11 h 03 (12 à 0,211, Double track et theodoraTEAM à 0,210).

