# Intégrations & adaptateurs (état du 28/11, soir)

Chaque intégration externe est isolée derrière un adaptateur, choisi par `track1/.env`. **Tout fonctionne aussi sans clé** (adaptateurs factices ou navigateur), et chaque service réel a un repli automatique.

| Variable `.env` | Configuration de la soirée | Repli / sans clé | Fichiers |
| --- | --- | --- | --- |
| `CATALOG` | `deezer_public` (API publique + cache `data/cache/catalog.json`) | `fixtures` (hors ligne) | `adapters/catalog_deezer.py`, `services/catalog.py` |
| `PLAYER` | **`sdk`** : titres complets, compte Premium de la Scène (`@deezer/sdk-player`) | `preview` : extraits 30 s WebAudio | `deezer_auth.py`, `web/src/lib/audio/{sdkPlayer,deezerSession,player}.ts` |
| `TTS` | **`elevenlabs`** : voix du DJ ElevenLabs v4, Gradium en secours | `gradium`, puis `browser` (`speechSynthesis`) | `adapters/elevenlabs.py`, `adapters/gradium.py`, `services/dj_voice.py` |
| `STT` | **`gradium`** : transcription du bouton parler et du buzzer | `browser` (Web Speech API) | `adapters/gradium.py`, `services/voice_input.py` |
| `LLM` | **`ollama`** : petit modèle open source local (`qwen2.5:1.5b`), gratuit | `rules` (regex FR/PT) ; `anthropic` possible (payant) | `adapters/llm.py`, `services/intents.py` |
| `MOTION` | `device` (`DeviceMotionEvent` 20 Hz + Wake Lock) | `sim` | `web/src/lib/sensors/motion.ts` |
| `HR` | *plus utilisé* (pas de capteur cardiaque, retiré de l'interface) | | |

Chemins relatifs à `apps/api/deezy_api/` sauf mention `web/`.

## Deezer : connexion, lecteur SDK, GraphQL

Détails, réponses de la doc et résultats des tests réels : [DEEZER_SDK.md](DEEZER_SDK.md).

- **Connexion PKCE** (`deezer_auth.py`, d'après le kit officiel) : `/api/deezer/{session,login,callback,token,refresh,logout,pipe,media}`. Les jetons restent côté serveur (cookie HttpOnly + CSRF). Les sessions sont **persistées** dans `data/secrets/deezer_sessions.json` (0600, ignoré par git) : un redémarrage de l'API ne déconnecte plus. Callback enregistré : exactement `http://localhost:3000/callback`, donc **seule la Scène** (ouverte sur `localhost:3000`) se connecte.
- **Lecteur** (`web/src/lib/audio/sdkPlayer.ts`) : même interface que le lecteur d'extraits. Transitions par fondu de volume à l'heure serveur ; départ en cours de titre par `goto(0, s)` (blind test) ; ducking -12 dB via `setVolume` ; lumières au **BPM officiel** (GraphQL `track.bpm`). Relais CDN : `cdnt-stream` et `f-cdnt-stream.dzcdn.net`.
- **Durée jouée** : `SDK_TRACK_SECONDS` (**0 = titre complet**, par défaut). Les titres vont jusqu'au bout.
- **GraphQL côté serveur** (`deezer_auth().party_query`) :
  - favoris du compte → goûts des invités (`services/taste.py`, cache 5 min, repli suggestions) ;
  - `isBannedFromRecommendation` (titre + artiste principal) → titres écartés par le DJ (`services/player.py`). L'API n'a **pas** de drapeau « IA » ;
  - playlist « Notre soirée » (`services/deezer_playlist.py` : `createPlaylist` + `addTracksToPlaylist`, schéma vérifié par introspection), depuis le replay.
- **QR code** : `PUBLIC_URL`, sinon le tunnel, sinon **l'IP locale du proxy** (`http://<ip>:8080`), pour que les téléphones rejoignent même quand la Scène est sur `localhost:3000`. Le tunnel HTTPS reste conseillé (accéléromètre iPhone).

## Voix du DJ : hybride ElevenLabs + Gradium

Choix du 28/11 : **ElevenLabs pour la voix du DJ** (balises d'émotion, voix projetée), **Gradium pour l'écoute** (transcription, mots-clés, fin de tour, FR/PT) et en secours.

- **Chaîne de moteurs** (`DjVoice.tts_engines`) : ElevenLabs → Gradium → voix du navigateur. Un moteur en échec (réseau, quota, clé) passe au suivant sans interrompre la soirée.
- **ElevenLabs** (`adapters/elevenlabs.py`, doc vérifiée) : `POST /v1/text-to-speech/{voice_id}?output_format=wav_24000`, en-tête `xi-api-key`, modèle **`eleven_v4`**. Voix FR : **Simon** (`mvhJVdVoTWVUtL4keT7W`, bibliothèque partagée, la plus expressive du casting : dynamique 15 à 17 dB). Pas de voix PT ElevenLabs : le portugais passe par Gradium.
  - **Balises selon l'énergie** : `[excited]` (chaud), `[shouting]` (feu) ; stabilité 0,45 → 0,20, style 0,5 → 0,8, débit 1,05 → 1,15.
  - **Mots qui durent** (`stretch_words`) : « Bliiiind teeeest » toujours ; cris du DJ (allez, ouais, yes, énorme, ça part, c'est parti, wouhou, boum, dédicace, bruit) en mode feu ; 2 mots maximum par réplique. Testé : compris par la transcription ; les tirets cassent le mot (écartés). Les sous-titres gardent l'orthographe normale.
- **Gradium TTS** (`adapters/gradium.py`) : REST `POST /api/speech/tts` (WAV). Voix FR « A » (`GRADIUM_VOICE_ID_FR`, Voice Design), PT Caio. Réglage issu d'un balayage mesuré : `temp` 1,15 → 1,25, `padding_bonus` -1,26 → -1,5 (au-delà : plus rien à gagner, Gradium bafouille). Gradium varie d'une prise à l'autre → **meilleure prise sur 3** (`services/dj_takes.py`, pire prise +19 %).
- **Énergie** (`DjVoice.energy`) : plancher **0,7** (jamais mou), monte avec l'indice d'unisson, la piste, la courbe de soirée et les moments forts ; deux paliers (« chaud » 0,8 / « feu » 1,0) pour réutiliser les prises.
- **Répliques** (`services/dj_lines.py`) : style club, phrases courtes, exclamations ; ≥ 15 FR et ≥ 5 PT par événement ; interjections sans doublon ; élision automatique (« d'Angèle »).
- **Cache des prises** (`data/cache/dj_takes/`, ignoré par git) : les répliques fixes sont **pré-générées** (`uv run python scripts/pregen_dj.py fr`, 268 répliques ElevenLabs le 28/11) et servies instantanément.

## Gradium : écoute (ASR)

- **Bouton « parler au DJ » et buzzer du blind test** : le téléphone envoie `voice.audio` (PCM 16 bits LE mono **24 kHz**, base64, `utterance`, `purpose` = `command` | `answer` | `taste`, `seq`, puis `final: true`). `services/voice_input.py` transcrit (`wss://api.gradium.ai/api/speech/asr`, `input_format: "pcm_24000"`, `json_config.language`, `ready`, trames 80 ms), renvoie `voice.transcript`, puis réinjecte en `intent.text` ou `game.answer`.
- **Mots-clés boostés** : `json_config.keywords = {"words": [...], "boost": 3}` (un mot par entrée, variantes sans accent, 500 max) : commandes, prénoms, artistes, titre et artiste de la manche.
- **« Dizzy » → « Deezy »** : normalisé dans les transcriptions et le mot d'activation (`fix_brand`).
- **Limite de la clé : 3 sessions ASR simultanées** (mesuré). Au-delà, les transcriptions font la queue (sémaphore + nouvel essai) : 6/6 réussies en charge.
- **Fin de tour sémantique** : `turn_has_probably_ended()` (horizon le plus long, `inactivity_prob > 0,5`).

## LLM : petit modèle local (Ollama), gratuit

- **Choix du 28/11 : pas d'API payante.** `LLM=ollama` : `OllamaLLM` appelle Ollama sur le portable (`POST /api/chat`, `format` = schéma JSON, température 0, `keep_alive` 2 h). Modèle : `OLLAMA_MODEL=qwen2.5:1.5b` (environ 1 Go, multilingue, CPU). Installation : `ollama pull qwen2.5:1.5b`.
- **Rôle** : seulement comprendre une phrase que les regex ne reconnaissent pas et la router vers la bonne commande (`route_with_llm`), plus l'extraction d'artistes d'une phrase (`taste.extract_tastes`).
- **Mesures (28/11, CPU 12 cœurs, sans GPU)** : 12 phrases libres sur 12 bien routées, **1,3 s en médiane**. Le prompt met la partie fixe d'abord (consignes et exemples) et la phrase de l'invité à la fin, pour profiter du cache de préfixe d'Ollama. Le modèle et ce début de prompt sont chargés dès l'ouverture d'une soirée (échauffement).
- **Garde-fou** : une intention « langue » n'est acceptée que si la phrase contient un mot de langue.
- **Repli** : Ollama arrêté ou modèle absent → erreur claire dans les logs, et les regex FR/PT continuent de couvrir les commandes prévues. `LLM=anthropic` (Haiku) reste disponible, mais il est facturé à part de l'abonnement Claude.

## Mot d'activation « Hé Deezy »

Bonus en mode calme : reconnaissance continue du navigateur côté Scène (`web/src/lib/voice/wakeWord.ts`). Le mode principal reste le **bouton « parler au DJ »** sur le téléphone (micro proche, pas d'écho de l'enceinte).

## VAD côté téléphone

`web/src/lib/voice/vad.ts` : Silero VAD (`@ricky0123/vad-web`), repli sur un détecteur RMS si les assets ONNX ne sont pas servis.
