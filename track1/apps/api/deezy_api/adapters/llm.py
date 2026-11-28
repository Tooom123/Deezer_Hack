"""Interface LLM ``complete_json(schema, prompt)`` : règles, petit modèle local (Ollama), Anthropic."""

from __future__ import annotations

import contextlib
import json
from typing import Any, Protocol

from ..settings import Settings


class LLMAdapter(Protocol):
    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]: ...


class RulesLLM:
    """Adaptateur factice sans clé API : la logique est gérée par ``intents`` et ``dj_voice``."""

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        return {"ok": True, "engine": "rules", "prompt": prompt[:120], "schema": bool(schema)}


class LLMError(RuntimeError):
    """Échec d'un appel LLM (réseau, quota, refus, sortie invalide). Message sans secret."""


class AnthropicLLM:
    """Claude via l'API Messages, sortie JSON garantie par ``output_config.format``.

    Usage : routage d'intention et petites répliques ; appels courts, effort ``low`` pour la
    latence (le DJ doit répondre en moins d'une seconde après la fin de parole).
    """

    def __init__(
        self,
        api_key: str,
        model: str,
        *,
        timeout_s: float = 8.0,
        effort: str = "low",
        client: Any | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.effort = effort
        self._client = client
        self._timeout_s = timeout_s

    def client(self) -> Any:
        if self._client is None:
            from anthropic import AsyncAnthropic

            # Clé vide : le SDK cherche lui-même ANTHROPIC_API_KEY puis le profil ``ant auth login``
            self._client = AsyncAnthropic(
                api_key=self.api_key or None, timeout=self._timeout_s, max_retries=1
            )
        return self._client

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        import anthropic

        try:
            response = await self.client().messages.create(
                model=self.model,
                max_tokens=1024,
                messages=[{"role": "user", "content": prompt}],
                output_config={
                    "effort": self.effort,
                    "format": {"type": "json_schema", "schema": schema},
                },
            )
        except anthropic.AuthenticationError as exc:
            raise LLMError("clé Anthropic refusée") from exc
        except anthropic.RateLimitError as exc:
            raise LLMError("quota Anthropic atteint") from exc
        except anthropic.APIStatusError as exc:
            detail = str(getattr(exc, "message", "") or "")
            hint = " : crédit insuffisant" if "credit balance" in detail.lower() else ""
            raise LLMError(f"API Anthropic HTTP {exc.status_code}{hint}") from exc
        except (anthropic.APIConnectionError, anthropic.APITimeoutError) as exc:
            raise LLMError("API Anthropic injoignable") from exc
        except TypeError as exc:  # aucune clé ni profil : le SDK refuse avant l'appel
            raise LLMError("clé Anthropic absente") from exc

        if response.stop_reason == "refusal":
            raise LLMError("requête refusée par le modèle")
        if response.stop_reason == "max_tokens":
            raise LLMError("réponse tronquée (max_tokens)")
        text = next((b.text for b in response.content if b.type == "text"), "")
        try:
            data = json.loads(text)
        except json.JSONDecodeError as exc:
            raise LLMError("sortie JSON invalide") from exc
        if not isinstance(data, dict):
            raise LLMError("sortie JSON inattendue")
        return data


class OllamaLLM:
    """Petit modèle open source en local via Ollama (gratuit, hors ligne) : ``LLM=ollama``.

    Sert seulement à comprendre une phrase que les regex ne reconnaissent pas et à la router
    vers la bonne commande (sortie JSON contrainte par le schéma, ``format`` d'Ollama).
    Modèle par défaut : ``qwen2.5:1.5b`` (environ 1 Go, multilingue, tourne sur le CPU du
    portable). Installation : ``ollama pull qwen2.5:1.5b``. Doc : https://docs.ollama.com/api
    """

    def __init__(
        self,
        url: str,
        model: str,
        *,
        timeout_s: float = 8.0,
        client: Any | None = None,
    ) -> None:
        self.url = url.rstrip("/")
        self.model = model
        self._timeout_s = timeout_s
        self._client = client

    def client(self) -> Any:
        if self._client is None:
            import httpx

            self._client = httpx.AsyncClient(timeout=self._timeout_s)
        return self._client

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        import httpx

        body = {
            "model": self.model,
            "messages": [{"role": "user", "content": prompt}],
            "format": schema,
            "stream": False,
            "keep_alive": "2h",  # modèle gardé en mémoire : pas de rechargement entre deux phrases
            "options": {"temperature": 0, "num_predict": 96},
        }
        try:
            res = await self.client().post(f"{self.url}/api/chat", json=body)
        except httpx.HTTPError as exc:
            raise LLMError("Ollama injoignable (lancer « ollama serve »)") from exc
        if res.status_code == 404:
            raise LLMError(f"modèle {self.model} absent (ollama pull {self.model})")
        if res.status_code >= 400:
            raise LLMError(f"Ollama HTTP {res.status_code}")
        try:
            text = res.json()["message"]["content"]
            data = json.loads(text)
        except (KeyError, ValueError, TypeError) as exc:
            raise LLMError("sortie JSON invalide") from exc
        if not isinstance(data, dict):
            raise LLMError("sortie JSON inattendue")
        return data

    async def warmup(self) -> None:
        """Charge le modèle en mémoire au démarrage (le premier appel serait sinon lent)."""
        with contextlib.suppress(Exception):  # l'échauffement est facultatif
            await self.client().post(
                f"{self.url}/api/generate",
                json={"model": self.model, "prompt": "", "keep_alive": "2h"},
            )


class OpenAILLM:
    """Squelette OpenAI (Responses / Chat Completions JSON) à brancher avec ``OPENAI_API_KEY``."""

    def __init__(self, api_key: str, model: str) -> None:
        self.api_key = api_key
        self.model = model

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        raise NotImplementedError(
            "Adaptateur OpenAI prêt à brancher : utiliser Structured Outputs "
            "(https://platform.openai.com/docs/guides/structured-outputs)."
        )


class MistralLLM:
    """Squelette Mistral (Chat Completions JSON) à brancher avec ``MISTRAL_API_KEY``."""

    def __init__(self, api_key: str, model: str) -> None:
        self.api_key = api_key
        self.model = model

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        raise NotImplementedError(
            "Adaptateur Mistral prêt à brancher : utiliser JSON Mode "
            "(https://docs.mistral.ai/capabilities/structured-output/)."
        )


def make_llm(settings: Settings) -> LLMAdapter:
    if settings.llm == "ollama":
        return OllamaLLM(settings.ollama_url, settings.ollama_model)
    if settings.llm == "anthropic":
        # Sans ANTHROPIC_API_KEY dans .env, le SDK utilise le profil ``ant auth login``
        return AnthropicLLM(settings.anthropic_api_key, settings.anthropic_model)
    if settings.llm == "openai" and settings.openai_api_key:
        return OpenAILLM(settings.openai_api_key, settings.openai_model)
    if settings.llm == "mistral" and settings.mistral_api_key:
        return MistralLLM(settings.mistral_api_key, settings.mistral_model)
    return RulesLLM()
