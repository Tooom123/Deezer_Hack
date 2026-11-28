"""Interface LLM ``complete_json(schema, prompt)`` : règles locales + squelettes réels."""

from __future__ import annotations

from typing import Any, Protocol

from ..settings import Settings


class LLMAdapter(Protocol):
    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]: ...


class RulesLLM:
    """Adaptateur factice sans clé API : la logique est gérée par ``intents`` et ``dj_voice``."""

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        return {"ok": True, "engine": "rules", "prompt": prompt[:120], "schema": bool(schema)}


class AnthropicLLM:
    """Squelette Anthropic (Messages API) à brancher avec ``ANTHROPIC_API_KEY``."""

    def __init__(self, api_key: str, model: str) -> None:
        self.api_key = api_key
        self.model = model

    async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
        raise NotImplementedError(
            "Adaptateur Anthropic prêt à brancher : utiliser l'API Messages "
            "(https://docs.anthropic.com/en/api/messages) avec sortie structurée JSON."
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
    if settings.llm == "anthropic" and settings.anthropic_api_key:
        return AnthropicLLM(settings.anthropic_api_key, settings.anthropic_model)
    if settings.llm == "openai" and settings.openai_api_key:
        return OpenAILLM(settings.openai_api_key, settings.openai_model)
    if settings.llm == "mistral" and settings.mistral_api_key:
        return MistralLLM(settings.mistral_api_key, settings.mistral_model)
    return RulesLLM()
