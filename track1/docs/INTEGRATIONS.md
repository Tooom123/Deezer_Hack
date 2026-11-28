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

## Gradium (TTS & ASR temps réel)

Implémenté dans `apps/api/deezy_api/adapters/gradium.py` d'après la documentation officielle (`https://gradium.ai/llm.txt`) :

- **TTS** : WebSocket `wss://api.gradium.ai/api/speech/tts`, en-tête `x-api-key`, séquence `setup → text → end_of_stream`, réception des chunks `audio` en base64.
- **ASR** : WebSocket `wss://api.gradium.ai/api/speech/asr`, en-tête `x-api-key`, envoi des trames PCM base64 puis `end_of_stream`.
- **Keyword boost** : le nom exact du paramètre de keyword boost n'étant pas documenté dans `https://gradium.ai/llm.txt`, `GradiumASR.transcribe(..., keyword_boost=...)` lève explicitement une `NotImplementedError` qui cite la documentation plutôt que d'inventer un champ d'API.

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
- `AnthropicLLM`, `OpenAILLM`, `MistralLLM` : squelettes explicites levant `NotImplementedError` avec le lien vers la documentation officielle respective.

## VAD côté téléphone (`@ricky0123/vad-web`)

Implémenté dans `apps/web/src/lib/voice/vad.ts` : tente d'initialiser Silero VAD (`MicVAD.new`) et bascule automatiquement sur un détecteur d'enveloppe RMS Web Audio si les assets ONNX/WASM ne sont pas servis localement.
