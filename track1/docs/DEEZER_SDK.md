# Deezer : SDK web, authentification et GraphQL (référence hackathon)

> Source : documentation Deezer for Developers fournie par Unaite × Deezer (copie de référence du 2026-11-24, commit `dd5d081`). **Réservée aux participants : ne pas publier ni copier hors de ce dépôt privé.**
> Les identifiants de l'application sont dans `track1/.env` (`DEEZER_CLIENT_ID`, `DEEZER_APP_ID`, `DEEZER_SCOPE`, `DEEZER_REDIRECT_URI`), jamais dans le code.

## 0. Ce que ça change pour Deezy (à lire en premier)

| Question (CLAUDE.md §6) | Réponse de la doc | Conséquence |
|---|---|---|
| Lecture complète avec le compte Premium ? | ✅ Oui, via `@deezer/sdk-player`, **dans le navigateur** (la Scène). | `PLAYER=sdk` = un lecteur côté front, piloté par les messages `player.*` du serveur. |
| Accès à l'audio brut (beatmatch, time-stretch) ? | ❌ Non. Le lecteur expose play / pause / seek / volume / file d'attente, sans flux audio. Et **« Playback speed modification is not allowed for music media »**. | **Pas de beatmatch ni d'ajustement de tempo.** Transitions = fondu de **volume** + entrée du titre suivant à un point choisi (`goTo(index, startPositionInSeconds)` / `seek`). |
| Deux titres en même temps (vrai crossfade) ? | Non documenté : un seul lecteur avec une file d'attente. | Transition en « fondu enchaîné court » : on baisse le volume sur la fin de phrase du titre A, `next()` / `goTo` au début de section du titre B, on remonte le volume. Pour un vrai chevauchement, option : finir le titre A en extrait 30 s (WebAudio) pendant que le SDK démarre B. **À tester.** |
| Ducking pendant que le DJ parle ? | Propriété `volume` (0.0 à 1.0) du lecteur. | Le ducking passe par `player.volume` (et non plus par le gain WebAudio) quand `PLAYER=sdk`. |
| Analyse audio (librosa : énergie, sections) ? | Pas d'audio brut via le SDK. | On continue d'analyser les **extraits 30 s** de l'API publique (`make precompute`) ; sections et énergie viennent de là. |
| Champs `bpm`, `gain` ? | ✅ Sur `Track` en GraphQL : `bpm: Float`, `gain: Float`, `popularity`, `releaseDate`. | Le Flair et la courbe peuvent utiliser le **BPM officiel** au lieu de l'estimer. |
| Drapeau « IA » sur les titres ? | Pas dans les champs `Track` listés. Il y a `isBannedFromRecommendation` (Track et Artist). | Utiliser `isBannedFromRecommendation` pour exclure ; demander aux organisateurs pour le drapeau IA. |
| Création de playlist (replay « Notre soirée ») ? | Une page « Playlist management » existe dans la doc (non copiée ici). | **Page à récupérer.** |
| Connexion du compte de chaque invité ? | Possible en théorie (PKCE, scope `all`), mais un seul compte Premium par équipe. | On garde l'**onboarding vocal** pour les invités ; seul le laptop de la Scène se connecte à Deezer. |
| Recommandations ? | `Track.relatedTracks`, `Track.recommendedTracks`, `Artist.relatedArtist`, `Artist.topTracks`, pages « Personalised Recommendations », « Onboarding for instant reco ». | Le pool du groupe peut venir de GraphQL plutôt que de l'API publique. |

**Installé** (28/11) : `@deezer/sdk-auth` 3.0.2 et `@deezer/sdk-player` 8.8.6 dans `apps/web` (registre via `track1/.npmrc`, jeton `JFROG_TOKEN` dans `track1/.env`).

**Ce que disent les types installés** (`node_modules/@deezer/*/build/types/index.d.ts`), plus précis que la doc :
- `DeezerAuth` (et non `Auth`) : `getToken()`, `invalidateCurrentToken()`, `logout()`, `loginAsPartner(token?)` et **`loginWithCredentials({ email, password })`** (compte Premium de l'équipe).
- `DeezerPlayer` : `init(config)` puis `play`, `pause`, `next`, `previous`, `seek(s)`, **`goto(index, startS)`** (minuscule), **`setVolume(v)` / `getVolume()`**, `getCurrentPosition()`, `getDuration()`, `subscribeOn…`. Normalisation : `settings.setVolumeNormalisationEnabled(true)`.
- `init(config)` exige : `app {name, version, id}`, `getToken()`, `userProvider()` → `User {id, licenseToken, authToken…}`, `trackMediaRequestProvider(trackId)` → `MediaRequest {mediaId, trackToken, mediaVersion, gain}`, `adsMediaProvider`, `adsMediaRenderer`. **Le kit TypeScript du portail montre comment les remplir : à lire avant de coder.**
- Endpoint présent dans le code du SDK : `https://pipe.deezer.com/api` (GraphQL « Pipe »), à confirmer avec le kit.

**Encore manquant (à copier depuis le portail)** : l'URL de l'endpoint GraphQL, les URLs d'autorisation et de jeton OAuth (PKCE), la page « Getting started » / guide de démarrage du hackathon (versions SDK), et la page « Playlist management ». Ne pas deviner ces URLs.

## 0 bis. Ce qui est branché dans Deezy (28/11)

D'après le kit officiel TypeScript (`kits/`, non versionné) :
- **Serveur** `apps/api/deezy_api/deezer_auth.py` : PKCE (`oauth.deezer.com/authorize` + `/token`), jetons côté serveur (cookie HttpOnly + CSRF), routes `/api/deezer/{session,login,callback,token,refresh,logout,pipe,media}`, `party_query()` pour le GraphQL côté serveur. Next réécrit `/callback` → `/api/deezer/callback`.
- **Front** `apps/web/src/lib/audio/deezerSession.ts` (session, `gql`, relais `fetch` du SDK vers Pipe et le CDN) et `sdkPlayer.ts` (même interface que `PreviewPlayer` : fondu de volume, changement de titre à l'heure serveur, ducking via `setVolume`).
- **Activer** : `PLAYER=sdk` dans `track1/.env`, `make dev`, ouvrir la Scène sur **http://localhost:3000** (pas `:8080`), cliquer « Connecter Deezer », se connecter avec le compte Premium de l'équipe, puis « Toucher pour lancer le son ». Sans connexion : repli automatique sur les extraits 30 s.
- Requêtes GraphQL utilisées par le lecteur (kit) : `permissions { access { hasLimitedPermissions } }`, `me { user { id } } tokens { mediaServiceLicenseToken … liveToken … recToken … }`, `track(trackId) { media { id gain version token { payload expiresAt } } }`.

### ✅ Test réel du 28/11 (compte Premium de l'équipe, Chromium automatisé)

- Connexion : formulaire Deezer → **vérification anti-robot à compte à rebours** (~30 s, se termine seule) → écran d'autorisation → retour sur la Scène.
- SDK : `init` OK (permissions Premium, jetons de licence), état `Playing`, titres complets (157 s, 136 s…), position qui avance au-delà de 30 s, transition automatique vers le titre suivant.
- Le CDN audio utilise aussi **`f-cdnt-stream.dzcdn.net`** (absent du kit) : ajouté aux relais.
- Durée jouée par titre : `SDK_TRACK_SECONDS` (**0 = titre complet, par défaut** ; les titres vont jusqu'au bout).
- **Test réussi / échoué** : `PW_CHROMIUM=<chrome> node apps/web/scripts/deezer-live-check.mjs <profil>` vérifie la lecture d'un titre complet, le ducking (0,23 pendant le DJ contre 0,98, mesuré le 28/11) et l'enchaînement sur un 2e titre ; code de sortie 1 en cas d'échec.
- Rejouer le test : `PW_CHROMIUM=<chemin chrome> node apps/web/scripts/deezer-live-login.mjs .env <captures> <profil>` puis `deezer-live-play.mjs <captures> <profil>` (avec `make dev` lancé). Le profil garde la connexion Deezer ; la session Deezy, elle, est perdue à chaque redémarrage de l'API.

## 1. Application du hackathon (Authorization Code + PKCE)

- Pour connecter un utilisateur, appeler GraphQL et lire la musique avec le SDK. **Aucun client secret.**
- Client ID, App ID : `track1/.env`.
- Scope : `all`.
- Redirect URI : `http://localhost:3000/callback`.
  → la connexion Deezer se fait sur le laptop de la Scène en ouvrant **`http://localhost:3000`** (pas via le proxy `:8080` ni le tunnel). Il faudra une route Next `app/callback/`.

## 2. Installation du SDK (registre privé JFrog)

Paquets : `@deezer/sdk-auth` et `@deezer/sdk-player`.

```bash
# 1. Registre pour le scope @deezer
npm config set @deezer:registry https://deezerpps.jfrog.io/artifactory/api/npm/web-sdk/
# 2. Connexion (identifiants JFrog fournis par Deezer, sur le portail)
npm login --scope=@deezer --registry=https://deezerpps.jfrog.io/artifactory/api/npm/web-sdk/
# 3. Installation (dans le dépôt : pnpm, paquet web)
pnpm --filter web add @deezer/sdk-auth @deezer/sdk-player
```

⚠️ `npm login` écrit un jeton dans `~/.npmrc` (hors du dépôt) : **ne jamais commiter un `.npmrc` contenant un jeton.**

## 3. Authentification (`@deezer/sdk-auth`)

Règles :
- **Une seule instance** de `Auth` dans toute l'app (contexte React au sommet de l'app).
- Créer l'instance **après** la connexion de l'utilisateur, une fois les jetons valides obtenus.

```ts
const authInstance = new Auth({
  host: "https://auth.deezer.com",
  customFetch, // optionnel
});
```

| Paramètre | Type | | Description |
|---|---|---|---|
| `host` | string | requis | Hôte du service d'authentification |
| `customFetch` | `typeof fetch` | optionnel | Fetch décoré (métriques…). Défaut : `fetch` |
| `tokenOutputType` | `QUERY_PARAMS_TYPE` (c ou p) | optionnel | Sortie du JWT. Défaut : `PAYLOAD` |
| `refreshTokenOutputType` | `QUERY_PARAMS_TYPE` (c ou p) | optionnel | Sortie du refresh token. Défaut : `COOKIE` |
| `requestDelay` | number | optionnel | Marge (s) avant expiration du jeton. Défaut : 15 |

Méthodes :

| Méthode | Signature | Rôle |
|---|---|---|
| `getToken` | `() => Promise<string \| null>` | JWT valide (cache ou service). `null` si `tokenOutputType` = COOKIE |
| `invalidateCurrentToken` | `() => void` | Force l'invalidation du jeton en cache (à appeler si GraphQL répond « JWT invalide ») |
| `logout` | `() => Promise<void>` | Invalide JWT et refresh token |
| `loginAsPartner` | `(partnerToken) => Promise<…>` | Connexion partenaire ; stocke un refresh token en cookie |

**Safari (iPhone, Mac) bloque souvent le cookie de renouvellement** → stocker le refresh token ailleurs :

```ts
import Auth, { Storage, LocalStorageRefreshTokenStorage, QUERY_PARAMS_TYPE } from "@deezer/sdk-auth";

const storage = new Storage();
const authInstance = new Auth({
  host: "auth.deezer.com",
  refreshTokenOutputType: QUERY_PARAMS_TYPE.PAYLOAD,
  refreshTokenCache: storage.isStorageSupported
    ? new LocalStorageRefreshTokenStorage(storage)
    : undefined,
});
```

## 4. Lecteur (`@deezer/sdk-player`)

⚠️ Pour changer la configuration par défaut, appeler `DeezerSdk.configurePlayer()` **avant tout accès au lecteur** (appliqué une seule fois, au premier usage).
⚠️ Garder une référence explicite à chaque callback (sinon ramassé par le GC) ; chaque `subscribe…` a son `unsubscribe…`.
ℹ️ Avec les publicités, la plupart des capacités renvoient `false` (le compte Premium évite ce cas).

**Actions**

| API | Rôle |
|---|---|
| `play()` / `pause()` | Lecture / pause du contenu courant |
| `next()` / `previous()` | Titre suivant / précédent de la file |
| `seek(positionInSeconds)` | Aller à une position du titre courant |
| `goTo(index, startPositionInSeconds)` | Sauter au titre `index` de la file, à la position donnée |
| `volume` | Volume, fraction du volume système, `[0.0, 1.0]` |
| `setPlaybackSpeed(x)` / `getPlaybackSpeed()` | Vitesse 0 à 5 : **interdit pour la musique** |
| `canPlay()`, `canPause()`, `canSeek()`, `canNext()`, `canPrevious()`, `canSetPlaybackSpeed()` | Capacités |

**Informations de lecture**

| API | Rôle |
|---|---|
| `getPlaybackState()` / `subscribeOnPlaybackStateChanged(cb)` | État de lecture |
| `subscribeOnPlaybackProgress(cb)` | Progression (position) |
| `getCurrentPosition()`, `getBufferedPosition()`, `getDuration()` | Positions et durée, en secondes |
| `subscribeOnCurrentMediaChanged(cb)` | Changement de titre |
| `subscribeOnPlayerError(cb)` | Erreurs |
| `subscribeOnPlayerLimitation(listener)` | Limitations (contenu restreint…) |

**File d'attente** (méthodes asynchrones, callback = file mise à jour ou `QueueException`)

| API | Rôle |
|---|---|
| `setQueue(playable, callback, index)` | Remplace la file, démarre à `index` (0 par défaut) |
| `add(playable, callback, index)` | Insère à `index` (fin par défaut) |
| `removeAt(index, callback)` | Retire un titre |
| `canEdit()` | La file est-elle modifiable ? |
| `subscribeOnQueueUpdated(cb)` | Mises à jour de la file |
| `getCurrentIndex()`, `getCurrentMedia()`, `getAllMedia()` | Contenu de la file |
| `canShuffle()`, `isShuffled()`, `setShuffle(b)`, `subscribeOnShuffleStateChanged(cb)` | Aléatoire |
| `getAllowedRepeatModes()`, `getRepeatMode()`, `setRepeatMode(m)`, `subscribeOnRepeatModeChanged(cb)` | Répétition |

**Réglages** : `audioQuality`, `updateAudioQuality(q)` (renvoie la qualité réellement appliquée), `isVolumeNormalizationEnabled` (normalisation du volume entre titres : **à activer** pour des enchaînements homogènes).

## 5. API GraphQL (entités principales)

Endpoint : **non fourni dans les pages copiées** (voir le guide de démarrage du hackathon). Le JWT vient de `authInstance.getToken()`.

**Track** : `id`, `title`, `duration`, `gain`, `bpm`, `popularity`, `releaseDate`, `album`, `contributors`, `contributorDisplayNames`, `isExplicit`, `relatedTracks`, `userUploadInfo`, `isFavorite`, `isBannedFromRecommendation`, `recommendedTracks`.

```graphql
query bad_guy_track_information {
  track(trackId: "655095912") {
    id title duration gain bpm popularity releaseDate
    album { displayTitle id cover { large: urls(pictureRequest: { width: 500, height: 500 }) } }
    contributors(roles: [MAIN, FEATURED]) { edges { node { ... on Artist { name } } } }
    isExplicit
    relatedTracks(first: 1) { edges { node { title } } }
    isFavorite isBannedFromRecommendation
  }
}
```

**Artist** : `id`, `name`, `fansCount`, `bio`, `picture`, `url`, `hasPartialDiscography`, `hasSmartRadio`, `isDummyArtist`, `relatedArtist`, `isPictureFromReliableSource`, `isFavorite`, `isBannedFromRecommendation`, `albums`, `topTracks`, `exclusions`.

```graphql
query Billie_Eilish_artist_information {
  artist(artistId: "9635624") {
    id name fansCount
    relatedArtist { edges { node { id name } } }
    isBannedFromRecommendation
    topTracks(first: 10) { edges { node { id title } } }
  }
}
```

**Album** : `id`, `displayTitle`, `url`, `type`, `subtypes { isLive isStudio isCompilation }`, `cover`, `label`, `producerLine`, `copyright`, `duration`, `contributors`, `releaseDate`, `fansCount`, `isExplicit`, `isFavorite`, `tracks`, `rawTracks`, `discsCount`, `tracksCount`.

**Playlist** : `id`, `title`, `description`, `isPrivate`, `isCollaborative`, `isCharts`, `isFromFavoriteTracks`, `isEditorialized`, `owner`, `linkedArtist`, `picture`, `estimatedTracksCount`, `estimatedDuration`, `creationDate`, `lastModificationDate`, `fansCount`, `isFavorite`, `tracks`.

**Favoris de l'utilisateur connecté** : `me { favorites { estimatedArtistsCount artists { … } tracks(first: 10) { … } albums { … } playlists { … } } }`.

## 6. Recherche (GraphQL `search`)

Catégories : titres, albums, artistes, playlists, podcasts, genres, Flow ; plus un `topResult`, une `queryCorrection` (« Vouliez-vous dire… ? ») et des `suggestions`.

```graphql
query Search {
  search(query: "beatles") {
    queryCorrection { revisedQuery }
    topResult { content { __typename ...ArtistResult ...TrackResult } }
    results {
      artists(first: 10) { edges { node { ...ArtistResult } } }
      tracks(first: 10) { edges { node { ...TrackResult } } }
    }
  }
}
fragment ArtistResult on Artist { id name }
fragment TrackResult on Track { id title }
```

Utile pour Deezy : `queryCorrection` corrige les noms d'artistes mal transcrits par la reconnaissance vocale (« Dafte Punk » → « Daft Punk ») pendant l'onboarding des goûts.

Autres pages de la doc (non copiées) : Infinite Streams, Smart Track List, Personalised Recommendations, Onboarding for instant reco, Charts, Playlist management, Player actions, User Personal library management, User settings.
