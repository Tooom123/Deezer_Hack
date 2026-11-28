"""Indice Unisson de bout en bout : invités simulés → capteurs → indice."""

from __future__ import annotations

import pytest

from deezy_api import protocol as P
from deezy_api.party import Party
from deezy_api.services.clock import now_ms
from deezy_api.services.simulator import Scenario, list_scenarios
from deezy_api.settings import SCENARIOS_DIR


async def _party_with_sims(n: int, sync: float, energy: float) -> Party:
    party = Party("T" + str(int(sync * 10)) + str(n))
    sim = party.services["simulator"]
    for _ in range(n):
        await sim.add(params={"sync": sync, "energy": energy, "hr_coupling": sync})
    await sim.stop()  # on pilote le temps à la main
    party.sensors.guests.clear()  # on jette ce que la boucle temps réel a pu envoyer
    for s in sim.sims.values():
        s.last_sample_ts = 0.0
    return party


async def _run(party: Party, seconds: float) -> float:
    """Simule ``seconds`` de capteurs en temps accéléré puis renvoie l'indice (0–100)."""
    sim = party.services["simulator"]
    eng = party.services["unisson"]
    grid = party.services["timeline"].grid()
    t0 = float(now_ms()) - seconds * 1000.0
    step_ms = 50.0
    t = t0
    tick_every = 250.0
    next_tick = t0 + 8000.0
    hr_next = t0
    while t <= t0 + seconds * 1000.0:
        for s in sim.sims.values():
            ts, x, y, z = sim._sample(s, t, grid)
            party.sensors.add_motion(s.gid, [(ts, x, y, z)], False)
        if t >= hr_next:
            hr_next += 1000.0
            for s in sim.sims.values():
                import math

                arousal = 6 * math.sin(2 * math.pi * t / 17000.0)
                c = s.params["hr_coupling"]
                s.hr_walk = 0.85 * s.hr_walk + s.rng.gauss(0, 2.2)
                party.sensors.add_hr(
                    s.gid,
                    t,
                    s.hr_base + 30 * s.params["energy"] + c * arousal + (1 - c) * 2 * s.hr_walk,
                    "sim",
                )
        if t >= next_tick:
            next_tick += tick_every
            eng.compute(int(t))
        t += step_ms
    return float(eng.u100())


@pytest.mark.asyncio
async def test_synchronised_room_scores_high() -> None:
    party = await _party_with_sims(5, sync=1.0, energy=0.9)
    u = await _run(party, 40)
    eng = party.services["unisson"]
    assert u > 70, f"indice trop bas pour une salle synchro : {u}"
    assert eng.m is not None and eng.m > 0.7
    assert eng.h is None
    per = eng.per_guest
    assert len(per) == 5 and all(g.energy > 0.4 for g in per.values())


@pytest.mark.asyncio
async def test_desynchronised_room_scores_low() -> None:
    party = await _party_with_sims(5, sync=0.0, energy=0.6)
    u = await _run(party, 40)
    assert u < 45, f"indice trop haut pour une salle désordonnée : {u}"


@pytest.mark.asyncio
async def test_tick_payload_has_subscores() -> None:
    party = await _party_with_sims(3, sync=1.0, energy=0.8)
    await _run(party, 30)
    tick = party.services["unisson"].build_tick(now_ms())
    assert isinstance(tick, P.StateTick)
    assert tick.m is not None and set(tick.per_guest) == set(party.guests)


def test_scenarios_parse_and_interpolate() -> None:
    names = {s["name"] for s in list_scenarios()}
    assert {
        "refrain_synchro",
        "ines_decroche",
        "apero_vers_piste",
        "blindtest_4_joueurs",
        "chorale",
    } <= names
    sc = Scenario.load(SCENARIOS_DIR / "refrain_synchro.yaml")
    defaults = {"energy": 0.5, "sync": 0.5, "hr_coupling": 0.5}
    assert sc.params_at(0, "Inès", defaults)["sync"] == pytest.approx(0.05)
    mid = sc.params_at(37, "Inès", defaults)["sync"]
    assert 0.75 < mid < 1.0
    assert sc.params_at(60, "Inès", defaults)["sync"] == pytest.approx(1.0, abs=0.05)
    ines = Scenario.load(SCENARIOS_DIR / "ines_decroche.yaml")
    assert ines.params_at(40, "Inès", defaults)["energy"] < 0.1
    assert ines.params_at(40, "Lucas", defaults)["energy"] > 0.8
    assert sc.room_at(45)["chorus"] > 0.7


@pytest.mark.asyncio
async def test_flair_insight_and_hr_disabled_by_default() -> None:
    party = Party("FLR1")
    assert party.flags["hr"] is False
    rec = party.services["recommender"]
    events: list[dict[str, object]] = []

    async def on_flair(evt: dict[str, object]) -> None:
        events.append(evt)

    party.bus.subscribe("flair.insight", on_flair)
    picked = await rec.pick()
    assert picked is not None
    track, reason = picked
    assert "Flair" in reason or "apéro" in reason
    await party.bus.publish("track.ended", {"track_id": track.id, "u_mean": 0.82})
    assert len(events) == 1
    assert str(events[0]["text"]).startswith("Le Flair de Deezy :")
    tick = party.tick_builder(1000)
    for dec in party._tick_decorators:
        dec(tick)
    assert tick.h is None
    assert tick.flair is not None and tick.flair.startswith("Le Flair de Deezy :")
