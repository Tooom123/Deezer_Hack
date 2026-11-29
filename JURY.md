# Deezy : notes pour le jury

> Deezy est un DJ de soirée qui écoute la salle. L'accéléromètre de chaque téléphone mesure, seconde après seconde, si les invités bougent **en même temps**. Un algorithme apprend en direct quels titres font vraiment danser ce groupe-là, et Deezy s'en sert pour choisir les titres complets du catalogue Deezer, régler le volume et l'humeur de la piste 3D, et faire parler le DJ (voix ElevenLabs, commandes et blind test à la voix via Gradium). À la fin, chaque invité retrouve la soirée sur **Deezer gratuit** (playlist « Notre soirée » et story) : la fête devient un canal d'acquisition.

## Installation (5 minutes)

Prérequis : Linux, macOS ou WSL, Node ≥ 20, pnpm 9, [uv](https://astral.sh/uv).

```bash
git clone git@github.com:Tooom123/Deezer_Hack.git
cd Deezer_Hack/track1
cp .env.example .env      # tout tourne sans clé (modes de secours)
make install              # API Python (uv) + web (pnpm)
make dev                  # ouvrir http://localhost:8080
```

- **Sans clé** : extraits de 30 s, voix et dictée du navigateur, commandes par règles. Tout le parcours reste jouable.
- **Version complète** : renseigner dans `track1/.env` `JFROG_TOKEN` (SDK Deezer), `DEEZER_*`, `ELEVENLABS_API_KEY`, `GRADIUM_API_KEY`, puis mettre `PLAYER=sdk TTS=elevenlabs STT=gradium LLM=ollama`. Le détail est dans le [README](README.md#installation).
- **Téléphones** : l'accéléromètre de l'iPhone exige le HTTPS. Lancer `make https` (réseau local, port 8443) ou `make tunnel` (URL publique dans le QR).
- **Tests** : `make test` (214 tests API, 83 tests web), `make lint`.

## Parcours à essayer (3 minutes)

1. `http://localhost:8080` ouvre **l'app Deezer** (maquette, à ouvrir sur le PC / la TV de l'hôte). Sur l'accueil, carte « Nouveau » → **Lancer ma soirée** : on lui donne un nom, le salon affiche le QR, puis **Lancer la musique sur la TV** ouvre la Scène. L'ancien accueil reste sur `/landing` (**Créer une soirée** : la TV demande alors le nom, et le QR reste verrouillé tant que la soirée n'en a pas).
2. **Scanner le QR** avec un ou plusieurs téléphones : prénom, goûts (connexion Deezer ou recherche), perso, autorisation du mouvement.
3. **Bouger ensemble** avec les téléphones en main :
   - l'indice d'ambiance monte, le volume aussi, et le décor passe du bleu nuit au rouge-orange ;
   - le perso d'un invité très en forme s'illumine (aura).
4. **Parler au DJ** avec le bouton violet du téléphone : « blind test », « mets du PNL », « suivant ». Le DJ ne coupe jamais un titre : il annonce le suivant sur la fin du titre en cours.
5. **Fin** : **Terminer la soirée** (en bas à droite de la Scène, deux appuis) → wrap-up en stories, podium, playlist « Notre soirée » enregistrée sur le compte Deezer ; la soirée apparaît dans le profil de l'app.

Pour montrer les humeurs sans attendre que la salle chauffe : `/stage/<code>?ambiance=90&aura=1`.

## Ce qui est technique (et réel)

- **Indice d'ambiance** : synchronie des mouvements **entre** invités (corrélation des enveloppes d'accélération) et mouvement en rythme, et non l'énergie de chacun.
  - Lissé, ramené entre 0 et 100, recalculé 4 fois par seconde.
  - Du capteur à l'écran : environ **125 ms**.
- **Le Flair** : un bandit contextuel prédit l'ambiance qu'un titre va créer (tempo, énergie, sections, genre), compare avec l'ambiance mesurée et ajuste. Le DJ annonce ce qu'il a compris.
- **Choix du titre** : « moindre misère » du groupe (minimum des affinités), puis proximité avec la courbe de soirée, puis prédiction du Flair. Les titres bannis des recommandations du compte sont exclus.
- **Musique** : titres complets via le **SDK Deezer** (compte Premium). Enchaînements en fondu calés sur la mesure, voix du DJ par-dessus avec baisse automatique de la musique.
- **Gradium** :
  - transcription du bouton « parler au DJ » et du buzzer du blind test, avec mots-clés boostés (titres, artistes, leurres) ;
  - voix de secours en français et en portugais.
- **ElevenLabs** : la voix du DJ, avec une énergie qui suit l'ambiance.
- **3D (React Three Fiber)** : persos GLB animés sur le tempo (une chorégraphie par perso), piste LED, fumée, projecteurs, humeur du décor, aura.

## Ce qu'on dit honnêtement

- **Pas d'API Shaker** : Deezy est imaginé comme la suite de Shaker, avec notre propre groupe et notre propre mix.
- **Import Spotify / Apple Music simulé** : l'API Spotify en mode développement est limitée à 5 comptes inscrits à l'avance. En production, on réutiliserait l'import de Deezer (Tune My Music).
- **Connexion Deezer** : la seule adresse de retour enregistrée est `localhost:3000`. La connexion se fait sur la Scène, et la connexion par invité n'est possible qu'avec cette adresse.
- **Compte gratuit de l'invité** : c'est une maquette (stockage local).
- **Latence de la voix** : environ 2,5 s entre la fin de la commande et la réplique du DJ (objectif : 1 s, en transcrivant pendant l'appui).
- **Aucune musique générée** : 100 % catalogue Deezer, aucun logo Deezer dans l'interface.

## Et ensuite

- **Thème de la Scène selon le style** : disco, jazz club, block party.
- **Rapport de synchronie pour les artistes** : les passages d'un concert qui ont fait vibrer le public.
- **Le Flair qui se souvient** : ce qui fait bouger *votre* groupe, d'une soirée à l'autre.
- **Shaker Pass** : un accès gratuit lié à la soirée.
