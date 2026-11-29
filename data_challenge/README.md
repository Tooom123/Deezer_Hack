# Data Challenge Deezer × Unaite — équipe Deezcovery (continuation de playlists)

1. **Tâche** : 50 morceaux par playlist de test ; score = moyenne harmonique de NDCG@50 et Recall@50. **CSV retenu : `submissions/2026-11-29_f23_gen4a.csv`** (run `f23` : `dev` 0,2077, `holdout` 0,2127).
2. **Validation** : les playlists d'entraînement sont découpées en une base (865 000), `rr_train` (100 000 requêtes pour les re-rangeurs), `dev`, `dev_uniform`, `holdout` et `lock` (10 000 chacune, mêmes six scénarios que le test). Un gain est retenu si l'intervalle à 90 % du bootstrap apparié sur `dev` exclut 0, puis confirmé une seule fois sur `holdout` (`dc/harness.py`, `submissions/HOLDOUT.md`).
3. **Candidats** : les 500 puis les 1 000 meilleurs morceaux du voisinage de playlists (`dc/gen_knn.py`, deux arbres de candidats), décrits par 84 features (`dc/feats*.py`).
4. **Scoreurs appris sur la base seule** : transformer « début → suite » (`dc/nn_prefix.py`), 18 transformers hybrides moyennés (`dc/s1_prefix.py`), EASE (`dc/ease.py`), encodeurs de playlists par contraste (`explore/cknn2.py`), paires et titre conditionnel (`dc/pairx.py`).
5. **Empilement** : première passe LightGBM `lambdarank` hors échantillon en 5 plis, puis contexte de liste et rétroaction (`dc/stack_feats.py`, `dc/stack_prf.py`), refait sur quatre générations de scoreurs.
6. **Re-rangeur final** : réseaux par liste (transformer sur le top 256 de la première passe, `dc/s2_train.py`) : 36 réseaux sur trois générations dans l'arbre à 500 candidats, en moyenne de rangs avec un LightGBM de second passage, puis mélangés par positions de rang à 6 réseaux de l'arbre à 1 000 candidats (`dc/s2_map.py`, `dc/s2_mix.py`).
7. **« Titre seul »** (10 % du test) : re-rangeur LightGBM sur des candidats par titre (titre exact, mots, n-grammes, embeddings de phrase), `dc/s5_title3.py`, `dc/scout_title_emb.py`.
8. **Reproduire** : `bash scripts/reproduce_final.sh` donne l'ordre des étapes et leurs scripts ; `… final` puis `… csv` refont l'assemblage et le CSV validé. La chaîne complète demande deux machines à 2 GPU et une douzaine d'heures.
9. **Journal** : `submissions/LOG.md` liste chaque soumission et chaque expérience avec sa mesure, y compris ce qui n'a rien donné.
10. **Données** : rien du jeu Deezer n'est dans git ; les copies distantes sont supprimées après le hackathon.
