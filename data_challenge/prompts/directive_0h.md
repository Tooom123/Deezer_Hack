# Directive — objectif 0,30 (dimanche 00 h)

Enregistre ce message tel quel dans `data_challenge/prompts/directive_0h.md`, et ajoute dans « Mises à jour » de master.md une ligne datée qui en fait la directive en vigueur. Relis-le à chaque boucle. Il remplace le plan horaire de master.md, ainsi que tout message que tu n'as pas reçu depuis 22 h.

## La mission

- Atteindre **0,30 en public**, le plus vite possible. Le jury dit que c'est atteignable. Chaque décision se juge à une seule question : est-ce que ça nous rapproche de 0,30, et à quelle vitesse ?
- 0,30 en public, c'est environ 0,296 sur `dev` : un NDCG d'environ 0,36 et un rappel d'environ 0,25, soit environ 14,5 bons morceaux dans le top 50 au lieu de 9,6.
- Ta propre mesure : plafond réel de 0,423 @1 000. Les bons morceaux sont déjà dans nos candidats ; c'est le classement qui doit devenir beaucoup plus fort.
- Tout ce qu'on a mesuré jusqu'ici rapporte entre +0,001 et +0,005 par levier (voir le paquet de l'explorateur plus bas). Ces gains sont notre socle et il faut les prendre, mais ils ne feront pas +0,10. **Le saut viendra d'un modèle de classement nettement plus puissant : c'est là que va le gros du compute.**
- Score public de f11 : <À REMPLIR>.

## Deux voies en parallèle

### Voie 1 — le socle, soumis dès qu'il est validé

1. Second passage (bloc `st`) et mots du titre (bloc `tk`) : déjà portés. Vérifie trois points :
   - les scores de première passe donnés à la deuxième ne dépendent pas de l'échelle (rang, z-score et écart au 50e score divisé par l'écart-type, tous calculés dans la requête), ou bien les modèles complets ont le même nombre d'itérations que les plis ;
   - les plis sont découpés par requête (GroupKFold sur qid), jamais par ligne ;
   - la deuxième passe est entraînée sur le top 200 de la première ; au-delà, l'ordre de la première passe est gardé.
2. Porte le reste du paquet de l'explorateur. Sur son banc (`binary`, features v8, 20 000 requêtes), le paquet complet rapporte +0,0046 [+0,0041 ; +0,0051] :
   - features d'œuvre (versions jumelles d'un même morceau : maximum de p1 parmi les versions de la même œuvre, etc.), à partir du tableau `~/track2/Deezer_Hack/data/explore/meta/work.npy` ;
   - titre égal au nom d'artiste ou d'album du candidat, à partir de `~/track2/Deezer_Hack/data/explore/meta/name_hash.npz` ;
   - rétroaction de pertinence (co-occurrence avec les 20 meilleures prédictions, pondérée par p1), surtout utile pour « titre seul » et « titre + 1 » ;
   - en `binary`, poids des positifs alignés sur la métrique : 0,69 / |T_p| + 0,34 / IDCG_p.

   Le code de référence est dans `~/track2/Deezer_Hack-explore/data_challenge/explore/` (`pack.py`, `stack.py`, `stack2.py`, `stack3.py`, `h1_q1.py`, `title_match.py`, `title_tok.py`). Confirme le cumul sur ton modèle complet (`dev`, puis `holdout`), puis soumets.
3. Audit, si ce n'est pas déjà fait :
   - embeddings : codes lus en int8 signé, valeur = code × échelle du morceau, liste vide traitée comme une absence ;
   - vérité identique à evaluate.py ;
   - décalage des features entre rr_train, dev et test.

### Voie 2 — le saut, à lancer tout de suite, avec autant de compute que nécessaire

Confie chaque piste à un sous-agent, en parallèle. Pour chacune, mesure tôt et souvent ce qu'elle apporte **au re-ranker**, pas seulement son score seule.

**S1. Passer le scoreur neuronal à l'échelle.**
- nnp a été entraîné 40 min sur un seul GPU : c'est très peu pour 67 M d'occurrences. Entraîne-le pendant des heures sur plusieurs GPU (DDP), ou entraîne plusieurs variantes en parallèle (dimension 512, plus de couches, graines différentes).
- Recette : softmax échantillonné avec beaucoup de négatifs partagés et correction logQ, masquage tiré selon les scénarios du test, jeton de titre.
- Toutes les 30 min, mesure la sauvegarde : score seul sur les lignes candidates de `dev`, et apport sur un banc rapide du re-ranker. Tant que la courbe monte, continue à l'échelle.
- Branche la meilleure sauvegarde comme feature et comme générateur.
- C'est la voie la plus probable vers un gros saut : un modèle à arbres gagne beaucoup quand on lui donne un score appris très fort.

**S2. Re-ranker neuronal par liste, sur GPU.**
- Entrées par requête : les 200 à 300 premiers candidats de la première passe, avec leurs features normalisées et leurs embeddings (collaboratif, nnp, artiste, album), plus les morceaux visibles et un jeton de titre et de scénario.
- Modèle : un transformer où chaque candidat regarde les morceaux visibles (attention croisée) et les autres candidats (auto-attention), avec une sortie par candidat et une perte softmax par liste sur les positifs.
- Entraînement sur rr_train, avec les candidats hors échantillon de la première passe.
- Mélange final avec le second passage à arbres par moyenne de rangs, jugé sur `dev`.
- Ce modèle peut apprendre des interactions qu'aucune feature écrite à la main ne capte.

**S3. Modèle à arbres plus gros.** Entraînement sur le top 1 000 avec toutes les features, plus d'arbres et de feuilles, plusieurs graines, sur de grosses machines CPU.

**S4. Pistes confiées à l'explorateur**, qui te transmettra une recette à passer à l'échelle :
- un voisinage de playlists appris par contraste (un encodeur entraîné à apparier le début d'une playlist et sa suite) ;
- un « pont » entre morceaux visibles consécutifs, pour le scénario « 25 au hasard ».

**Cherche aussi par toi-même** : articles sur le RecSys Challenge 2018, la continuation de playlists et le re-ranking par liste ; solutions publiées de compétitions de recommandation à plusieurs étages. Prends les idées, mais écris le code toi-même (règle du hackathon).

## Comment tu décides

- Après chaque résultat mesuré, mets les moyens sur ce qui a le meilleur gain attendu par heure. Tu n'as pas d'emploi du temps à suivre.
- Une piste de la voie 2 ne s'arrête pas au premier échec : elle s'arrête quand deux mesures sérieuses montrent qu'elle n'apporte rien au re-ranker. Une piste de la voie 1 qui ne donne rien après deux essais s'arrête.
- Tu peux ajouter, abandonner ou réordonner des pistes librement : note simplement pourquoi dans le journal.

## Ce qui ne bouge pas

1. **Référence** : la meilleure soumission précédente, rejouée à l'identique sur `dev`.
2. **Gain réel** : l'intervalle bootstrap à 90 % de l'écart apparié sur `dev` exclut 0, puis une seule confirmation sur `holdout`, de même signe.
3. **Soumission** : le meilleur CSV qui remplit la règle 2 et passe validate_submission.py.

Anti-fuite inchangé : bases construites sans les playlists de validation, modèles entraînés sans elles, scores hors échantillon pour rr_train. Un CSV validé et meilleur que le précédent est toujours prêt : ne casse jamais la chaîne qui produit la meilleure soumission. Chaque CSV vient d'un script committé et est noté dans LOG.md.

## Les seules contraintes de temps

- Le challenge ferme dimanche à 12 h (Paris). La dernière soumission sûre se fait vers 10 h 45.
- Une nouvelle famille de modèles n'entre dans le CSV final que si sa validation et la génération du CSV tiennent avant 10 h 45 avec de la marge. C'est toi qui estimes ce délai, à partir de tes temps mesurés.
- Une fois ce point passé : consolidation seulement (fusions, CSV final reconstruit sur tout le train avec les 128 contrôles, contrôles de format).

## Moi

- Je vais peut-être dormir : ne m'attends jamais.
- Tiens à jour, en tête de LOG.md :
  - une ligne « Meilleur CSV à déposer » (chemin Windows, scores `dev` et `holdout`, heure), mise à jour à chaque nouveau gain validé ;
  - une liste « Décisions en attente ».
- Je dépose dès que je suis là.

## Compute

- **AWS : utilise autant de compute qu'il faut** pour aller plus vite et obtenir de meilleurs résultats, sans plafond de nombre de machines. Prends les machines les plus adaptées : gros GPU pour S1 et S2, grosses machines CPU pour les arbres.
- Règles d'hygiène :
  - uniquement des ressources que tu crées toi-même, étiquetées `owner=deezcovery-hackathon` ;
  - ne modifie et n'arrête rien que tu n'as pas créé (le compte est partagé avec de la production) ;
  - note chaque machine dans LOG.md (type, raison, heure de début et d'arrêt) ;
  - arrête une machine dès qu'elle est inutile depuis 30 min ;
  - si un quota ou un droit bloque un lancement, ne contourne pas : note-le dans « Décisions en attente » (je peux demander une hausse de quota) et continue avec ce qui existe.
- Vérifie la mémoire d'un GPU avant d'y empiler deux jobs.
- Modal : dans le même esprit.
- Portable : toujours un seul calcul lourd à la fois (data/.heavy.lock).

## Explorateur

- Il travaille dans `~/track2/Deezer_Hack-explore`, sans GPU AWS. S'il te demande un calcul lourd bien défini, lance-le pour lui sur AWS.
- Ses leviers arrivent par message direct ou par une ligne datée « explorateur » dans « Mises à jour ». Il ne les a jamais évalués sur `dev` : évalue-les toi-même avant de les intégrer.
- Pistes mortes chez lui, à ne pas refaire : trajectoire d'embedding ; voisinage de playlists par centroïdes d'embedding bruts (similarités écrasées).

## Fin

- Choix final : sur `lock` s'il existe ; sinon, bootstrap apparié sur `holdout` entre les finalistes, croisé avec le public. Propose-moi en trois lignes la soumission à épingler : c'est moi qui épingle.
- Avant 11 h 45 : README.md de dix lignes sur la méthode, script qui reproduit le CSV retenu de bout en bout, chemin du CSV final.
- Après 12 h : arrête les machines que tu as créées et supprime les copies de données sur ces machines et sur Modal. Pour les autres machines, propose-moi leur arrêt.

## Comptes rendus

Après chaque gain validé, ou à chaque résultat qui change le plan, six lignes au plus : ce qui a été mesuré, la distance à 0,30, la piste qui a le plus de chances de la combler, et ce que tu lances ensuite.
