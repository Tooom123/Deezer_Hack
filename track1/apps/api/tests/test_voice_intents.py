"""Tests du jalon 7 : voix du DJ, adaptateur Gradium, LLM et routage des intentions."""

from __future__ import annotations

import asyncio
import itertools
from collections.abc import AsyncIterator

import pytest

from deezy_api import protocol as P
from deezy_api.adapters.gradium import (
    GradiumASR,
    GradiumError,
    build_keywords,
    turn_has_probably_ended,
    wav_duration_ms,
)
from deezy_api.adapters.llm import AnthropicLLM, LLMError, MistralLLM, OpenAILLM, RulesLLM
from deezy_api.party import Party
from deezy_api.services import wiring
from deezy_api.services.dj_voice import TEMPLATES_FR, DjVoice
from deezy_api.services.intents import INTENT_SCHEMA, parse_intent, route_with_llm


def test_dj_templates_count_and_length() -> None:
    for event, lines in TEMPLATES_FR.items():
        assert len(lines) >= 15, f"{event} a seulement {len(lines)} gabarits"
        for line in lines:
            words = line.replace("!", "").replace("?", "").split()
            assert len(words) <= 12, f"trop long ({len(words)} mots) : {line}"


def test_dj_never_repeats_twice_in_a_row() -> None:
    party = Party("VOIX")
    dj = DjVoice(party)
    prev = ""
    for _ in range(40):
        cur = dj.pick_line("unison_high", "fr")
        assert cur != prev
        prev = cur


@pytest.mark.asyncio
async def test_dj_say_respects_flag_and_broadcasts() -> None:
    party = Party("SAY1")
    wiring.attach_all(party)
    dj: DjVoice = party.services["dj_voice"]
    sent: list[str] = []

    async def capture(txt: str) -> None:
        sent.append(txt)

    await party.connect("stage", capture, None)
    line = await dj.say("unison_high", priority=2)
    assert line is not None

    party.flags["dj_voice"] = False
    assert await dj.say("unison_high", priority=3) is None


def test_gradium_asr_setup_matches_docs() -> None:
    setup = GradiumASR.setup_message("fr", ["Daft Punk", "Inès"])
    assert setup["type"] == "setup"
    assert setup["input_format"] == "pcm_24000"
    cfg = setup["json_config"]
    assert cfg["language"] == "fr"
    words = cfg["keywords"]["words"]
    # un token par mot, variantes minuscule / sans accent
    assert {"Daft", "Punk", "daft", "Inès", "Ines", "ines"} <= set(words)
    assert all(" " not in w for w in words)
    assert cfg["keywords"]["boost"] == 3.0
    assert "keywords" not in GradiumASR.setup_message("pt")["json_config"]
    assert GradiumASR.setup_message("pt")["json_config"]["language"] == "pt"


def test_build_keywords_caps_at_500() -> None:
    words = build_keywords(f"mot{i}" for i in range(2000))
    assert len(words) == 500


def test_wav_duration() -> None:
    import io
    import wave

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(48000)
        w.writeframes(b"\x00\x00" * 48000)
    assert wav_duration_ms(buf.getvalue()) == 1000
    assert wav_duration_ms(b"pas un wav") is None


def test_turn_end_rule() -> None:
    step = {"type": "step", "vad": [{"inactivity_prob": 0.1}, {"inactivity_prob": 0.9}]}
    assert turn_has_probably_ended(step)
    assert not turn_has_probably_ended({"type": "text"})


@pytest.mark.asyncio
async def test_gradium_asr_requires_key() -> None:
    async def empty() -> AsyncIterator[bytes]:
        if False:
            yield b""

    with pytest.raises(GradiumError):
        await GradiumASR(api_key="").transcribe(empty())


@pytest.mark.asyncio
async def test_voice_input_routes_ptt_command(monkeypatch: pytest.MonkeyPatch) -> None:
    import base64

    from deezy_api.services.voice_input import VoiceInput

    party = Party("PTT1")
    party.settings = party.settings.model_copy(update={"stt": "gradium", "gradium_api_key": "x"})
    vi: VoiceInput = party.services["voice_input"]
    seen: dict[str, object] = {}

    class FakeASR:
        async def transcribe(self, chunks, *, lang="fr", keyword_boost=None):  # type: ignore[no-untyped-def]
            seen["pcm"] = b"".join([c async for c in chunks])
            seen["keywords"] = keyword_boost
            return "Deezy lance un blind test"

    monkeypatch.setattr(vi, "asr", lambda: FakeASR())
    intents: list[str] = []

    async def on_intent(_c, _t, data):  # type: ignore[no-untyped-def]
        intents.append(data.text)

    party.on("intent.text", on_intent)
    out: list[str] = []

    async def capture(txt: str) -> None:
        out.append(txt)

    client = await party.connect("guest", capture, None)
    pcm = b"\x01\x00" * 24000  # 1 s
    half = len(pcm) // 2
    for seq, part in enumerate((pcm[:half], pcm[half:])):
        await party.dispatch(
            client,
            "voice.audio",
            P.VoiceAudio(utterance="u1", seq=seq, pcm=base64.b64encode(part).decode()),
        )
    await party.dispatch(client, "voice.audio", P.VoiceAudio(utterance="u1", seq=2, final=True))
    assert seen["pcm"] == pcm
    assert "Deezy" in (seen["keywords"] or [])
    assert intents == ["Deezy lance un blind test"]


@pytest.mark.asyncio
async def test_voice_input_disabled_without_key() -> None:
    from deezy_api.services.voice_input import VoiceInput

    party = Party("PTT2")
    vi: VoiceInput = party.services["voice_input"]
    assert not vi.enabled


@pytest.mark.asyncio
async def test_dj_say_uses_gradium_audio(monkeypatch: pytest.MonkeyPatch) -> None:
    import io
    import wave

    from deezy_api.services.dj_voice import TTS_CACHE

    buf = io.BytesIO()
    with wave.open(buf, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(48000)
        w.writeframes(b"\x00\x00" * 96000)
    wav = buf.getvalue()

    party = Party("TTS1")
    party.settings = party.settings.model_copy(update={"tts": "gradium", "gradium_api_key": "x"})
    dj: DjVoice = party.services["dj_voice"]

    class FakeTTS:
        def voice_for(self, lang: str) -> str:
            return "voix-test"

        async def synthesize(
            self, text: str, lang: str = "fr", energy: float | None = None
        ) -> bytes:
            return wav

    monkeypatch.setattr(dj, "gradium_tts", lambda: FakeTTS())
    sent: list[str] = []

    async def capture(txt: str) -> None:
        sent.append(txt)

    await party.connect("stage", capture, None)
    assert await dj.say("unison_high", priority=3)
    await asyncio.sleep(0.05)
    say = next(m for m in sent if '"dj.say"' in m)
    assert "/api/tts/" in say and '"durationMs":2000' in say
    assert any(v == wav for v in TTS_CACHE.values())


@pytest.mark.asyncio
async def test_dj_say_falls_back_to_browser(monkeypatch: pytest.MonkeyPatch) -> None:
    party = Party("TTS2")
    party.settings = party.settings.model_copy(update={"tts": "gradium", "gradium_api_key": "x"})
    dj: DjVoice = party.services["dj_voice"]

    class BrokenTTS:
        def voice_for(self, lang: str) -> str:
            return "voix-test"

        async def synthesize(
            self, text: str, lang: str = "fr", energy: float | None = None
        ) -> bytes:
            raise GradiumError("HTTP 500")

    monkeypatch.setattr(dj, "gradium_tts", lambda: BrokenTTS())
    sent: list[str] = []

    async def capture(txt: str) -> None:
        sent.append(txt)

    await party.connect("stage", capture, None)
    assert await dj.say("unison_high", priority=3)
    await asyncio.sleep(0.05)
    say = next(m for m in sent if '"dj.say"' in m)
    assert '"engine":"browser"' in say


@pytest.mark.asyncio
async def test_llm_adapters() -> None:
    rules = RulesLLM()
    res = await rules.complete_json({"type": "object"}, "test")
    assert res["engine"] == "rules"
    for cls in (OpenAILLM, MistralLLM):
        with pytest.raises(NotImplementedError):
            await cls("k", "m").complete_json({}, "test")


class _Block:
    def __init__(self, text: str) -> None:
        self.type = "text"
        self.text = text


class _Resp:
    def __init__(self, text: str, stop_reason: str = "end_turn") -> None:
        self.content = [_Block(text)]
        self.stop_reason = stop_reason


class _FakeMessages:
    def __init__(self, resp: _Resp) -> None:
        self.resp = resp
        self.kwargs: dict[str, object] = {}

    async def create(self, **kwargs: object) -> _Resp:
        self.kwargs = kwargs
        return self.resp


class _FakeClient:
    def __init__(self, resp: _Resp) -> None:
        self.messages = _FakeMessages(resp)


@pytest.mark.asyncio
async def test_anthropic_llm_structured_output() -> None:
    fake = _FakeClient(_Resp('{"intent": "dedicace", "to": "léa", "lang": ""}'))
    llm = AnthropicLLM("k", "claude-haiku-5-5", client=fake)
    data = await llm.complete_json(INTENT_SCHEMA, "x")
    assert data["intent"] == "dedicace"
    kw = fake.messages.kwargs
    assert kw["model"] == "claude-haiku-5-5"
    fmt = kw["output_config"]["format"]  # type: ignore[index]
    assert fmt["type"] == "json_schema" and fmt["schema"] is INTENT_SCHEMA


@pytest.mark.asyncio
async def test_anthropic_llm_refusal_and_bad_json() -> None:
    with pytest.raises(LLMError):
        await AnthropicLLM("k", "m", client=_FakeClient(_Resp("", "refusal"))).complete_json(
            {}, "x"
        )
    with pytest.raises(LLMError):
        await AnthropicLLM("k", "m", client=_FakeClient(_Resp("pas du json"))).complete_json(
            {}, "x"
        )


@pytest.mark.asyncio
async def test_route_with_llm() -> None:
    llm = AnthropicLLM(
        "k", "m", client=_FakeClient(_Resp('{"intent": "dedicace", "to": "léa", "lang": ""}'))
    )
    parsed = await route_with_llm(llm, "mets un son pour léa stp", ["Léa"])
    assert parsed is not None and parsed.name == "dedicace" and parsed.args == {"to": "Léa"}
    none_llm = AnthropicLLM(
        "k", "m", client=_FakeClient(_Resp('{"intent": "none", "to": "", "lang": ""}'))
    )
    assert await route_with_llm(none_llm, "il fait chaud", []) is None
    assert await route_with_llm(RulesLLM(), "il fait chaud", []) is None


@pytest.mark.asyncio
async def test_intent_falls_back_to_llm() -> None:
    party = Party("LLM1")
    party.services["llm"] = AnthropicLLM(
        "k", "m", client=_FakeClient(_Resp('{"intent": "replay", "to": "", "lang": ""}'))
    )
    published: list[dict[str, object]] = []

    async def on_cmd(evt: dict[str, object]) -> None:
        published.append(evt)

    party.bus.subscribe("console.command", on_cmd)
    await party.dispatch(None, "intent.text", P.IntentText(text="montre-nous comment c'était"))
    assert any(e.get("cmd") == "replay.build" for e in published)


@pytest.mark.parametrize(
    ("phrase", "expected_name", "expected_args"),
    [
        ("Hé Deezy, lance un blind test", "blindtest", {}),
        ("passe au titre suivant", "skip", {}),
        ("pula para a próxima", "skip", {}),
        ("calme le son, apéro", "calmer", {}),
        ("on veut danser sur la piste", "danser", {}),
        ("dédicace pour Inès", "dedicace", {"to": "Ines"}),
        ("lançons des statues musicales", "statues", {}),
        ("passe en portugais", "langue", {"lang": "pt"}),
        ("volta em francês", "langue", {"lang": "fr"}),
        ("montre le replay de la soirée", "replay", {}),
        ("veto sur ce morceau", "veto", {}),
    ],
)
def test_parse_intent_fr_pt(phrase: str, expected_name: str, expected_args: dict[str, str]) -> None:
    parsed = parse_intent(phrase)
    assert parsed is not None
    assert parsed.name == expected_name
    for k, v in expected_args.items():
        assert parsed.args.get(k) == v


@pytest.mark.asyncio
async def test_dj_queues_non_game_lines_during_blindtest() -> None:
    """En Mode Blindé, les répliques hors jeu sont mises en attente puis diffusées au retour."""
    party = Party("BTQ1")
    dj = DjVoice(party)
    party.mode = "blindtest"

    # Une réplique d'ambiance est différée pendant le Blindé
    deferred = await dj.say("ambiance_piste", priority=2)
    assert deferred is None
    assert len(dj._deferred) == 1

    # Les répliques du Blindé passent normalement
    game_line = await dj.say("blindtest_start", priority=2)
    assert game_line is not None

    # Retour en mode soirée : la réplique en attente est libérée au tick suivant
    party.mode = "party"
    dj._busy_until = 0
    await dj.on_tick(1_000_000)
    assert len(dj._deferred) == 0


@pytest.mark.parametrize(
    "heard",
    ["Salut c'est Dizzy", "aqui é o Dizy", "hé disi lance", "Deezie !", "DEEZY", "Dizaï passe"],
)
def test_fix_brand(heard: str) -> None:
    from deezy_api.services.voice_input import fix_brand

    assert "Deezy" in fix_brand(heard)
    assert fix_brand("des disques et des idées") == "des disques et des idées"


def test_wake_word_variants() -> None:
    parsed = parse_intent("Hé Dizzy, lance un blind test")
    assert parsed is not None and parsed.name == "blindtest"


def test_prosody_follows_energy() -> None:
    from deezy_api.adapters.gradium import prosody_for

    assert prosody_for(None) == {}
    calm, hot = prosody_for(0.0), prosody_for(1.0)
    assert calm["temp"] >= 1.09  # plancher 0,7 : toujours pêchu, même calme
    assert hot["temp"] > calm["temp"]
    assert hot["padding_bonus"] < calm["padding_bonus"] < 0  # plus vite quand ça chauffe


@pytest.mark.asyncio
async def test_dj_energy_follows_party() -> None:
    party = Party("NRJ1")
    dj: DjVoice = party.services["dj_voice"]

    class FakeUnisson:
        def __init__(self, u: float) -> None:
            self.u = u

        def u100(self) -> float:
            return self.u

    party.services["unisson"] = FakeUnisson(10)
    party.ambiance = "apero"
    low = dj.energy("track_start")
    party.services["unisson"] = FakeUnisson(90)
    party.ambiance = "piste"
    high = dj.energy("track_start")
    assert 0.7 <= low < high <= 1.0
    assert dj.energy("unison_high") >= high  # moment fort : boost


@pytest.mark.asyncio
async def test_dj_hype_only_when_hot() -> None:
    from deezy_api.services.dj_voice import HYPE_FR

    party = Party("NRJ2")
    dj: DjVoice = party.services["dj_voice"]
    assert dj.hype("Bonsoir !", "fr", 0.5) == "Bonsoir !"
    hyped = [dj.hype("Toute la salle danse !", "fr", 1.0) for _ in range(30)]
    assert any(h.split(" Toute")[0] in HYPE_FR for h in hyped if h != "Toute la salle danse !")
    prefixes = [
        h.replace(" Toute la salle danse !", "") for h in hyped if h != "Toute la salle danse !"
    ]
    assert all(a != b for a, b in itertools.pairwise(prefixes))


@pytest.mark.asyncio
async def test_asr_queues_beyond_concurrency_limit(monkeypatch: pytest.MonkeyPatch) -> None:
    """Clé Gradium limitée à 3 sessions : la 4e transcription attend au lieu d'échouer."""
    from deezy_api.adapters import gradium as g

    monkeypatch.setattr(g, "_asr_slots", None)
    active = 0
    peak = 0

    async def fake_transcribe(self, chunks, lang, kw):  # type: ignore[no-untyped-def]
        nonlocal active, peak
        active += 1
        peak = max(peak, active)
        if active > g.MAX_ASR_SESSIONS:
            raise g.GradiumError("ASR Gradium : Concurrency limit exceeded: 3 active sessions")
        await asyncio.sleep(0.05)
        active -= 1
        return "ok"

    monkeypatch.setattr(g.GradiumASR, "_transcribe", fake_transcribe)

    async def pcm() -> AsyncIterator[bytes]:
        yield b"\x00\x00" * 10

    asr = g.GradiumASR("k")
    out = await asyncio.gather(*(asr.transcribe(pcm()) for _ in range(6)))
    assert out == ["ok"] * 6
    assert peak <= g.MAX_ASR_SESSIONS


@pytest.mark.asyncio
async def test_asr_retries_when_key_shared(monkeypatch: pytest.MonkeyPatch) -> None:
    from deezy_api.adapters import gradium as g

    monkeypatch.setattr(g, "_asr_slots", None)
    calls = 0

    async def flaky(self, chunks, lang, kw):  # type: ignore[no-untyped-def]
        nonlocal calls
        calls += 1
        if calls == 1:
            raise g.GradiumError("Concurrency limit exceeded: 3 active sessions")
        return "ok"

    monkeypatch.setattr(g.GradiumASR, "_transcribe", flaky)

    async def pcm() -> AsyncIterator[bytes]:
        yield b"\x00\x00"

    assert await g.GradiumASR("k").transcribe(pcm()) == "ok"
    assert calls == 2


def test_dj_lines_always_punchy() -> None:
    from deezy_api.services.dj_lines import TEMPLATES_FR, TEMPLATES_PT

    for event, lines in TEMPLATES_PT.items():
        assert len(lines) >= 5, f"PT {event} : {len(lines)} répliques"
    calm = [line for line in TEMPLATES_FR["ambiance_apero"]]
    assert all("!" in line for line in calm)  # même l'apéro reste pêchu
    assert not any("tranquille" in line for line in calm)


@pytest.mark.asyncio
async def test_dj_hype_never_doubles_interjection() -> None:
    party = Party("NRJ3")
    dj: DjVoice = party.services["dj_voice"]
    for _ in range(40):
        out = dj.hype("Ouais ! Tout le monde à l'unisson !", "fr", 1.0)
        assert not out.startswith(("Ouais ! Ouais", "Allez ! Ouais", "Wouhou ! Ouais"))


def test_dj_text_helpers() -> None:
    from deezy_api.services.dj_voice import elide, starts_with_exclamation

    assert elide("Une seule vie de Angèle !") == "Une seule vie d'Angèle !"
    assert elide("Sirens de Indochine") == "Sirens d'Indochine"
    assert elide("carmen de Stromae") == "carmen de Stromae"
    assert starts_with_exclamation("Boum ! Toute la salle !")
    assert starts_with_exclamation("Hé Inès ! Celui-là !")
    assert not starts_with_exclamation("Toute la salle chante en chœur !")


def test_demande_d_artiste_n_est_pas_un_blind_test() -> None:
    from deezy_api.services.intents import parse_intent

    for text, artist in [
        ("mets du PNL", "pnl"),
        ("tu peux mettre du PNL", "pnl"),
        ("je veux du Stromae", "stromae"),
        ("on veut du Jul s il te plait", "jul"),
        ("passe du Ninho stp", "ninho"),
    ]:
        parsed = parse_intent(text)
        assert parsed is not None and parsed.name == "jouer", text
        assert parsed.args["artist"] == artist
    assert parse_intent("passe au suivant").name == "skip"  # type: ignore[union-attr]
    assert parse_intent("lance un blind test").name == "blindtest"  # type: ignore[union-attr]
    assert parse_intent("mets un truc plus posé") is None  # → petit modèle local
