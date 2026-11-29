# Pitch Shaker Live : brainstorm

> Document de travail du 29/11, à trancher en équipe. Rien n'est figé.
> Il remplace le premier plan en 15 slides, écarté : anecdote de soirée trop longue, sujet annoncé trop tard, trop de chiffres.

## 1. Ce qu'on change

- **Plus d'anecdote ni de mise en situation.** On dit le problème directement.
- **Le sujet arrive à la slide 3 au plus tard.**
- **Des mots simples, peu de chiffres.** Un chiffre par slide au maximum, et seulement dans la partie business.
- **Le business vient après le produit.**
- **Un visuel minimaliste** : noir et violet, dégradé gris et violet, du grain, des animations sobres.

## 2. Les trois problèmes

1. **En groupe, on n'arrive pas à choisir la musique.** Chacun a ses goûts et ses attentes. Il faut trouver ce que tout le monde a en commun. C'est ce que fait Shaker aujourd'hui.
2. **Le contexte prime sur les goûts.** À plusieurs et pour une raison précise (une soirée, une séance de sport, un trajet), on écoute autre chose que seul. Shaker ne voit pas ce contexte : il mélange les goûts une fois, avant, puis s'arrête.
3. **Deezer manque d'utilisateurs gratuits.** C'est le problème de Deezer, pas celui de l'utilisateur. Il vient en troisième, dans la partie business.

Les problèmes 1 et 2 portent le pitch. Le 3 explique pourquoi Deezer a intérêt à sortir la feature.

## 3. L'idée en une phrase (au choix)

- « Shaker trouve la musique que le groupe a en commun. Shaker Live l'adapte au moment. »
- « La musique que tout le groupe aime, adaptée à ce qui se passe dans la pièce. »
- « Vos goûts, Deezer les connaît. Le moment, non. »
- « Shaker prépare la soirée, Shaker Live la joue. » (phrase actuelle du CLAUDE.md)

## 4. Le hook (trois pistes)

Le hook est direct, sans histoire, et tient en deux phrases.

| Piste | Texte | Pour | Contre |
|---|---|---|---|
| A. Le constat | « Tout le monde écoute de la musique. Mais dès qu'on est plusieurs, personne n'arrive à choisir. » | Tout le monde se reconnaît, on est dans le sujet en 5 secondes | Peu surprenant |
| B. La question | « Qui choisit la musique quand vous êtes avec vos amis ? Et qui est content du choix ? » | Fait participer le jury | Dépend de la réaction de la salle |
| C. La phrase forte | « Le contexte prime sur les goûts. » puis le problème du groupe | Pose tout de suite notre idée la plus originale | Abstrait si on ne l'illustre pas aussitôt |

Proposition : A pour ouvrir, puis la phrase de C à la slide 2.

## 5. Structure proposée (8 slides, 5 minutes avec la démo)

| # | Slide | Message | Ce qu'on dit |
|---|---|---|---|
| 1 | Le problème du groupe | En groupe, impossible de choisir la musique | Chacun a ses goûts et ses attentes. Il faut trouver ce que tout le monde a en commun. |
| 2 | Le contexte | Le contexte prime sur les goûts | À plusieurs, pour une soirée ou du sport, on n'écoute pas la même chose que seul. |
| 3 | Shaker Live | La musique que tout le groupe aime, adaptée au moment | Shaker trouve ce que le groupe a en commun. Live s'adapte à ce qui se passe dans la pièce. |
| 4 | Démo | Le jury joue | QR, prénom, « ce soir tu viens pour… », la salle bouge, l'animateur change la suite, blind test. |
| 5 | Après | Chacun repart avec sa soirée | Pour la retrouver, l'invité ouvre un compte Deezer gratuit, et ce compte ne démarre pas vide. |
| 6 | Le business | Un abonné fait venir un groupe | Shaker est le bon levier pour amener des utilisateurs gratuits, et il suffit d'un seul abonné payant par soirée. |
| 7 | Et ensuite | Tous les moments à plusieurs | Sport, trajet, mariage, repas de famille. Puis le Deezer Club comme suite pour les plus actifs. |
| 8 | Fin | La phrase retenue au point 3 | Une phrase, le nom, merci. |

Temps indicatif : slides 1 à 3 en 1 minute, démo en 2 minutes, slides 5 à 8 en 2 minutes.

## 6. Les arguments business (courts)

- **Shaker est la porte d'entrée de Deezer vers les non-abonnés** (groupe par lien, import depuis Spotify, Apple Music, YouTube Music). Mais il s'arrête avant le moment : rien pendant, rien après.
- **Un seul abonné payant suffit** pour faire découvrir Deezer à tout un groupe d'invités non abonnés. C'est de l'acquisition par les amis, sans publicité.
- **Chaque invité repart avec une raison de revenir** : la playlist « Notre soirée » et sa story. Pour les retrouver, il ouvre un compte gratuit.
- **Son compte ne part pas vide** : il démarre avec ce qu'il a vécu. C'est ce qui le garde actif le premier mois.
- **C'est facile à populariser** : un QR code, pas d'application à installer, pas de compte à créer en arrivant.
- **Ça s'étend loin** : tous les moments à plusieurs, puis le Deezer Club (réservé au Premium) comme raison de passer au payant.

Si on garde un seul chiffre : en France, moins d'1 million d'utilisateurs gratuits pour environ 4 millions d'abonnés payants (brief marché Deezer).

## 7. Les mots

| À utiliser | À éviter |
|---|---|
| groupe, à plusieurs | « lire la salle », « la mauvaise salle » |
| le moment, le contexte | « unisson », « synchronie » |
| en commun | « cold start » (jargon, à réserver aux questions des ingénieurs) |
| la pièce | « émotion » (on ne la mesure pas) |
| animateur | « DJ IA » |

## 8. Ce qu'on dit honnêtement au jury

- Pas d'API Shaker : Shaker Live est imaginé pour Shaker, avec notre propre groupe et notre propre mix.
- L'import Spotify est limité à 5 comptes en mode développement ; en production, on réutilise l'import de Shaker.
- Le lien avec le Deezer Club est une perspective, il n'est pas codé dans la démo.
- On ne mesure pas l'émotion : on mesure des réactions simultanées et une intention déclarée.

## 9. Le visuel

- Noir et violet uniquement, dégradé gris et violet, grain sur toute l'image.
- Une police moderne, et un seul mot mis en valeur par titre (italique, dégradé violet).
- Une idée par slide, beaucoup de vide, une seule animation qui porte le message.
- Trois slides d'essai existent dans `track1/pitch/` (non commité) :
  1. Le problème : quatre cercles de goûts se rapprochent, la zone commune s'allume.
  2. Le contexte : une sphère violette et deux orbites.
  3. Shaker Live : le nom, puis ses deux moitiés.

## 10. À trancher

- [ ] Quel hook : A, B ou C ?
- [ ] Quelle phrase de fin (point 3) ?
- [ ] Garde-t-on « cold start » dans le pitch, ou seulement pour les questions ?
- [ ] Zéro ou un chiffre dans la slide business ?
- [ ] « Shaker est peu utilisé » : il nous faut une source avant de le dire au jury.
- [ ] « Le contexte prime sur les goûts » : retrouver l'auteur si on veut le citer.
- [ ] Durée exacte du pitch et format attendu par le jury.
- [ ] Le visuel des trois slides d'essai est-il validé ?
