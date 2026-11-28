"""Tests du traitement du signal avec des signaux synthétiques."""

from __future__ import annotations

import numpy as np
import pytest

from deezy_api.services import signal as S

BEAT = 0.5  # 120 BPM
GRID = S.Grid(start_ms=0.0, first_beat=0.0, period=BEAT)


def bounce(
    t_ms: np.ndarray,
    phase_shift: float = 0.0,
    tempo: float = 1.0,
    amp: float = 4.0,
    noise: float = 0.2,
    seed: int = 0,
) -> np.ndarray:
    """Échantillons [ts, x, y, z] d'un invité qui rebondit (une impulsion par temps)."""
    rng = np.random.default_rng(seed)
    beats = (t_ms / 1000.0) / BEAT * tempo + phase_shift
    ph = np.mod(beats, 1.0)
    y = amp * np.exp(-ph * 6.0) + rng.normal(0, noise, t_ms.size)
    x = rng.normal(0, noise, t_ms.size)
    z = rng.normal(0, noise, t_ms.size)
    return np.stack([t_ms, x, y, z], axis=1)


def times(seconds: float = 10.0, fs: float = 20.0) -> np.ndarray:
    return np.arange(0, seconds * 1000.0, 1000.0 / fs)


def test_in_phase_guests_are_synchronous() -> None:
    t = times()
    envs = {}
    for i in range(4):
        f = S.motion_features(bounce(t, seed=i), False, t[-1], GRID)
        assert f is not None
        envs[str(i)] = f.envelope
    sync, per = S.group_sync(envs)
    assert sync is not None and sync > 0.8
    assert min(per.values()) > 0.75


def test_small_lag_is_tolerated() -> None:
    t = times()
    a = S.motion_features(bounce(t, seed=1), False, t[-1], GRID)
    b = S.motion_features(bounce(t, phase_shift=0.3, seed=2), False, t[-1], GRID)  # 150 ms
    assert a and b
    sync, _ = S.group_sync({"a": a.envelope, "b": b.envelope})
    assert sync is not None and sync > 0.7


def test_random_movers_are_not_synchronous() -> None:
    t = times()
    rng = np.random.default_rng(42)
    envs = {}
    for i in range(4):
        samples = np.stack([t, *rng.normal(0, 2.0, (3, t.size))], axis=1)
        f = S.motion_features(samples, False, t[-1], GRID)
        assert f is not None
        envs[str(i)] = f.envelope
    sync, _ = S.group_sync(envs)
    assert sync is not None and sync < 0.3


def test_different_tempi_are_not_synchronous() -> None:
    t = times()
    envs = {}
    for i, tempo in enumerate([1.0, 0.71, 1.37]):
        f = S.motion_features(
            bounce(t, tempo=tempo, phase_shift=0.37 * i, seed=i), False, t[-1], GRID
        )
        assert f is not None
        envs[str(i)] = f.envelope
    sync, _ = S.group_sync(envs)
    assert sync is not None and sync < 0.45


def test_plv_high_on_the_beat_low_when_off_tempo() -> None:
    t = times()
    on = S.motion_features(bounce(t, seed=3), False, t[-1], GRID)
    off = S.motion_features(bounce(t, tempo=0.77, seed=3), False, t[-1], GRID)
    assert on and off and on.plv is not None and off.plv is not None
    assert on.plv > 0.85
    assert off.plv < 0.5


def test_gravity_is_removed_by_high_pass() -> None:
    t = times()
    s = bounce(t, seed=5)
    with_g = s.copy()
    with_g[:, 3] += 9.81
    a = S.motion_features(s, False, t[-1], GRID)
    b = S.motion_features(with_g, True, t[-1], GRID)
    assert a and b
    assert b.energy_raw < a.energy_raw * 1.5  # la gravité (9,81) ne gonfle pas l'énergie


def test_still_guest_has_low_energy() -> None:
    t = times()
    still = np.stack([t, *np.random.default_rng(0).normal(0, 0.05, (3, t.size))], axis=1)
    f = S.motion_features(still, False, t[-1], GRID)
    assert f is not None
    assert S.normalized_energy(f.energy_raw, None) < 0.15
    dancing = S.motion_features(bounce(t, amp=6.0), False, t[-1], GRID)
    assert dancing is not None
    assert S.normalized_energy(dancing.energy_raw, None) > 0.45


def _hr(t_s: np.ndarray, common: np.ndarray, coupling: float, base: float, seed: int) -> np.ndarray:
    rng = np.random.default_rng(seed)
    bpm = base + coupling * common + (1 - coupling) * rng.normal(0, 4, t_s.size)
    return np.stack([t_s * 1000.0, bpm], axis=1)


def test_hr_sync_correlated_vs_independent() -> None:
    t = np.arange(0, 70, 1.0)
    common = 8 * np.sin(2 * np.pi * t / 17.0) + 4 * np.sin(2 * np.pi * t / 6.0)
    coupled = {str(i): _hr(t, common, 0.9, 70 + 6 * i, i) for i in range(3)}
    h, _per, warming = S.hr_sync(coupled, t[-1] * 1000.0)
    assert h is not None and h > 0.6 and not warming
    indep = {str(i): _hr(t, common, 0.0, 70, 10 + i) for i in range(3)}
    h2, _, _ = S.hr_sync(indep, t[-1] * 1000.0)
    assert h2 is not None and h2 < 0.35


def test_hr_is_warming_up_before_25_seconds() -> None:
    t = np.arange(0, 12, 1.0)
    series = {str(i): np.stack([t * 1000.0, 70 + t], axis=1) for i in range(3)}
    h, _, warming = S.hr_sync(series, t[-1] * 1000.0)
    assert h is None and warming


def test_combine_renormalizes_available_signals() -> None:
    assert S.combine(0.8, None, None) == pytest.approx(0.8)
    assert S.combine(1.0, 0.0, None) == pytest.approx(1.0)
    assert S.combine(1.0, None, 0.0) == pytest.approx(0.9)
    assert S.combine(None, None, None) is None
    assert S.combine(0.5, 0.5, 0.5) == pytest.approx(0.5)


def test_combine_unisson_weights_06_03_01() -> None:
    assert S.combine_unisson(1.0, 0.0, 0.0) == pytest.approx(0.6)
    assert S.combine_unisson(0.0, 1.0, 0.0) == pytest.approx(0.3)
    assert S.combine_unisson(0.0, 0.0, 1.0) == pytest.approx(0.1)
    assert S.combine_unisson(1.0, 0.0, None) == pytest.approx(0.6 / 0.9)
    assert S.combine_unisson(None, None, None) is None


def test_motion_score_weights() -> None:
    assert S.motion_score(1.0, 0.0) == pytest.approx(0.6 / 0.9)
    assert S.motion_score(None, 0.9) == pytest.approx(0.9)
    assert S.motion_score(None, None) is None


def test_fisher_mean_bounded() -> None:
    assert -1 <= S.fisher_mean([0.999, 0.999, -0.5]) <= 1


@pytest.mark.parametrize("bpm", [90, 105, 120, 138, 150, 160, 172, 180])
def test_plv_high_across_tempi_90_to_180_bpm(bpm: int) -> None:
    """Un invité simulé synchro (98 %) garde PLV > 0,85 de 90 à 180 BPM."""
    import random

    from deezy_api.party import Party
    from deezy_api.services.simulator import SimGuest, Simulator

    grid = S.Grid(start_ms=1_795_835_000_000.0, first_beat=0.17, period=60.0 / bpm)
    sim = SimGuest(
        gid="g1",
        name="Sync",
        rng=random.Random(42 + bpm),
        tempo_dev=0.12,
        params={"energy": 0.85, "sync": 0.98, "hr_coupling": 0.9},
    )
    runner = Simulator(Party("PLVT"))
    t0 = 1_795_835_000_000.0
    rows = [runner._sample(sim, t0 + i * 50.0, grid) for i in range(240)]
    arr = np.asarray(rows, dtype=np.float64)
    mf = S.motion_features(arr, False, rows[-1][0], grid)
    assert mf is not None and mf.plv is not None
    assert mf.plv > 0.85, f"BPM={bpm} PLV={mf.plv:.3f}"


@pytest.mark.parametrize("bpm", [90, 120, 140, 160, 172, 180])
def test_plv_high_on_half_tempo(bpm: int) -> None:
    """Un invité qui rebondit un temps sur deux (demi-tempo) reste calé (PLV > 0,85)."""
    import random

    from deezy_api.party import Party
    from deezy_api.services.simulator import SimGuest, Simulator

    grid = S.Grid(start_ms=10_000.0, first_beat=0.15, period=60.0 / bpm)
    half_grid = S.Grid(start_ms=10_000.0, first_beat=0.15, period=2.0 * grid.period)
    sim = SimGuest(
        gid="g1",
        name="Half",
        rng=random.Random(7 + bpm),
        tempo_dev=0.12,
        params={"energy": 0.85, "sync": 0.98, "hr_coupling": 0.9},
    )
    runner = Simulator(Party("HALF"))
    rows = [runner._sample(sim, 10_000.0 + i * 50.0, half_grid) for i in range(240)]
    arr = np.asarray(rows, dtype=np.float64)
    mf = S.motion_features(arr, False, rows[-1][0], grid)
    assert mf is not None and mf.plv is not None
    assert mf.plv > 0.85, f"Half-tempo BPM={bpm} PLV={mf.plv:.3f}"


def test_playing_grid_scales_first_beat_and_period_by_rate() -> None:
    """Playing.grid() applique bien le facteur ``rate`` à ``first_beat`` et ``period``."""
    from deezy_api import protocol as P
    from deezy_api.services.timeline import Playing

    track = P.TrackInfo(
        id=1,
        title="Fast",
        artist="Test",
        artist_id=10,
        audio_url="/api/audio/preview/1",
        duration_ms=30_000,
        bpm=160.0,
        beat_period=0.375,
        first_beat=0.4,
    )
    playing = Playing(track=track, start_ts=5_000, rate=1.04)
    g = playing.grid()
    assert g.first_beat == pytest.approx(0.4 / 1.04)
    assert g.period == pytest.approx(0.375 / 1.04)


@pytest.mark.asyncio
async def test_live_plv_stays_above_0_8_across_real_track_transition() -> None:
    """Test d'intégration : Simulator + Player + UnissonEngine sur transition 144 → 178 BPM (rate ≠ 1)."""
    from deezy_api import protocol as P
    from deezy_api.party import Party
    from deezy_api.services import wiring
    from deezy_api.services.timeline import Playing

    party = Party("INTP")
    wiring.attach_all(party)
    sim = party.services["simulator"]
    tl = party.services["timeline"]
    player = party.services["player"]
    eng = party.services["unisson"]

    for _ in range(6):
        await sim.add()
    for g in sim.sims.values():
        g.params["sync"] = 0.98
        g.params["energy"] = 0.85

    t0 = 1_795_835_000_000
    tr1 = P.TrackInfo(
        id=101,
        title="Sirens",
        artist="Hyphen Hyphen",
        artist_id=1,
        audio_url="/api/audio/preview/101",
        duration_ms=30_000,
        bpm=144.0,
        beat_period=60.0 / 144.0,
        first_beat=0.19,
    )
    tr2 = P.TrackInfo(
        id=102,
        title="Like Boys",
        artist="Anitta",
        artist_id=2,
        audio_url="/api/audio/preview/102",
        duration_ms=30_000,
        bpm=178.0,
        beat_period=60.0 / 178.0,
        first_beat=0.14,
    )
    tr3 = P.TrackInfo(
        id=103,
        title="Slow Groove",
        artist="Test",
        artist_id=3,
        audio_url="/api/audio/preview/103",
        duration_ms=30_000,
        bpm=102.0,
        beat_period=60.0 / 102.0,
        first_beat=0.22,
    )
    tl.current = Playing(track=tr1, start_ts=t0, rate=1.0)
    tl.record_grid(float(t0), tl.current.grid())

    # 45 s en temps simulé à 4 Hz ; deux transitions réelles via Player._switch (144→178 et 178→102 BPM)
    observed: list[tuple[float, float]] = []
    for step in range(180):
        ts = t0 + step * 250
        if step == 60:  # t = 15.0 s
            tl.next = Playing(track=tr2, start_ts=ts - 140, rate=1.03)
            await player._switch(ts)
        elif step == 120:  # t = 30.0 s
            tl.next = Playing(track=tr3, start_ts=ts - 220, rate=0.97)
            await player._switch(ts)
        await sim._emit_motion(float(ts))
        eng.compute(ts)
        sec = step * 0.25
        # Vérifier avant, PENDANT les fenêtres chevauchantes et juste après
        if sec >= 10.0:
            plvs = [pg.plv for pg in eng.per_guest.values() if pg.plv is not None]
            assert plvs, f"Aucun PLV calculé à t={sec}s"
            mean_plv = float(np.mean(plvs))
            observed.append((sec, mean_plv))
            assert mean_plv > 0.80, f"PLV moyen trop bas à t={sec:.2f}s : {mean_plv:.3f}"

    assert len(observed) >= 120


def test_local_period_filter_rejects_mid_beat_rebounds_on_large_tempo_jump() -> None:
    """Transition 90 → 180 BPM : les rebonds à demi-temps du morceau lent restent filtrés."""
    t0 = 10_000.0
    switch_ms = t0 + 4_000.0
    g_slow = S.Grid(start_ms=t0, first_beat=0.0, period=60.0 / 90.0)
    g_fast = S.Grid(start_ms=switch_ms, first_beat=0.0, period=60.0 / 180.0)

    def grid_at(ts: float) -> S.Grid:
        return g_slow if ts < switch_ms else g_fast

    def phase_at(t_ms: S.Arr) -> S.Arr:
        return np.asarray(
            [
                ((float(ts) - grid_at(float(ts)).start_ms) / 1000.0)
                / grid_at(float(ts)).period
                % 1.0
                for ts in t_ms
            ],
            dtype=np.float64,
        )

    # Signal avec pic principal sur chaque temps + rebond secondaire à mi-temps sur la partie 90 BPM
    ts = t0 + np.arange(160) * 50.0  # 8 s à 20 Hz
    y = np.zeros_like(ts)
    for i, t in enumerate(ts):
        g = grid_at(float(t))
        ph = ((float(t) - g.start_ms) / 1000.0 / g.period) % 1.0
        y[i] = 5.0 * np.exp(-ph * 8.0)
        if t < switch_ms:
            # rebond secondaire à phase 0,5 (0,333 s après le temps principal)
            y[i] += 3.2 * np.exp(-(((ph - 0.5) % 1.0) * 10.0))
    samples = np.column_stack([ts, np.zeros_like(ts), y, np.zeros_like(ts)])

    mf = S.motion_features(
        samples,
        False,
        float(ts[-1]),
        g_fast,
        phase_fn=phase_at,
        period_fn=lambda t: grid_at(t).period,
        min_period=g_fast.period,
    )
    assert mf is not None and mf.plv is not None
    assert mf.plv > 0.90, f"PLV trop bas avec rebonds sur 90→180 BPM : {mf.plv:.3f}"


def test_motion_gate_ramps_between_thresholds() -> None:
    assert S.motion_gate(0.05) == 0.0
    assert 0.0 < S.motion_gate(0.3) < 1.0
    assert S.motion_gate(1.5) == 1.0


def test_still_phones_do_not_create_unisson() -> None:
    """Téléphones posés : le bruit de capteur ne doit produire aucune synchronie."""
    t = times()
    envs, gates = {}, {}
    for i in range(3):
        rng = np.random.default_rng(100 + i)
        still = np.column_stack([t, rng.normal(0, 0.03, (t.size, 3))])
        f = S.motion_features(still, False, t[-1], GRID)
        assert f is not None
        envs[str(i)] = f.envelope
        gates[str(i)] = S.motion_gate(f.energy_raw)
    sync, per = S.group_sync(envs, gates=gates)
    assert sync == 0.0
    assert max(per.values()) == 0.0


def test_gate_keeps_real_dancers_and_mutes_pairs_with_a_still_phone() -> None:
    t = times()
    envs, gates = {}, {}
    for i in range(2):
        f = S.motion_features(bounce(t, seed=i), False, t[-1], GRID)
        assert f is not None
        envs[str(i)] = f.envelope
        gates[str(i)] = S.motion_gate(f.energy_raw)
    assert min(gates.values()) == 1.0
    both, _ = S.group_sync(envs, gates=gates)
    assert both is not None and both > 0.8
    rng = np.random.default_rng(7)
    f = S.motion_features(
        np.column_stack([t, rng.normal(0, 0.03, (t.size, 3))]), False, t[-1], GRID
    )
    assert f is not None
    envs["still"], gates["still"] = f.envelope, S.motion_gate(f.energy_raw)
    sync, per = S.group_sync(envs, gates=gates)
    assert sync is not None and sync < both / 2
    assert per["still"] == 0.0


def test_debias_plv_removes_small_sample_bias() -> None:
    """Des pics au hasard donnent un PLV brut d'environ 1/√n : corrigé, il retombe près de 0."""
    rng = np.random.default_rng(3)
    raw, fixed = [], []
    for _ in range(300):
        ph = rng.uniform(0, 2 * np.pi, 10)
        v = float(np.abs(np.mean(np.exp(1j * ph))))
        raw.append(v)
        fixed.append(S.debias_plv(v, 10))
    assert np.mean(raw) > 0.25
    assert np.mean(fixed) < 0.15
    assert S.debias_plv(1.0, 10) == 1.0
    assert S.debias_plv(0.9, 12) > 0.85


def test_independent_movers_stay_near_zero() -> None:
    """Chacun son tempo : la synchronie corrigée du hasard reste basse, loin des danseurs calés."""
    t = times()
    envs = {}
    for i, tempo in enumerate((0.77, 1.13, 1.41)):
        f = S.motion_features(
            bounce(t, tempo=tempo, phase_shift=0.2 * i, seed=i), False, t[-1], GRID
        )
        assert f is not None
        envs[str(i)] = f.envelope
    sync, _ = S.group_sync(envs)
    assert sync is not None and sync < 0.2
