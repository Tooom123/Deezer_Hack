"""Traitement du signal (fonctions pures, testées avec des signaux synthétiques).

Principe : on ne prétend jamais que le cœur se cale sur le tempo. On mesure si les corps
réagissent *au même moment* (synchronie entre invités) et si les mouvements tombent sur
la grille de temps du titre (cohérence de phase).

Mouvement (MASTER_PROMPT §6) :
- norme de l'accélération sans la gravité (passe-haut si seule l'accélération avec gravité existe),
  enveloppe lissée ;
- énergie = RMS sur 4 s, normalisée par la ligne de base de l'invité ;
- calage sur le temps = PLV entre les pics de mouvement et la grille de temps ;
- synchronie de groupe = moyenne des corrélations deux à deux des enveloppes (fenêtre 8 s,
  décalage toléré ±250 ms) ;
- M = 0,6 × synchronie + 0,4 × PLV moyen.

Pouls :
- rééchantillonnage à 1 Hz, écart à la médiane glissante 60 s, z-score ;
- Pearson deux à deux sur 25 s, moyenne par transformée de Fisher ; H = moyenne ramenée à [0, 1].
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass
from itertools import combinations

import numpy as np
from numpy.typing import NDArray
from scipy import signal as sps

FS = 20.0  # Hz, échantillonnage du mouvement
SYNC_WINDOW_S = 8.0
ENERGY_WINDOW_S = 4.0
MAX_LAG_S = 0.25
HR_WINDOW_S = 25.0
HR_BASELINE_S = 60.0
ENERGY_FLOOR = 0.6  # m/s² : ligne de base minimale (invité immobile)
# Porte de bruit : sous GATE_LOW (téléphone posé ou tenu sans bouger), l'enveloppe n'est que du
# bruit de capteur et ne doit produire ni synchronie ni calage ; pleine contribution dès GATE_HIGH.
GATE_LOW = 0.15  # m/s² RMS
GATE_HIGH = 0.45  # m/s² RMS
# Plancher de hasard : le maximum de corrélation sur ±250 ms de deux enveloppes indépendantes
# vaut environ 0,15 (mesuré sur signaux synthétiques) ; on le retranche pour que des invités
# qui bougent chacun de leur côté restent près de zéro.
SYNC_CHANCE = 0.15

Arr = NDArray[np.float64]


@dataclass(frozen=True)
class Grid:
    """Grille de temps du titre en cours, en temps serveur."""

    start_ms: float  # heure serveur de la position 0 du titre
    first_beat: float  # s
    period: float  # s par temps

    def phase(self, t_ms: Arr) -> Arr:
        beats = ((t_ms - self.start_ms) / 1000.0 - self.first_beat) / self.period
        return np.asarray(np.mod(beats, 1.0), dtype=np.float64)


# ---------------------------------------------------------------------- mouvement
def resample(
    samples: Arr, t_end_ms: float, window_s: float, fs: float = FS
) -> tuple[Arr, Arr] | None:
    """Rééchantillonne des échantillons (n, 4) [ts_ms, x, y, z] sur une grille régulière."""
    if samples.shape[0] < 4:
        return None
    n = int(window_s * fs)
    t = t_end_ms - (np.arange(n)[::-1] / fs) * 1000.0
    ts = samples[:, 0]
    if ts[-1] - ts[0] < 0.5 * window_s * 1000.0:
        return None
    xyz = np.stack([np.interp(t, ts, samples[:, k]) for k in (1, 2, 3)], axis=1)
    # Hors de la plage mesurée, np.interp prolonge la dernière valeur : on considère ces
    # points comme immobiles (valeur moyenne).
    outside = (t < ts[0]) | (t > ts[-1] + 300.0)
    if outside.any():
        xyz[outside] = xyz[~outside].mean(axis=0) if (~outside).any() else 0.0
    return t, xyz


def linear_magnitude(xyz: Arr, gravity: bool, fs: float = FS) -> Arr:
    """Norme de l'accélération sans la gravité."""
    if gravity:
        if xyz.shape[0] > 15:
            sos = sps.butter(2, 0.4, btype="highpass", fs=fs, output="sos")
            xyz = sps.sosfiltfilt(sos, xyz, axis=0)
        else:
            xyz = xyz - xyz.mean(axis=0)
    return np.asarray(np.linalg.norm(xyz, axis=1), dtype=np.float64)


def envelope(mag: Arr, fs: float = FS, smooth_s: float = 0.12) -> Arr:
    """Enveloppe lissée par fenêtre de Hann (préserve la finesse des pics jusqu'à 180 BPM)."""
    k = max(1, round(smooth_s * fs))
    if k <= 1:
        return np.asarray(mag, dtype=np.float64)
    if k % 2 == 0:
        k += 1
    win = np.hanning(k + 2)[1:-1]
    win = win / float(win.sum())
    return np.asarray(np.convolve(mag, win, mode="same"), dtype=np.float64)


def rms(x: Arr) -> float:
    return float(np.sqrt(np.mean(np.square(x)))) if x.size else 0.0


def detect_peaks(env: Arr, fs: float = FS, min_interval_s: float = 0.22) -> NDArray[np.intp]:
    """Pics de mouvement : au plus un par ``min_interval_s`` (≈ 0,72 temps), assez marqués."""
    sd = float(np.std(env))
    if env.size < 5 or sd < 1e-6:
        return np.empty(0, dtype=np.intp)
    dist = max(1, round(min_interval_s * fs))
    peaks, _ = sps.find_peaks(
        env,
        distance=dist,
        prominence=0.95 * sd,
        height=float(np.mean(env)) + 0.65 * sd,
    )
    return np.asarray(peaks, dtype=np.intp)


def refine_peak_times(env: Arr, t_ms: Arr, peaks: NDArray[np.intp], fs: float = FS) -> Arr:
    """Interpolation parabolique sous-échantillon des dates de pics (réduit le jitter 20 Hz)."""
    if peaks.size == 0:
        return np.empty(0, dtype=np.float64)
    dt_ms = 1000.0 / fs
    n = env.size
    out = np.empty(peaks.size, dtype=np.float64)
    for j, i in enumerate(peaks):
        idx = int(i)
        if 0 < idx < n - 1:
            y0, y1, y2 = float(env[idx - 1]), float(env[idx]), float(env[idx + 1])
            denom = y0 - 2.0 * y1 + y2
            delta = 0.5 * (y0 - y2) / denom if abs(denom) > 1e-12 else 0.0
            delta = float(np.clip(delta, -0.5, 0.5))
            out[j] = float(t_ms[idx]) + delta * dt_ms
        else:
            out[j] = float(t_ms[idx])
    return out


def plv(
    peak_times_ms: Arr,
    grid: Grid | None,
    *,
    phase_fn: Callable[[Arr], Arr] | None = None,
) -> float | None:
    """Cohérence de phase (Phase Locking Value) entre les pics et la grille de temps."""
    if peak_times_ms.size < 3:
        return None
    if phase_fn is not None:
        ph = phase_fn(peak_times_ms) * 2.0 * np.pi
    elif grid is not None:
        ph = grid.phase(peak_times_ms) * 2.0 * np.pi
    else:
        return None
    return debias_plv(float(np.abs(np.mean(np.exp(1j * ph)))), int(peak_times_ms.size))


def debias_plv(value: float, n: int) -> float:
    """Retire le biais de petit échantillon du PLV (cohérence de phase par paires, Vinck 2010).

    Avec n pics au hasard, le PLV brut vaut en moyenne ~1/√n (0,3 pour 10 pics) au lieu de 0.
    L'estimateur (n·PLV² − 1)/(n − 1) est sans biais ; on en prend la racine, bornée à [0, 1].
    """
    if n < 2:
        return 0.0
    ppc = (n * value * value - 1.0) / (n - 1.0)
    return float(np.sqrt(np.clip(ppc, 0.0, 1.0)))


def max_lag_corr(a: Arr, b: Arr, max_lag: int) -> float:
    """Corrélation de Pearson maximale pour un décalage dans [−max_lag, +max_lag] échantillons."""
    n = min(a.size, b.size)
    if n < 8:
        return 0.0
    a = a[-n:]
    b = b[-n:]
    best = -1.0
    for lag in range(-max_lag, max_lag + 1):
        if lag >= 0:
            x, y = a[lag:], b[: n - lag]
        else:
            x, y = a[: n + lag], b[-lag:]
        sx, sy = float(np.std(x)), float(np.std(y))
        if sx < 1e-9 or sy < 1e-9:
            continue
        r = float(np.mean((x - x.mean()) * (y - y.mean())) / (sx * sy))
        best = max(best, r)
    return float(np.clip(best, -1.0, 1.0)) if best > -1.0 else 0.0


def motion_gate(energy_raw: float) -> float:
    """Poids 0..1 d'un invité selon son énergie de mouvement (0 = immobile, 1 = bouge vraiment)."""
    return float(np.clip((energy_raw - GATE_LOW) / (GATE_HIGH - GATE_LOW), 0.0, 1.0))


def group_sync(
    envs: dict[str, Arr],
    fs: float = FS,
    max_lag_s: float = MAX_LAG_S,
    gates: dict[str, float] | None = None,
) -> tuple[float | None, dict[str, float]]:
    """Moyenne des corrélations deux à deux (≥ 0) ; contribution de chacun = moyenne de ses paires.

    ``gates`` (poids 0..1 par invité, voir ``motion_gate``) : une paire compte au prorata du
    moins actif des deux, pour que le bruit de téléphones immobiles ne crée pas d'unisson.
    """
    ids = list(envs)
    if len(ids) < 2:
        return None, {}
    lag = round(max_lag_s * fs)
    per: dict[str, list[float]] = {i: [] for i in ids}
    pairs: list[float] = []
    for a, b in combinations(ids, 2):
        r = max(0.0, (max_lag_corr(envs[a], envs[b], lag) - SYNC_CHANCE) / (1.0 - SYNC_CHANCE))
        if gates is not None:
            r *= min(gates.get(a, 1.0), gates.get(b, 1.0))
        pairs.append(r)
        per[a].append(r)
        per[b].append(r)
    return float(np.mean(pairs)), {i: float(np.mean(v)) for i, v in per.items()}


@dataclass
class MotionFeatures:
    energy_raw: float  # RMS (m/s²) sur 4 s
    envelope: Arr  # enveloppe sur la fenêtre de synchronie
    plv: float | None


def _filter_peaks_by_local_period(
    env: Arr,
    t_ms: Arr,
    peaks: NDArray[np.intp],
    period_fn: Callable[[float], float],
) -> NDArray[np.intp]:
    """Supprime les pics trop proches selon la période locale (même règle que find_peaks)."""
    if peaks.size <= 1:
        return peaks
    order = peaks[np.argsort(env[peaks])[::-1]]
    kept: list[tuple[int, float, float]] = []
    for idx in order:
        i = int(idx)
        ti = float(t_ms[i])
        pi = period_fn(ti)
        if all(abs(ti - tk) >= max(0.22, 0.72 * min(pi, pk)) * 1000.0 for _, tk, pk in kept):
            kept.append((i, ti, pi))
    kept.sort(key=lambda item: item[0])
    return np.asarray([item[0] for item in kept], dtype=np.intp)


def motion_features(
    samples: Arr,
    gravity: bool,
    now_ms: float,
    grid: Grid | None,
    *,
    phase_fn: Callable[[Arr], Arr] | None = None,
    period_fn: Callable[[float], float] | None = None,
    min_period: float | None = None,
) -> MotionFeatures | None:
    rs = resample(samples, now_ms, SYNC_WINDOW_S)
    if rs is None:
        return None
    t, xyz = rs
    mag = linear_magnitude(xyz, gravity)
    ref_period = (
        min_period if min_period is not None else (grid.period if grid is not None else None)
    )
    smooth_s = min(0.12, 0.28 * ref_period) if ref_period is not None else 0.12
    env = envelope(mag, smooth_s=smooth_s)
    n_energy = int(ENERGY_WINDOW_S * FS)
    energy = rms(mag[-n_energy:])
    min_gap = max(0.22, 0.72 * ref_period) if ref_period is not None else 0.22
    pk = detect_peaks(env, min_interval_s=min_gap)
    if period_fn is not None and pk.size > 1:
        pk = _filter_peaks_by_local_period(env, t, pk, period_fn)
    peak_times = refine_peak_times(env, t, pk) if pk.size else np.empty(0, dtype=np.float64)
    p = (
        plv(peak_times, grid, phase_fn=phase_fn)
        if (grid is not None or phase_fn is not None) and peak_times.size
        else None
    )
    return MotionFeatures(energy_raw=energy, envelope=env, plv=p)


def normalized_energy(rms_now: float, baseline: float | None) -> float:
    """Énergie 0..1 : moitié absolue, moitié relative à la ligne de base de l'invité."""
    base = max(ENERGY_FLOOR, baseline or ENERGY_FLOOR)
    absolute = 1.0 - np.exp(-rms_now / 2.5)
    relative = 1.0 - np.exp(-(rms_now / base) / 1.4)
    return float(np.clip(0.5 * absolute + 0.5 * relative, 0.0, 1.0))


def motion_score(sync: float | None, plv_mean: float | None) -> float | None:
    """Mouvement combiné : 0,6 synchronie de groupe + 0,3 PLV moyen (renormalisé)."""
    parts = [(0.6, sync), (0.3, plv_mean)]
    avail = [(w, v) for w, v in parts if v is not None]
    if not avail:
        return None
    return float(sum(w * v for w, v in avail) / sum(w for w, _ in avail))


# --------------------------------------------------------------------------- pouls
def resample_hr(series: Arr, now_ms: float, span_s: float = HR_BASELINE_S) -> Arr | None:
    """Série (n, 2) [ts_ms, bpm] → bpm à 1 Hz sur ``span_s`` (NaN hors de la plage mesurée)."""
    if series.shape[0] < 3:
        return None
    t = now_ms - np.arange(int(span_s))[::-1] * 1000.0
    out = np.interp(t, series[:, 0], series[:, 1])
    out[(t < series[0, 0]) | (t > series[-1, 0] + 3000.0)] = np.nan
    return np.asarray(out, dtype=np.float64)


def hr_deviation_z(bpm_1hz: Arr, window_s: float = HR_WINDOW_S) -> Arr | None:
    """Écart à la médiane glissante (60 s) puis z-score sur la fenêtre de 25 s."""
    dev = np.full_like(bpm_1hz, np.nan)
    for i in range(bpm_1hz.size):
        past = bpm_1hz[max(0, i - int(HR_BASELINE_S) + 1) : i + 1]
        past = past[~np.isnan(past)]
        if past.size and not np.isnan(bpm_1hz[i]):
            dev[i] = bpm_1hz[i] - float(np.median(past))
    w = dev[-int(window_s) :]
    if np.isnan(w).any() or w.size < int(window_s):
        return None
    sd = float(np.std(w))
    if sd < 1e-6:
        return np.zeros_like(w)
    return np.asarray((w - w.mean()) / sd, dtype=np.float64)


def fisher_mean(rs: list[float]) -> float:
    z = np.arctanh(np.clip(np.asarray(rs, dtype=np.float64), -0.999, 0.999))
    return float(np.tanh(np.mean(z)))


def hr_sync(series: dict[str, Arr], now_ms: float) -> tuple[float | None, dict[str, float], bool]:
    """Renvoie (H, contribution par invité, en_chauffe)."""
    zs: dict[str, Arr] = {}
    any_data = False
    for gid, s in series.items():
        if s.shape[0] == 0:
            continue
        any_data = True
        r = resample_hr(s, now_ms)
        if r is None:
            continue
        z = hr_deviation_z(r)
        if z is not None:
            zs[gid] = z
    if len(zs) < 2:
        return None, {}, any_data
    per: dict[str, list[float]] = {g: [] for g in zs}
    pairs: list[float] = []
    for a, b in combinations(zs, 2):
        sa, sb = float(np.std(zs[a])), float(np.std(zs[b]))
        corr = 0.0 if sa < 1e-9 or sb < 1e-9 else float(np.corrcoef(zs[a], zs[b])[0, 1])
        pairs.append(corr)
        per[a].append(corr)
        per[b].append(corr)
    h = max(0.0, fisher_mean(pairs))
    return h, {g: max(0.0, fisher_mean(v)) for g, v in per.items()}, False


# ----------------------------------------------------------------------- indice
# Indice sans pouls : 0,6 mouvement de groupe + 0,3 mouvement en rythme (PLV) + 0,1 voix salle
UNISSON_WEIGHTS = {"group": 0.6, "beat": 0.3, "voice": 0.1}
WEIGHTS = {"m": 0.90, "h": 0.0, "v": 0.10}


def combine_unisson(
    motion_group: float | None, motion_beat: float | None, voice: float | None
) -> float | None:
    """Combinaison pondérée 0,6 / 0,3 / 0,1 renormalisée selon les signaux disponibles (0..1)."""
    parts = [("group", motion_group), ("beat", motion_beat), ("voice", voice)]
    avail = [(UNISSON_WEIGHTS[k], x) for k, x in parts if x is not None]
    if not avail:
        return None
    return float(sum(w * x for w, x in avail) / sum(w for w, _ in avail))


def combine(m: float | None, h: float | None, v: float | None) -> float | None:
    """Combinaison pondérée renormalisée selon les signaux disponibles (0..1, sans pouls)."""
    parts = [("m", m), ("h", h), ("v", v)]
    avail = [(WEIGHTS[k], x) for k, x in parts if x is not None and WEIGHTS[k] > 0.0]
    if not avail:
        return None
    return float(sum(w * x for w, x in avail) / sum(w for w, _ in avail))


def ema_alpha(dt_s: float, tau_s: float = 3.0) -> float:
    return float(1.0 - np.exp(-dt_s / tau_s))
