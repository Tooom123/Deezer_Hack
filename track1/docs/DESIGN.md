# Deezy — direction artistique

> Produit « imaginé pour Deezer ». Signature texte : **Deezy — imaginé pour Deezer**.
> Le logo Deezer n'est ni utilisé, ni redessiné, ni évoqué (pas de rangée d'ovales en forme de cœur).

## 1. Lecture du brief

| | |
|---|---|
| Promesse | voir la salle danser ensemble, et laisser un DJ qui l'écoute choisir la suite |
| Premier geste | Scène : rien, elle vit seule ; Télécommande : dire son prénom puis appuyer sur l'oval « Parler au DJ » ; Accueil : taper le code à 4 lettres ou lancer une Scène |
| Fréquence | Scène, Accueil, Replay : écrans d'entrée (une soirée) ; Télécommande et Console : outils utilisés en continu pendant des heures |
| Contrainte la plus dure | Scène lue à 4 m sur une TV ; Télécommande utilisée d'une main, dans le noir, en dansant |

## 2. Enquête

**Source primaire ouverte** : le portail de marque Deezer (deezerbrand.com, document « Brand Guidelines », rubriques Colours, Typography, Shapes, Motion — rendu dans Chromium le 28/11/2026).

Observations vérifiées :

- Couleurs primaires : **Deezer Purple `#A238FF`**, **Black `#000000`**, **White `#FFFFFF`**. Secondaires : **Orange `#FF673D`**, **Teal `#96F9F3`**, **Acid `#FCFF60`** — « zesty, slightly clashing », et **aucune secondaire ne dépasse 30 % de surface**. Une palette tertiaire est réservée au produit (Purple, Pink, Red, Orange, Acid, Teal, Blue, Grey) ; nuances violettes relevées : `#EAD1FF`, `#D09AFF`, `#6E14BD`, `#4E0193`.
- Formes : le « beat » est un **oval vertical** ; les patterns sont des rangées d'ovals de hauteurs différentes qui « s'animent comme un égaliseur, en pulsant au rythme de la musique » ; les modules UI sont construits « à partir des courbes du beat » (deux styles : *core* et *expressive*).
- Typographie : Deezer Sans, variable, « forme oblongue et arrondie » du beat ; Metrify Narrow pour les textes longs et les petits boutons.
- Mouvement : les titres « se posent avec un léger warp », entrent verticalement quand ils sont centrés.

Matière du sujet (le DJ de soirée) : BPM, temps, mesures, phrases de 8/16 temps, fondu, « la piste se vide », échauffement → pic → redescente, le chœur de la salle. Elle est déjà dans le brief : ces mots nomment l'interface (vocabulaire du métier).

**Décision tirée de l'enquête** — *l'égaliseur des corps* : chaque invité est un **beat** (oval vertical) dans une rangée qui se comporte comme le pattern-égaliseur de la marque. La hauteur de l'oval = l'énergie de l'invité ; sa phase = son calage sur le temps. Quand l'indice Unisson monte, les ovals se calent sur la même phase et pulsent ensemble : l'égaliseur devient une seule vague. La rangée apparaît sous les Deezy sur la Scène, en tête de la Télécommande (son propre oval surligné) et sur la carte Replay (la courbe de la soirée devient une rangée d'ovals, un par minute).

Test de perte : avec le contenu d'un autre service de streaming, l'oval-beat et son égaliseur n'ont plus de raison d'être ; avec un produit qui ne mesure pas la synchronie, la rangée qui se cale ne veut plus rien dire.

Direction écartée : « plateau télé » (grand chiffre à gauche, scène au centre, bandeau défilant) — elle se déplace sans rien perdre vers n'importe quel jeu télévisé.

## 3. Couleur — chaque couleur désigne une chose

| Token | Valeur | Désigne |
|---|---|---|
| `purple` | `#A238FF` | l'Unisson, Deezy, l'action principale. Couleur dominante. |
| `black` / `white` | `#000` / `#FFF` | fond de soirée / fond Replay & Mon Deezy |
| `acid` | `#FCFF60` | **le temps** : ce qui est calé sur le beat (pulsation, mouvement M, « en direct ») |
| `orange` | `#FF673D` | **le pouls** (H) et les alertes de décrochage |
| `teal` | `#96F9F3` | **la voix** : le DJ qui parle, les sous-titres, le micro, la chorale (V) |
| `purple-100/200/700/900` | `#EAD1FF` `#D09AFF` `#6E14BD` `#4E0193` | surfaces et états de l'Unisson |
| `pink`, `red`, `blue`, `grey` | dérivés (voir `tokens.ts`) | **palettes des Deezy uniquement** (genres), jamais l'interface |

Règle des 30 % : acid/orange/teal restent des signaux (traits, ovals, sous-titres), jamais des fonds pleins d'écran. Les tertiaires pink/red/blue/grey n'ont pas de valeur publiée lisible : elles sont **dérivées** et à remplacer par les valeurs officielles du portail (onglet Tertiary).

Genres → palette des Deezy : pop → pink, rap/hip-hop → orange, électro → teal, rock/métal → red, funk/baile/afro → acid, MPB/bossa/jazz → blue, chanson/variété → purple-200, autres → grey.

## 4. Typographie

- Titres : **Bricolage Grotesque** (variable, poids et chasse) — remplace Deezer Sans ; counters ovales, caractère « quirky ». Token `--font-display`.
- Texte et chiffres : **Archivo** (variable en chasse ; chasse étroite pour les textes longs et les petites actions, comme Metrify Narrow), chiffres tabulaires pour l'indice, les BPM, les scores. Token `--font-text`.
- Remplacer par Deezer Sans / Metrify : changer les deux tokens dans `apps/web/src/design/fonts.ts`.
- Échelle Scène (lue à 4 m sur 1920 px) : indice 22vh, titre en cours 4.4vh, sous-titres DJ 3.6vh ; rien sous 2.2vh.

## 5. Formes

- Un seul rayon de marque : la **courbe de beat**. Boutons et puces = pilule (`rounded-full`) ; cartes = `--radius-beat` (28 px) ; le bouton Parler au DJ est un **oval vertical**.
- Pas d'ombres portées en thème sombre : la profondeur vient des couches violettes (`purple-900` → `purple-700`).

## 6. Mouvement

- Pulsation sur le temps : l'échelle des ovals suit la phase de l'horloge de temps (`beatClock`), amplitude ∝ énergie.
- Transitions d'écran : entrées verticales 280 ms, ressort court (`stiffness 420, damping 28`), léger warp (scaleY 1.06 → 1).
- Actions fréquentes (Console, boutons de la Télécommande) : pas d'animation, retour haptique `navigator.vibrate(12)`.
- `prefers-reduced-motion` : pas de pulsation, pas d'orbite caméra ; les ovals gardent leur hauteur (l'information reste), les Deezy prennent une pose fixe et changent de pose au changement de mesure.

## 7. Régimes par écran

| Écran | Régime | Premier écran |
|---|---|---|
| `/` Accueil | entrée | le code de soirée à taper (4 cases ovales) et « Ouvrir une Scène » |
| `/stage` Scène | entrée (vitrine) | les Deezy, l'indice géant, la rangée-égaliseur, le QR |
| `/join` Télécommande | outil | son Deezy + l'oval Parler au DJ dans la zone du pouce |
| `/console` Console | outil quotidien | tout visible sans clic, raccourcis clavier |
| `/replay` | entrée, thème clair | la carte 9:16 |
| `/deezy` | entrée, thème clair | son Deezy en grand |
