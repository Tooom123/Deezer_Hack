"""Petit modèle local (Ollama) : requête, sortie JSON, erreurs claires, routage d'intention."""

import json

import httpx
import pytest

from deezy_api.adapters.llm import LLMError, OllamaLLM
from deezy_api.services.intents import INTENT_SCHEMA, route_with_llm


def _llm(handler) -> OllamaLLM:  # type: ignore[no-untyped-def]
    client = httpx.AsyncClient(transport=httpx.MockTransport(handler))
    return OllamaLLM("http://ollama.test", "qwen2.5:1.5b", client=client)


@pytest.mark.asyncio
async def test_requete_contrainte_par_le_schema() -> None:
    seen: dict[str, object] = {}

    def handler(req: httpx.Request) -> httpx.Response:
        seen.update(json.loads(req.content))
        out = {"intent": "skip", "to": "", "lang": ""}
        return httpx.Response(200, json={"message": {"content": json.dumps(out)}})

    parsed = await route_with_llm(_llm(handler), "change de son s'il te plait", ["Inès"])
    assert parsed is not None and parsed.name == "skip"
    assert seen["model"] == "qwen2.5:1.5b"
    assert seen["format"] == INTENT_SCHEMA
    assert seen["stream"] is False
    # la phrase de l'invité est à la fin du prompt (début identique entre deux appels)
    content = seen["messages"][0]["content"]  # type: ignore[index]
    assert content.rstrip().endswith("« change de son s'il te plait »")


@pytest.mark.asyncio
async def test_langue_sans_mot_de_langue_ignoree() -> None:
    def handler(req: httpx.Request) -> httpx.Response:
        out = {"intent": "langue", "to": "", "lang": "fr"}
        return httpx.Response(200, json={"message": {"content": json.dumps(out)}})

    assert await route_with_llm(_llm(handler), "il fait chaud ici", []) is None
    parsed = await route_with_llm(_llm(handler), "parle en français", [])
    assert parsed is not None and parsed.args == {"lang": "fr"}


@pytest.mark.asyncio
async def test_erreurs_lisibles() -> None:
    def absent(req: httpx.Request) -> httpx.Response:
        return httpx.Response(404, json={"error": "model not found"})

    with pytest.raises(LLMError, match="ollama pull"):
        await _llm(absent).complete_json({}, "x")

    def down(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError("refusé")

    with pytest.raises(LLMError, match="injoignable"):
        await _llm(down).complete_json({}, "x")

    def garbage(req: httpx.Request) -> httpx.Response:
        return httpx.Response(200, json={"message": {"content": "pas du json"}})

    with pytest.raises(LLMError, match="JSON"):
        await _llm(garbage).complete_json({}, "x")
