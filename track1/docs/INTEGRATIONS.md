# Intégrations & Adaptateurs

Deezy fonctionne **de bout en bout sans aucune clé API**. Chaque intégration externe est isolée derrière une interface claire avec un adaptateur factice réaliste par défaut et un adaptateur réel (ou squelette documenté) sélectionnable via `.env`.

| Variable `.env` | Défaut (sans clé) | Option réelle | Fichier |
| --- | --- | --- | --- |
| `CATALOG` | `deezer` (API publique + cache `data/cache/catalog.json`) | `deezer` | `apps/api/deezy_api/adapters/catalog_deezer.py` |
| `PLAYER` | `preview` (WebAudio extraits 30 s via proxy `/api/audio/preview/{id}`) | `preview` | `apps/web/src/lib/audio/player.ts` |
| `TTS` | `browser` (`window.speechSynthesis` + ducking WebAudio) | `gradium` | `apps/api/deezy_api/adapters/gradium.py` |
| `STT` | `browser` (Web Speech API + repli texte) | `gradium` | `apps/api/deezy_api/adapters/gradium.py` |
| `LLM` | `rules` (regex FR/PT dans `intents.py`) | `anthropic`, `openai`, `mistral` | `apps/api/deezy_api/adapters/llm.py` |
| `HR` | `sim` (simulateur de pouls) | `ble` (Web Bluetooth `0x2A37`) | `apps/web/src/lib/sensors/hr.ts` |
| `MOTION` | `sim` / `device` (`DeviceMotionEvent` 20 Hz) | `device` | `apps/web/src/lib/sensors/motion.ts` |

## Gradium (TTS & ASR)

Implémenté dans `apps/api/deezy_api/adapters/gradium.py`, vérifié sur la doc officielle (`https://docs.gradium.ai/llms.txt`, 28/11/2026). Activer avec `TTS=gradium`, `STT=gradium` et `GRADIUM_API_KEY` dans `track1/.env`.

- **Voix du DJ (TTS)** : `POST https://api.gradium.ai/api/speech/tts` (en-tête `x-api-key`, `output_format: "wav"`, `only_audio: true`). `DjVoice.say` synthétise chaque réplique, la garde en mémoire (64 dernières) et l'envoie dans `dj.say.audioUrl` (`GET /api/tts/{id}.wav`) ; la durée réelle du WAV règle le ducking. Échec ou délai > 6 s → repli automatique sur la voix du navigateur.
- **Voix par défaut** : Armand `F7Iib4MAyHIRed0x` (FR) et Caio `Qit9Oc9fEO9yXsVw` (PT-BR), remplaçables par `GRADIUM_VOICE_ID_FR/PT` (voix créée par Voice Design : `POST /voice-generator/generate` puis `POST /voices/from-embedding`).
- **Bouton « parler au DJ » (ASR)** : le téléphone envoie `voice.audio` (PCM 16 bits LE mono **24 kHz**, base64, `utterance`, `purpose` = `command` | `answer` | `taste`, `seq`, puis `final: true`). `services/voice_input.py` assemble, transcrit via `wss://api.gradium.ai/api/speech/asr` (`setup` avec `input_format: "pcm_24000"`, `json_config.language`, attente de `ready`, trames de 80 ms, `end_of_stream`), renvoie `voice.transcript` au téléphone, puis réinjecte le texte en `intent.text` (commande) ou `game.answer` (blind test).
- **Mots-clés boostés** : `json_config.keywords = {"words": [...], "boost": 3}`, un mot par entrée (variantes minuscule et sans accent), 500 au maximum. Boostés : commandes (« Deezy », « blind test »…), prénoms des invités, artistes aimés, titre et artiste de la manche en cours.
- **Fin de tour sémantique** : `turn_has_probably_ended()` (recette officielle : horizon le plus long, `inactivity_prob > 0.5`), prête pour un mode d'écoute continue (« Hé Deezy »).
- **Sans clé** : rien ne change, le téléphone garde la reconnaissance du navigateur (`intent.text`).

## Mot d'activation « Hé Deezy » et openWakeWord

- **Par défaut** : reconnaissance continue Web Speech API côté Scène (`apps/web/src/lib/voice/wakeWord.ts`), activable d'un clic sur la Scène.
- **Emplacement openWakeWord** : documenté dans `wakeWord.ts` pour brancher un `AudioWorklet` + modèle ONNX `hey_deezy.onnx` côté navigateur qui ouvre ensuite le flux Gradium ASR dès que le score dépasse `0,65`.

## LLM (Anthropic, OpenAI, Mistral)

Interface commune dans `apps/api/deezy_api/adapters/llm.py` :

```python
class LLMAdapter(Protocol):
    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]: ...
```

- `RulesLLM` : actif par défaut sans clé.
- **`AnthropicLLM` (réel)** : SDK officiel `anthropic` (`AsyncAnthropic`), API Messages avec **sortie structurée** (`output_config.format = {type: "json_schema", schema}`) : le JSON respecte le schéma. Effort `low` pour la latence, délai 8 s, 1 nouvel essai. Refus, troncature, JSON invalide ou erreur réseau → `LLMError` (jamais de clé dans le message). Activer avec `LLM=anthropic` + `ANTHROPIC_API_KEY` ; modèle : `ANTHROPIC_MODEL` (défaut du projet : `claude-haiku-5-5`, rapide pour le routage).
- **Routage d'intention** (`services/intents.py`) : les regex FR/PT d'abord (instantané) ; si rien ne correspond, `route_with_llm` envoie la phrase et les prénoms des invités avec un schéma strict (`intent` ∈ blindtest, skip, calmer, danser, dedicace, statues, langue, replay, veto, none ; `to` ; `lang`). LLM indisponible → la commande est simplement journalisée comme non reconnue.
- `OpenAILLM`, `MistralLLM` : squelettes (`NotImplementedError`).

## VAD côté téléphone (`@ricky0123/vad-web`)

Implémenté dans `apps/web/src/lib/voice/vad.ts` : tente d'initialiser Silero VAD (`MicVAD.new`) et bascule automatiquement sur un détecteur d'enveloppe RMS Web Audio si les assets ONNX/WASM ne sont pas servis localement.
