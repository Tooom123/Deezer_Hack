"""Tests du jalon 8 : Mode Blindé (validation rapidfuzz, leurres, manches, arbitrage horodaté)."""

from __future__ import annotations

import asyncio

import pytest

from deezy_api import protocol as P
from deezy_api.party import Party
from deezy_api.services import wiring
from deezy_api.services.blindtest import BlindtestService, match_answer
from deezy_api.services.catalog import catalog


def test_match_answer_classique_and_decoys() -> None:
    ok, bonus = match_answer(
        "Daft Punk",
        round_type="classique",
        title="One More Time",
        artist="Daft Punk",
    )
    assert ok and bonus == 0

    ok_both, bonus_both = match_answer(
        "One More Time de Daft Punk",
        round_type="classique",
        title="One More Time",
        artist="Daft Punk",
    )
    assert ok_both and bonus_both == 50

    # Leurre : répond Stromae alors que c'est Daft Punk
    ok_decoy, _ = match_answer(
        "Stromae",
        round_type="classique",
        title="One More Time",
        artist="Daft Punk",
        decoys=[("Alors on danse", "Stromae")],
    )
    assert not ok_decoy


def test_match_answer_annee_and_a_qui() -> None:
    ok_exact, bonus_exact = match_answer(
        "C'est sorti en 2001 !",
        round_type="annee",
        title="One More Time",
        artist="Daft Punk",
        year=2001,
    )
    assert ok_exact and bonus_exact == 50

    ok_near, bonus_near = match_answer(
        "2002",
        round_type="annee",
        title="One More Time",
        artist="Daft Punk",
        year=2001,
    )
    assert ok_near and bonus_near == 0

    ok_owner, _ = match_answer(
        "Nina",
        round_type="a_qui",
        title="Balance ton quoi",
        artist="Angèle",
        owner_name="Nina",
    )
    assert ok_owner


@pytest.mark.asyncio
async def test_arbitration_picks_earliest_server_timestamp() -> None:
    from deezy_api.services.clock import now_ms

    party = Party("BT01")
    wiring.attach_all(party)
    g1 = await party.add_guest("Hugo", kind="sim")
    g2 = await party.add_guest("Nina", kind="sim")

    bt: BlindtestService = party.services["blindtest"]
    track = next(iter(catalog().db.tracks.values()))
    now = now_ms()
    bt._round_track = track
    bt._round_start_ms = now - 3000
    bt.state = P.BlindtestState(
        phase="listening",
        round=1,
        total_rounds=1,
        round_type="classique",
        round_label="Classique",
    )

    # Nina a déclenché son VAD plus tôt côté serveur que Hugo,
    # même si Hugo tente de tricher avec un vad_start_ts antidaté à 0.
    bt._vad_start[g2.id] = float(now - 900)
    await bt.handle_answer(
        g1.id, P.GameAnswer(text=track.artist_name, ts=float(now), vad_start_ts=0.0)
    )
    await bt.handle_answer(
        g2.id,
        P.GameAnswer(text=track.artist_name, ts=float(now + 100), vad_start_ts=float(now - 900)),
    )

    await asyncio.wait_for(bt._round_resolved.wait(), timeout=3.0)
    assert bt.state.winner_id == g2.id
    assert bt.scores[g2.id].score >= 100
    assert bt.scores[g2.id].streak == 1


@pytest.mark.parametrize(
    ("guess", "title", "artist", "ok"),
    [
        ("Mysterio", "Jusqu'au bout", "Mister You", True),  # transcription phonétique (Talal)
        ("c'est mysterio", "Jusqu'au bout", "Mister You", True),
        ("Mister V", "Jusqu'au bout", "Mister You", False),  # autre artiste, mot commun
        ("Stromae", "Jusqu'au bout", "Mister You", False),
        ("Dafte Punque", "One More Time", "Daft Punk", True),
        ("one more time daft punk", "One More Time", "Daft Punk", True),
        ("Daft", "One More Time", "Daft Punk", False),  # nom incomplet
        ("aya nakamoura", "Djadja", "Aya Nakamura", True),
    ],
)
def test_match_answer_phonetic(guess: str, title: str, artist: str, ok: bool) -> None:
    from deezy_api.services.blindtest import match_answer

    assert match_answer(guess, round_type="classique", title=title, artist=artist)[0] is ok
