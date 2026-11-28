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

**Deuxième source : le produit Deezer lui-même** (mesuré le 28/11/2026). Variables CSS du design system « Tempo » relevées sur deezer.com (pages publiques, mobile 390 px et bureau 1440 px) et captures officielles de la fiche App Store (iPhone et iPad, v11.27.1). Le portail de marque décrit la communication ; ces mesures décrivent l'app. **L'interface suit l'app** :

- Neutres sombres : fond `#0F0D13`, surfaces `#1B191F` puis `#29282D`, survol `#3A393D`, bordure `#555257`, texte `#FDFCFE`, texte secondaire `#A9A6AA`. Accent `#A238FF`, survol `#9333E8`, texte d'accent `#BB73FF`.
- Typo : titres d'écran en police de titrage resserrée (36 px sur mobile, 56 px sur bureau, interligne 100 %) ; tout le reste en Inter : titre de section 20/24 gras, corps 16/24, secondaire 14/20, légende 12/16.
- Espacements sur une base de 4 px : 4, 8, 12, 16, 24, 32, 48, 64. Marge d'écran mobile : 16 px.
- Rayons : 4 (étiquettes), 8 (pochettes, cartes), 12 (boutons), 16 (champs, grands boutons), 24, plein (boutons-icônes, avatars).
- Contrôles : bouton 34 à 48 px de haut, Inter gras 14 ou 16 px ; champ 48 px, rayon 16 ; lecture = rond violet de 48 px.
- Mouvement : 100, 150, 200, 300, 500 ms ; `cubic-bezier(0,0,.2,1)` pour les états, `cubic-bezier(.165,.84,.44,1)` pour les entrées, `cubic-bezier(.77,0,.175,1)` pour les grands changements de mise en page. Pas de ressort.
- Ton : tutoiement, titres de 2 à 5 mots, corps de deux phrases au plus, boutons de 1 à 3 mots.

Matière du sujet (le DJ de soirée) : BPM, temps, mesures, phrases de 8/16 temps, fondu, « la piste se vide », échauffement → pic → redescente, le chœur de la salle. Elle est déjà dans le brief : ces mots nomment l'interface (vocabulaire du métier).

**Décision tirée de l'enquête** — *l'égaliseur des corps* : chaque invité est un **beat** (oval vertical) dans une rangée qui se comporte comme le pattern-égaliseur de la marque. La hauteur de l'oval = l'énergie de l'invité ; sa phase = son calage sur le temps. Quand l'indice Unisson monte, les ovals se calent sur la même phase et pulsent ensemble : l'égaliseur devient une seule vague. La rangée apparaît sous les Deezy sur la Scène, en tête de la Télécommande (son propre oval surligné) et sur la carte Replay (la courbe de la soirée devient une rangée d'ovals, un par minute).

Test de perte : avec le contenu d'un autre service de streaming, l'oval-beat et son égaliseur n'ont plus de raison d'être ; avec un produit qui ne mesure pas la synchronie, la rangée qui se cale ne veut plus rien dire.

Direction écartée : « plateau télé » (grand chiffre à gauche, scène au centre, bandeau défilant) — elle se déplace sans rien perdre vers n'importe quel jeu télévisé.

## 3. Couleur — chaque couleur désigne une chose

| Token | Valeur | Désigne |
|---|---|---|
| `purple` | `#A238FF` | l'Unisson, Deezy, l'action principale. Couleur dominante. |
| `bg` / `raised` / `surface` | `#0F0D13` / `#1B191F` / `#29282D` | fond de soirée et ses deux niveaux de surface (thème clair : `#FFF` / `#F5F2F8` / `#ECE9F0` pour Replay & Mon Deezy). La Scène et la Console restent en noir pur. |
| `accent-hover`, `accent-text` | `#9333E8`, `#BB73FF` | survol d'un bouton violet ; texte ou bordure d'accent sur fond sombre |
| `game-blue` | `#3448FC` | le Mode Blindé, repris du blind test de Deezer (aplat bleu, étiquettes à contour noir) |
| `acid` | `#FCFF60` | **le temps** : ce qui est calé sur le beat (pulsation, mouvement M, « en direct ») |
| `orange` | `#FF673D` | les alertes de décrochage (le pouls n'est plus utilisé) |
| `teal` | `#96F9F3` | **la voix** : le DJ qui parle, les sous-titres, le micro, la chorale (V) |
| `purple-100/200/700/900` | `#EAD1FF` `#D09AFF` `#6E14BD` `#4E0193` | surfaces et états de l'Unisson |
| `pink`, `red`, `blue`, `grey` | dérivés (voir `tokens.ts`) | **palettes des Deezy uniquement** (genres), jamais l'interface |

Règle des 30 % : acid/orange/teal restent des signaux (traits, ovals, sous-titres), jamais des fonds pleins d'écran. Les tertiaires pink/red/blue/grey n'ont pas de valeur publiée lisible : elles sont **dérivées** et à remplacer par les valeurs officielles du portail (onglet Tertiary).

Genres → palette des Deezy : pop → pink, rap/hip-hop → orange, électro → teal, rock/métal → red, funk/baile/afro → acid, MPB/bossa/jazz → blue, chanson/variété → purple-200, autres → grey.

## 4. Typographie

- Titres : **Bricolage Grotesque** (variable, poids et chasse) — remplace la police de titrage de Deezer ; chasse 78, graisse 800, interligne 100 % (proportions mesurées sur les titres de l'app). Réservée aux titres d'écran, aux grands chiffres et au Mode Blindé. Token `--font-display`.
- Texte, boutons et chiffres courants : **Inter**, la police de texte de Deezer sur le web ; chiffres tabulaires pour l'indice, les BPM, les scores. Token `--font-text`.
- Télécommande : titre d'écran 36 px, section 16 px gras, corps 16/24, secondaire 14/20, légende 12/16. Pas de sur-titre au-dessus d'un titre.
- Remplacer par les polices de Deezer : changer les deux déclarations dans `apps/web/src/design/fonts.ts`.
- Échelle Scène (lue à 4 m sur 1920 px) : indice 22vh, titre en cours 4.4vh, sous-titres DJ 3.6vh ; rien sous 2.2vh.

## 5. Formes

- Les contrôles suivent l'échelle de rayons de l'app : `tag` 4, `card` et `cover` 8, `button` 12, `field` 16, `beat` 24 (grands panneaux), plein pour les boutons-icônes et les avatars. Bouton : 44, 48 ou 56 px de haut. Champ : 56 px, rayon 16, bordure d'accent au focus.
- L'**oval** (le beat) reste le motif des données : rangée-égaliseur, jauges, étapes de l'onboarding, invités présents. Il ne sert plus de forme de bouton ni de champ.
- Le bouton Parler au DJ est un **rond de 128 px** ; quand on parle, deux ondes s'en échappent et une lueur monte du bas de l'écran avec le niveau réel du micro (couleur de la voix, puis violets).
- Pas d'ombres portées en thème sombre : la profondeur vient des trois niveaux de neutre. Exceptions : le Mode Blindé (contour noir et ombre décalée, comme dans le blind test de Deezer) et la Télécommande en direct (voir §7).

## 6. Mouvement

- Pulsation sur le temps : l'échelle des ovals suit la phase de l'horloge de temps (`beatClock`), amplitude ∝ énergie.
- Transitions d'écran : entrée verticale de 8 px en 300 ms, `cubic-bezier(.165,.84,.44,1)`, sans ressort ni déformation. Changements d'état : 150 à 200 ms.
- Actions fréquentes (Console, boutons de la Télécommande) : retour à l'appui uniquement (échelle 0,98), retour haptique `navigator.vibrate(12)`.
- Ce qui bouge dit quelque chose de vrai : la barre de la carte du titre suit la lecture (horloge du serveur), la lueur du micro suit la voix, l'anneau du buzzer suit le temps restant, le halo derrière son Deezy suit l'indice Unisson.
- `prefers-reduced-motion` : pas de pulsation, pas d'orbite caméra ; les ovals gardent leur hauteur (l'information reste), les Deezy prennent une pose fixe et changent de pose au changement de mesure.

## 7. Régimes par écran

| Écran | Régime | Premier écran |
|---|---|---|
| `/` Accueil | entrée | le code de soirée à taper (4 cases) et « Ouvrir une Scène » |
| `/stage` Scène | entrée (vitrine) | les Deezy, l'indice géant, la rangée-égaliseur, le QR |
| `/join` Télécommande | outil | son Deezy, la carte du titre en cours et le bouton Parler au DJ dans la zone du pouce |
| `/console` Console | outil quotidien | tout visible sans clic, raccourcis clavier |
| `/replay` | entrée, thème clair | la carte 9:16 |
| `/deezy`, `/u`, `/night` Souvenirs | entrée, thème sombre | la vignette de l'avatar et ses trois stickers, le titre en écoute, les onglets RÉCENT / SPACE |
| `/deezy/feed` Fil | outil, thème sombre | un moment à la fois, la roue de réactions dans la zone du pouce |

### Télécommande en direct

Inspirée de l'écran de lecture d'Apple Music, aux couleurs de Deezy :

- Fond : la pochette du titre en cours, très floutée et assombrie, en fondu d'un titre à l'autre, sous un voile qui retombe vers `bg` (les contrôles restent sur du sombre). Sans titre, et sur les étapes d'accueil : halo violet en haut d'écran.
- Grain de pellicule sur tout l'écran (`.grain`, fusion `overlay`), au-dessus du contenu.
- Surfaces en blanc translucide (8 %) avec un liseré clair : carte du titre, champ, jauges, pastilles. Le flou d'arrière-plan réel est réservé à la réplique du DJ, qui se pose sur le bas de son Deezy sans déplacer le bouton.
- Carte du titre : pochette, titre, artiste, barre de lecture blanche avec temps écoulé et temps restant.
- Bouton Parler au DJ : un orbe violet (`components/ui/GeneratingOrb.tsx`). Un reflet en tourne le bord en 4 s, du lilas au turquoise de la voix, et les lettres de « Parler » pulsent une à une ; à l'appui, il accélère, vire au turquoise et affiche « J'écoute ». Pendant l'appui, la lueur `voice-glow` (type `mobile`) suit le niveau du micro ; pendant la transcription, elle se rassemble en un faisceau qui balaie le bas de l'écran.
- Texte non sélectionnable (un appui long ne surligne plus les textes voisins), sauf dans les champs.

### Écrans Souvenirs (profil, soirée, fil)

Maquettes de référence fournies par l'équipe (profil « RECENT / SPACE », mode édition, « space update », feuille de stickers), reprises aux couleurs de Deezy :

- Fond `bg` avec un halo violet en haut d'écran (`purple-700` → `purple-900`), plus profond sur le fil (`purple-950`). Le mode édition se signale par un liseré violet autour de l'écran et la pastille « MODE ÉDITION ».
- Surfaces en blanc translucide (7 à 14 %) plutôt qu'en aplats : pastille d'écoute, onglets, pastilles de temps. Verre dépoli réservé à ce qui flotte (barre du Space, barre d'onglets, feuilles).
- Rayons : 30 px pour la vignette d'avatar, 28 px pour les cartes du Space, 34 px pour les cartes empilées d'un moment, plein pour les contrôles.
- L'acid sert au mot géant « favoris » et au compte à rebours du moment photo (le temps) ; le violet au mot « unisson » de la page soirée.
- Les cartes Titre et Mot prennent une couleur de la palette des Deezy ; le texte passe en noir sur les couleurs claires.
- Mouvement : onglets et feuilles en 150 à 300 ms, sans ressort ; on glisse verticalement d'un moment à l'autre ; l'emoji choisi s'envole vers l'auteur. Rien ne bouge avec `prefers-reduced-motion`.
