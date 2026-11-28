"""Modes dégradés : un service externe tombe en pleine soirée, la soirée continue."""

from __future__ import annotations

import base64
import json
from typing import Any

import pytest

from deezy_api import deezer_auth as da
from deezy_api import protocol as P
from deezy_api.adapters.gradium import GradiumError
from deezy_api.adapters.llm import AnthropicLLM, LLMError
from deezy_api.party import Party
from deezy_api.services import player as pl
from deezy_api.services import taste as taste_service
from deezy_api.services.deezer_playlist import PlaylistError, save_party_playlist


async def _guest(party: Party) -> tuple[Any, list[dict[str, Any]]]:
    out: list[dict[str, Any]] = []

    async def capture(txt: str) -> None:
        out.append(json.loads(txt))

    return await party.connect("guest", capture, None), out


async def _speak(party: Party, client: Any) -> None:
    pcm = base64.b64encode(b"\x01\x00" * 24000).decode()
    await party.dispatch(client, "voice.audio", P.VoiceAudio(utterance="u", seq=0, pcm=pcm))
    await party.dispatch(client, "voice.audio", P.VoiceAudio(utterance="u", seq=1, final=True))


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "failure", [GradiumError("ASR Gradium : réseau"), TimeoutError(), OSError()]
)
async def test_gradium_asr_down_party_continues(
    monkeypatch: pytest.MonkeyPatch, failure: Exception
) -> None:
    party = Party("9001")
    party.settings = party.settings.model_copy(update={"stt": "gradium", "gradium_api_key": "x"})
    vi = party.services["voice_input"]

    class DownASR:
        async def transcribe(self, *_: Any, **__: Any) -> str:
            raise failure

    monkeypatch.setattr(vi, "asr", lambda: DownASR())
    intents: list[str] = []

    async def on_intent(_c: Any, _t: str, data: P.Msg) -> None:
        intents.append(getattr(data, "text", ""))

    party.on("intent.text", on_intent)
    client, out = await _guest(party)
    await _speak(party, client)  # ne lève pas
    import asyncio

    await asyncio.sleep(0.05)
    replies = [m["data"] for m in out if m["type"] == "voice.transcript"]
    assert replies and replies[-1]["ok"] is False and replies[-1]["error"]
    assert intents == []  # rien d'exécuté par erreur


def _deezer_down() -> da.DeezerAuth:
    """Compte connecté dont le jeton a expiré et ne se rafraîchit plus (Deezer en panne)."""

    async def transport(
        url: str, body: dict[str, Any], token: str | None
    ) -> tuple[int, dict[str, Any]]:
        return 503, {"error": "unavailable"}

    auth = da.DeezerAuth("c", "1", transport=transport)
    _sid, sess, _ = auth.get_or_create(None)
    sess.tokens = da.Tokens(access="old", expires_at=0.0, refresh="r")
    sess.last_login = 1.0
    return auth


@pytest.mark.asyncio
async def test_deezer_down_favorites_and_bans(monkeypatch: pytest.MonkeyPatch) -> None:
    auth = _deezer_down()
    monkeypatch.setattr(taste_service, "deezer_auth", lambda: auth)
    monkeypatch.setattr(taste_service, "_favorites_cache", None)
    assert await taste_service.account_favorite_artists() == []  # repli : suggestions
    auth2 = _deezer_down()
    monkeypatch.setattr(da, "deezer_auth", lambda: auth2)
    pl._ban_cache.clear()
    assert await pl.is_banned(1) is False  # on joue quand même


@pytest.mark.asyncio
async def test_deezer_down_playlist_explains(monkeypatch: pytest.MonkeyPatch) -> None:
    from deezy_api.services import deezer_playlist as dp

    auth = _deezer_down()
    monkeypatch.setattr(dp, "deezer_auth", lambda: auth)
    with pytest.raises(PlaylistError, match="Deezer indisponible"):
        await save_party_playlist("t", "d", [1, 2])


def test_deezer_down_relay_returns_401() -> None:
    from fastapi.testclient import TestClient

    from deezy_api.main import app

    auth = _deezer_down()
    sid = next(iter(auth.sessions))
    da.reset_for_tests(auth)
    try:
        client = TestClient(app)
        client.cookies.set(da.COOKIE, sid)
        csrf = auth.sessions[sid].csrf
        res = client.post("/api/deezer/pipe", headers={"X-CSRF-Token": csrf}, json={"query": "q"})
        assert res.status_code == 401 and res.json() == {"error": "refresh_failed"}
        assert "old" not in res.text  # aucun jeton dans la réponse
    finally:
        da.reset_for_tests(None)


@pytest.mark.asyncio
async def test_llm_down_command_ignored_cleanly() -> None:
    party = Party("9002")

    class DownLLM(AnthropicLLM):
        async def complete_json(self, schema: dict[str, Any], prompt: str) -> dict[str, Any]:
            raise LLMError("API Anthropic injoignable")

    party.services["llm"] = DownLLM("k", "m")
    published: list[str] = []

    async def on_cmd(evt: dict[str, Any]) -> None:
        published.append(str(evt.get("cmd")))

    party.bus.subscribe("console.command", on_cmd)
    await party.dispatch(
        None, "intent.text", P.IntentText(text="fais un truc bizarre")
    )  # ne lève pas
    await party.dispatch(None, "intent.text", P.IntentText(text="lance un blind test"))  # regex OK
    assert "blindtest.start" in published


@pytest.mark.asyncio
async def test_llm_without_credentials_is_clean_error() -> None:
    class NoAuthClient:
        class messages:
            @staticmethod
            async def create(**_: Any) -> Any:
                raise TypeError("Could not resolve authentication method")

    with pytest.raises(LLMError, match="absente"):
        await AnthropicLLM("", "m", client=NoAuthClient()).complete_json({}, "x")
