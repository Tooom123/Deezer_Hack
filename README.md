# Deezy : le DJ qui regarde la salle

<p align="center">
  <img src="track1/docs/media/deezy.gif" alt="Deezy : l'accueil et sa piste 3D, la soirée qu'on nomme sur la TV, puis la Scène où les persos des invités dansent et s'illuminent quand la salle s'enflamme" width="720" />
</p>

> **Vous faites la fête. Deezy fait le reste.**
> Hackathon Deezer × Unaite × Gradium, 28-29 novembre 2026, Paris. **Notes pour le jury : [JURY.md](JURY.md).**

Les invités scannent un QR, donnent leur prénom, et leur perso danse sur la TV. Leurs téléphones mesurent à quel point la salle bouge **ensemble**. Deezy choisit la suite avec les goûts de tout le monde et enchaîne des titres complets du catalogue Deezer. Un DJ vocal (ElevenLabs) annonce les morceaux, et on lui parle avec Gradium. À la fin, chacun repart avec la playlist « Notre soirée » et sa story.

Le dépôt contient les deux pistes du hackathon :

| Dossier | Piste | Contenu |
|---|---|---|
| [`track1/`](track1/) | New-gen audio experience | **Deezy** (ce README) |
| [`data_challenge/`](data_challenge/) | Data challenge | Continuation de playlists (NDCG@50 / Recall@50), voir [`data_challenge/CLAUDE.md`](data_challenge/CLAUDE.md) |

---

## Ce que fait Deezy

**La soirée**
- **Arrivée sans compte** : on nomme la soirée sur la TV, le QR s'affiche, les invités scannent. Ils donnent un prénom, choisissent un perso (5 persos 3D) et importent leurs goûts : connexion Deezer, Spotify ou Apple Music (simulé), ou une recherche d'artistes.
- **L'ambiance mesurée** : l'accéléromètre de chaque téléphone donne un indice de 0 à 100 qui dit à quel point tout le monde bouge **en même temps**. Le volume, les lumières et l'humeur du décor le suivent : bleu nuit au calme, rouge-orange quand c'est le feu.
- **Le DJ** :
  - **Musique** : titres complets via le SDK Deezer, sans jamais couper un morceau.
  - **Choix de la suite** : il prend les goûts de toute la salle et apprend en direct ce qui la fait bouger (le Flair).
  - **Voix** : ElevenLabs, avec une énergie qui suit l'ambiance. Il présente le titre suivant sur la fin du titre en cours.
- **Parler au DJ** : un bouton sur le téléphone (transcription Gradium) ou du texte. Exemples : « blind test », « mets du PNL », « suivant ».
- **Blind test** multijoueur : le buzzer, c'est la voix.

**La Scène (TV)**
- Une piste disco en 3D : dalles LED au tempo, boule à facettes, fumée, projecteurs.
- Les persos des invités dansent dessus, et un perso très en forme s'illumine (aura).

**Après**
- Wrap-up en stories.
- Playlist « Notre soirée » enregistrée sur Deezer.
- Page de la soirée avec titres, photos et podium.

| Écran | Route |
|---|---|
| App Deezer (maquette) : accueil, lancer la soirée, profil, playlists | `/` (redirige vers `/app`) |
| Ancien accueil (créer une soirée) | `/landing` |
| Scène, à ouvrir sur la TV | `/stage/[code]` |
| Téléphone des invités (Soirée · direct · Profil) | `/join/[code]` |
| Régie | `/console/[code]` |
| App Deezer reconstituée (onglet « Soirée » de l'hôte) | `/app` |
| Page d'une soirée, wrap-up | `/night/[id]`, `/night/[id]/wrapped` |

---

## Installation

### 1. Prérequis

| Outil | Version | Installation |
|---|---|---|
| Linux, macOS ou WSL | | Windows natif : voir [`track1/CLAUDE.md`](track1/CLAUDE.md) §7.5 |
| Node.js | ≥ 20 | <https://nodejs.org> |
| pnpm | 9 | `corepack enable && corepack prepare pnpm@9 --activate` |
| uv (gère Python 3.12) | récent | `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Ollama (facultatif) | | <https://ollama.com>, puis `ollama pull qwen2.5:1.5b` (commandes au DJ en langage libre, gratuit et local) |
| cloudflared (facultatif) | | URL HTTPS publique pour les téléphones (`make tunnel`) |

### 2. Récupérer le code et configurer

```bash
git clone git@github.com:Tooom123/Deezer_Hack.git
cd Deezer_Hack/track1
cp .env.example .env
```

**Deezy tourne sans aucune clé** : chaque service a un mode de secours (voix du navigateur, dictée du navigateur, extraits de 30 s, règles au lieu du LLM). Les clés se mettent dans `track1/.env`, qui n'est **jamais commité**. Elles activent la version complète :

| Variable(s) | Sert à | Sans elle |
|---|---|---|
| `JFROG_TOKEN` | Installer le SDK Deezer (registre privé des kits Unaite) | `PLAYER=preview` : extraits de 30 s |
| `DEEZER_CLIENT_ID`, `DEEZER_APP_ID`, `DEEZER_REDIRECT_URI` | Connexion Deezer de la Scène (titres complets, favoris, playlist « Notre soirée ») | Extraits de 30 s, pas de playlist enregistrée |
| `ELEVENLABS_API_KEY`, `ELEVENLABS_VOICE_ID_FR` | Voix du DJ (`TTS=elevenlabs`) | Gradium, sinon la voix du navigateur |
| `GRADIUM_API_KEY` | Transcription du bouton « parler au DJ » et du blind test (`STT=gradium`) ; voix de secours | Dictée du navigateur (Chrome) |
| `OLLAMA_URL`, `OLLAMA_MODEL` | Commandes en langage libre (`LLM=ollama`) | `LLM=rules` (expressions régulières) |
| `ANTHROPIC_API_KEY` | Variante LLM (`LLM=anthropic`) | Idem |

Configuration de la démo complète, dans `track1/.env` :

```dotenv
PLAYER=sdk
TTS=elevenlabs
STT=gradium
LLM=ollama
MOTION=device
CATALOG=deezer_public
```

### 3. Installer et lancer

```bash
make install   # uv sync (API Python) + pnpm install (web, SDK Deezer via JFROG_TOKEN)
make dev       # API :8000 + web :3000 + proxy unique :8080
```

Ouvrir **<http://localhost:8080>** : c'est l'app Deezer (maquette). Sur l'accueil, carte « Nouveau » → « Lancer ma soirée » : donnez un nom à la soirée, le salon affiche le QR, puis « Lancer la musique sur la TV » ouvre la Scène. L'ancien accueil reste sur `/landing` (« Créer une soirée » : la Scène s'ouvre, donnez un nom à la soirée et le QR apparaît).

> **Titres complets (SDK Deezer)** : la connexion Deezer de la Scène ne fonctionne que sur **<http://localhost:3000>**, la seule adresse de retour enregistrée. Ouvrez la Scène à cette adresse et cliquez sur « Connecter Deezer ». La session survit aux redémarrages.

### 4. Faire entrer les téléphones

L'accéléromètre d'un iPhone n'est accessible qu'en **HTTPS**. Deux options :

| Option | Commande | Quand |
|---|---|---|
| Réseau local | `make https` une fois (certificat auto-signé), puis `make dev` : le proxy sert aussi `https://<IP-du-PC>:8443` (accepter l'avertissement sur le téléphone) | Téléphones sur le même Wi-Fi |
| Tunnel public | `make tunnel` (cloudflared) : le QR prend l'URL du tunnel | Wi-Fi qui isole les appareils (fréquent en événement) |

Pour un certificat de confiance sur le réseau local, utilisez `make certs` (mkcert).

### 5. Vérifier

```bash
make test   # pytest (API) + vitest (web)
make lint   # ruff + mypy + eslint + tsc + prettier
make e2e    # Playwright de bout en bout
```

---

## Pour la démo

| Paramètre (sur `/stage/[code]`) | Effet |
|---|---|
| `?ambiance=0..100` | Force l'humeur du décor (calme → feu) |
| `?aura=1` | Allume l'aura de tous les persos |
| `?rendu=2d` / `?rendu=3d` | Force le rendu 2D (machine lente) ou 3D |

- Entre deux répétitions, `/app?reset=1` remet l'app hôte à zéro.
- Couper la voix du DJ après un test : Régie, `flag.set` `dj_voice = false`.

---

## Architecture

```
track1/
├── apps/api/deezy_api/        FastAPI + WebSocket (Python 3.12)
│   ├── protocol.py            source de vérité des messages (→ make gen-protocol)
│   ├── party.py               une soirée : invités, dispatch, tick 4 Hz
│   ├── services/              indice d'ambiance, lecteur, DJ (voix, répliques), Flair, blind test, replay…
│   └── adapters/              catalogue, TTS, STT, LLM : un adaptateur réel et un de secours chacun
├── apps/web/src/              Next.js 15 + React Three Fiber
│   ├── app/                   routes (/, /stage, /join, /console, /app, /night…)
│   ├── components/club/       piste 3D commune (dalles LED, boule, fumée, humeur, aura)
│   ├── components/stage/      la Scène (TV)
│   └── components/remote/     le téléphone des invités
├── packages/protocol/         JSON Schema généré depuis protocol.py
└── scripts/                   proxy unique, tunnel HTTPS, certificats
```

La chaîne en direct : téléphone (accéléromètre, environ 20 Hz) → WebSocket → indice d'ambiance (synchronie entre invités) → choix du titre et lumières → Scène. De bout en bout, la boucle capteur → écran prend environ 125 ms.

Détails :
- [`track1/CLAUDE.md`](track1/CLAUDE.md) : état du projet, décisions, commandes.
- [`track1/docs/INTEGRATIONS.md`](track1/docs/INTEGRATIONS.md) : adaptateurs.
- [`track1/docs/DEEZER_SDK.md`](track1/docs/DEEZER_SDK.md) : SDK Deezer.
- [`track1/TASKS.md`](track1/TASKS.md) : reste à faire.

---

## Règles du hackathon

- Code écrit pendant le hackathon ; bibliothèques et modèles open source.
- **Données Deezer réservées au hackathon** : aucun dataset, jeton ni `.env` dans git (voir [`.gitignore`](.gitignore)).
- Aucun logo Deezer dans l'interface. Deezy est un projet **imaginé pour** Deezer et n'est pas un produit officiel.
