"""Tests du jalon 7 : voix du DJ, adaptateur Gradium, LLM et routage des intentions."""

from __future__ import annotations

from collections.abc import AsyncIterator

import pytest

from deezy_api.adapters.gradium import GradiumASR
from deezy_api.adapters.llm import AnthropicLLM, MistralLLM, OpenAILLM, RulesLLM
from deezy_api.party import Party
from deezy_api.services import wiring
from deezy_api.services.dj_voice import TEMPLATES_FR, DjVoice
from deezy_api.services.intents import parse_intent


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


@pytest.mark.asyncio
async def test_gradium_keyword_boost_not_implemented() -> None:
    asr = GradiumASR(api_key="test")

    async def empty() -> AsyncIterator[bytes]:
        if False:
            yield b""

    with pytest.raises(NotImplementedError, match=r"gradium\.ai/llm\.txt"):
        await asr.transcribe(empty(), keyword_boost=["Deezy"])


@pytest.mark.asyncio
async def test_llm_adapters() -> None:
    rules = RulesLLM()
    res = await rules.complete_json({"type": "object"}, "test")
    assert res["engine"] == "rules"
    for cls in (AnthropicLLM, OpenAILLM, MistralLLM):
        with pytest.raises(NotImplementedError):
            await cls("k", "m").complete_json({}, "test")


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
