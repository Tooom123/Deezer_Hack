"""Tests du jalon 6 : DJ synchronie (recommender, courbe, ambiance, décrochage)."""

from __future__ import annotations

import numpy as np
import pytest

from deezy_api import protocol as P
from deezy_api.party import Party
from deezy_api.services import wiring
from deezy_api.services.ambiance import AmbianceEngine
from deezy_api.services.dropout import DropoutDetector
from deezy_api.services.party_curve import PartyCurve, planned_point
from deezy_api.services.recommender import LinUCB, Recommender, group_affinity


def test_linucb_prior_and_update() -> None:
    b = LinUCB()
    calm = np.array([1.0, 0.1, 0.2, 0.1, 0.1, 0.5])
    banger = np.array([1.0, 0.9, 0.9, 0.9, 0.9, 0.8])
    m_calm, _ = b.predict(calm)
    m_banger, _ = b.predict(banger)
    assert m_banger > m_calm

    # Une mauvaise récompense répétée fait baisser la prédiction
    for _ in range(15):
        b.update(banger, 0.1)
    m_after, _ = b.predict(banger)
    assert m_after < m_banger


def test_planned_curve_phases() -> None:
    e0, ph0 = planned_point(0.05)
    e1, ph1 = planned_point(0.35)
    e2, ph2 = planned_point(0.65)
    e3, ph3 = planned_point(0.95)
    assert ph0 == "echauffement"
    assert ph1 == "montee"
    assert ph2 == "pic"
    assert ph3 == "redescente"
    assert e0 < e1 < e2
    assert e3 < e2


@pytest.mark.asyncio
async def test_group_affinity_least_misery_and_hated() -> None:
    party = Party("TEST")
    wiring.attach_all(party)
    g1 = await party.add_guest("Inès", kind="sim")
    g2 = await party.add_guest("Lucas", kind="sim")
    g1.liked_ids = [10]
    g2.liked_ids = [20]
    g2.related_ids = {10}
    g2.hated_id = 99

    assert group_affinity([g1, g2], 99, None) is None
    ga = group_affinity([g1, g2], 10, None)
    assert ga is not None
    assert ga[0] == pytest.approx(0.7)  # min(1.0, 0.7)
    assert ga[1] == pytest.approx(0.85)  # mean(1.0, 0.7)


@pytest.mark.asyncio
async def test_recommender_excludes_hated_and_picks() -> None:
    party = Party("RECO")
    wiring.attach_all(party)
    g1 = await party.add_guest("Inès", kind="sim")
    g2 = await party.add_guest("Lucas", kind="sim")
    g1.public.onboarded = True
    g2.public.onboarded = True
    rec: Recommender = party.services["recommender"]
    got = await rec.pick()
    assert got is not None
    track, reason = got
    assert track.id > 0
    assert reason

    # Exclure l'artiste choisi : ne doit plus être sélectionné
    g2.hated_id = track.artist_id
    got2 = await rec.pick()
    assert got2 is not None
    assert got2[0].artist_id != track.artist_id


@pytest.mark.asyncio
async def test_ambiance_hysteresis_and_volume() -> None:
    party = Party("AMBI")
    wiring.attach_all(party)
    amb: AmbianceEngine = party.services["ambiance"]
    unisson = party.services["unisson"]
    assert party.ambiance == "apero"

    unisson.per_guest = {
        "g1": P.GuestTick(u=65.0, energy=0.75),
        "g2": P.GuestTick(u=65.0, energy=0.72),
    }
    unisson.u = 0.65
    unisson.speech_ratio = 0.1

    t0 = 100_000
    await amb.on_tick(t0)
    assert party.ambiance == "apero"  # hystérésis
    await amb.on_tick(t0 + 4_500)
    assert party.ambiance == "piste"

    # Retour apéro quand la parole domine et l'énergie baisse
    unisson.per_guest = {
        "g1": P.GuestTick(u=20.0, energy=0.15),
        "g2": P.GuestTick(u=20.0, energy=0.18),
    }
    unisson.u = 0.2
    unisson.speech_ratio = 0.75
    await amb.on_tick(t0 + 5_000)
    assert party.ambiance == "piste"
    await amb.on_tick(t0 + 11_000)
    assert party.ambiance == "apero"


@pytest.mark.asyncio
async def test_dropout_detects_and_recovers() -> None:
    party = Party("DROP")
    wiring.attach_all(party)
    g1 = await party.add_guest("Inès", kind="sim")
    g2 = await party.add_guest("Lucas", kind="sim")
    g3 = await party.add_guest("Yanis", kind="sim")
    det: DropoutDetector = party.services["dropout"]
    unisson = party.services["unisson"]

    unisson.per_guest = {
        g1.id: P.GuestTick(u=10.0, energy=0.05),
        g2.id: P.GuestTick(u=80.0, energy=0.80),
        g3.id: P.GuestTick(u=82.0, energy=0.82),
    }
    t0 = 200_000
    await det.on_tick(t0)
    assert not det.is_dropped(g1.id)
    await det.on_tick(t0 + 20_500)
    assert det.is_dropped(g1.id)
    assert det.next_rescue_guest(t0 + 21_000) == g1.id

    # Retour dans le rythme
    unisson.per_guest[g1.id] = P.GuestTick(u=78.0, energy=0.75)
    await det.on_tick(t0 + 22_000)
    await det.on_tick(t0 + 26_000)
    assert not det.is_dropped(g1.id)


@pytest.mark.asyncio
async def test_party_curve_caps_in_apero() -> None:
    party = Party("CURV")
    wiring.attach_all(party)
    curve: PartyCurve = party.services["party_curve"]
    party.ambiance = "apero"
    # Au pic de la courbe (70 % de la durée prévue)
    curve.compute(party.created_at + int(0.7 * curve.duration_ms()))
    assert curve.phase == "pic"
    assert curve.target_energy <= 0.48
    party.ambiance = "piste"
    curve.compute(party.created_at + int(0.7 * curve.duration_ms()))
    assert curve.target_energy > 0.75
