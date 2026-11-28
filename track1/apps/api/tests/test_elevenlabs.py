"""Voix hybride : ElevenLabs pour le DJ, Gradium en secours."""

from __future__ import annotations

import asyncio
import io
import json
import wave
from typing import Any

import pytest

from deezy_api.adapters import elevenlabs as el
from deezy_api.party import Party
from deezy_api.services.dj_voice import DjVoice


def _wav(ms: int) -> bytes:
    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(b"\x00\x00" * (24 * ms))
    return buf.getvalue()


def test_delivery_tag_and_settings() -> None:
    assert el.delivery_tag(None) == ""
    assert el.delivery_tag(0.75) == "[excited]"
    assert el.delivery_tag(1.0) == "[shouting]"
    calm, hot = el.voice_settings(0.7), el.voice_settings(1.0)
    assert hot["stability"] < calm["stability"]  # plus d'émotion quand ça chauffe
    assert hot["style"] > calm["style"]
    assert 0.7 <= calm["speed"] <= hot["speed"] <= 1.2  # bornes de la doc


@pytest.mark.asyncio
async def test_adapter_request(monkeypatch: pytest.MonkeyPatch) -> None:
    sent: dict[str, Any] = {}

    class FakeClient:
        def __init__(self, **_: Any) -> None:
            pass

        async def __aenter__(self) -> FakeClient:
            return self

        async def __aexit__(self, *_: Any) -> None:
            return None

        async def post(
            self, url: str, params: dict[str, str], json: dict[str, Any], headers: dict[str, str]
        ) -> Any:
            sent.update(url=url, params=params, json=json, headers=headers)

            class R:
                status_code = 200
                content = _wav(500)
                text = ""

            return R()

    monkeypatch.setattr(el.httpx, "AsyncClient", FakeClient)
    tts = el.ElevenLabsTTS("k", "voixFR")
    wav = await tts.synthesize("Allez la team !", "fr", 1.0)
    assert wav == _wav(500)
    assert sent["url"].endswith("/text-to-speech/voixFR")
    assert sent["params"] == {"output_format": "wav_24000"}
    assert sent["headers"] == {"xi-api-key": "k"}
    assert sent["json"]["text"] == "[shouting] Alleeez la team !"  # cri étiré en mode feu
    assert sent["json"]["model_id"] == "eleven_v4" and sent["json"]["language_code"] == "fr"
    assert not tts.supports("pt")  # pas de voix PT configurée → Gradium


def _party(code: str) -> tuple[Party, DjVoice]:
    party = Party(code)
    party.settings = party.settings.model_copy(
        update={"tts": "elevenlabs", "elevenlabs_api_key": "e", "gradium_api_key": "g"}
    )
    return party, party.services["dj_voice"]


class _Engine:
    def __init__(self, name: str, fail: bool = False, pt: bool = True) -> None:
        self.name, self.fail, self.pt, self.model, self.calls = name, fail, pt, "m", 0

    def voice_for(self, lang: str) -> str:
        return f"{self.name}-{lang}"

    def supports(self, lang: str) -> bool:
        return lang != "pt" or self.pt

    async def synthesize(self, text: str, lang: str = "fr", energy: float | None = None) -> bytes:
        self.calls += 1
        if self.fail:
            raise el.ElevenLabsError("HTTP 500") if self.name == "eleven" else OSError("réseau")
        return _wav(1200 if self.name == "eleven" else 900)


async def _say(party: Party, dj: DjVoice) -> dict[str, Any]:
    sent: list[str] = []

    async def capture(txt: str) -> None:
        sent.append(txt)

    await party.connect("stage", capture, None)
    assert await dj.say("unison_high", priority=3)
    await asyncio.sleep(0.05)
    return next(json.loads(m)["data"] for m in sent if '"dj.say"' in m)


@pytest.mark.asyncio
async def test_elevenlabs_first(monkeypatch: pytest.MonkeyPatch) -> None:
    party, dj = _party("7101")
    eleven, gradium = _Engine("eleven"), _Engine("gradium")
    monkeypatch.setattr(dj, "elevenlabs_tts", lambda: eleven)
    monkeypatch.setattr(dj, "gradium_tts", lambda: gradium)
    say = await _say(party, dj)
    assert say["tts"]["engine"] == "elevenlabs" and say["durationMs"] == 1200
    assert eleven.calls == 1 and gradium.calls == 0  # une seule prise ElevenLabs


@pytest.mark.asyncio
async def test_falls_back_to_gradium(monkeypatch: pytest.MonkeyPatch) -> None:
    party, dj = _party("7102")
    eleven, gradium = _Engine("eleven", fail=True), _Engine("gradium")
    monkeypatch.setattr(dj, "elevenlabs_tts", lambda: eleven)
    monkeypatch.setattr(dj, "gradium_tts", lambda: gradium)
    say = await _say(party, dj)
    assert say["tts"]["engine"] == "gradium" and say["audioUrl"]


@pytest.mark.asyncio
async def test_portuguese_uses_gradium_without_pt_voice(monkeypatch: pytest.MonkeyPatch) -> None:
    party, dj = _party("7103")
    await party.set_lang("pt")
    eleven, gradium = _Engine("eleven", pt=False), _Engine("gradium")
    monkeypatch.setattr(dj, "elevenlabs_tts", lambda: eleven)
    monkeypatch.setattr(dj, "gradium_tts", lambda: gradium)
    say = await _say(party, dj)
    assert say["tts"]["engine"] == "gradium" and eleven.calls == 0


@pytest.mark.asyncio
async def test_both_down_browser_voice(monkeypatch: pytest.MonkeyPatch) -> None:
    party, dj = _party("7104")
    monkeypatch.setattr(dj, "elevenlabs_tts", lambda: _Engine("eleven", fail=True))
    monkeypatch.setattr(dj, "gradium_tts", lambda: _Engine("gradium", fail=True))
    say = await _say(party, dj)
    assert say["tts"]["engine"] == "browser" and say["audioUrl"] is None


@pytest.mark.parametrize(
    ("text", "energy", "expected"),
    [
        ("Attention ! Blind test !", 0.75, "Attention ! Bliiiind teeeest !"),
        ("BLIND TEST ! Allez !", 0.75, "BLIIIIND TEEEEST ! Allez !"),  # cris : seulement en feu
        ("Allez ! Ouais ! Énorme !", 1.0, "Alleeez ! Ouaaais ! Énorme !"),  # 2 mots maximum
        ("Mode blindtest activé", 0.75, "Mode bliiiind teeeest activé"),
        ("Le blindé gagne", 1.0, "Le blindé gagne"),  # pas de faux positif
        ("Bonsoir la salle", 1.0, "Bonsoir la salle"),
        ("Dédicace pour Inès, ça part !", 1.0, "Dédicaaace pour Inès, ça paaart !"),
    ],
)
def test_stretch_words(text: str, energy: float, expected: str) -> None:
    assert el.stretch_words(text, energy) == expected


def test_prepare_stretches_and_tags() -> None:
    tts = el.ElevenLabsTTS("k", "v")
    assert (
        tts.prepare("Blind test ! C'est parti !", 1.0)
        == "[shouting] Bliiiind teeeest ! C'est partiiii !"
    )
