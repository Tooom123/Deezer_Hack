"""Analyse audio d'un extrait (librosa) : grille de temps, BPM, énergie, sections, répétitions.

Ces caractéristiques alimentent le DJ (bandit LinUCB : tempos rapides, frontières de sections et
répétitions favorisent la synchronie) et l'horloge de temps des Deezy.
"""

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np

from ..adapters.catalog_base import Features

SR = 22050
HOP = 512


def _load(path: Path) -> tuple[np.ndarray, int]:
    import librosa

    try:
        import soundfile as sf

        y, sr = sf.read(str(path), dtype="float32", always_2d=False)
        if y.ndim > 1:
            y = y.mean(axis=1)
        if sr != SR:
            y = librosa.resample(y, orig_sr=sr, target_sr=SR)
        return y, SR
    except Exception:
        y, sr = librosa.load(str(path), sr=SR, mono=True)
        return y, int(sr)


def analyze(path: Path, track_id: int, deezer_bpm: float = 0.0) -> Features:
    import librosa

    y, sr = _load(path)
    duration = float(len(y) / sr)
    if duration < 5:
        raise ValueError("extrait trop court")

    onset_env = librosa.onset.onset_strength(y=y, sr=sr, hop_length=HOP)
    start_bpm = deezer_bpm if 60 <= deezer_bpm <= 200 else 120.0
    tempo, beats = librosa.beat.beat_track(
        onset_envelope=onset_env, sr=sr, hop_length=HOP, start_bpm=start_bpm, units="time"
    )
    beat_times = np.asarray(beats, dtype=float)
    tempo_f = float(np.atleast_1d(tempo)[0])
    if beat_times.size >= 4:
        period = float(np.median(np.diff(beat_times)))
    else:
        period = 60.0 / (tempo_f if tempo_f > 0 else start_bpm)
    bpm = 60.0 / period if period > 0 else start_bpm
    # BPM Deezer fiable quand il existe : on garde la grille librosa mais on corrige l'octave
    if 60 <= deezer_bpm <= 200:
        for k in (2.0, 0.5):
            if abs(bpm * k - deezer_bpm) < abs(bpm - deezer_bpm):
                bpm *= k
        period = 60.0 / bpm
    first_beat = float(beat_times[0]) if beat_times.size else 0.0
    # grille régulière recalée sur le premier temps (les Deezy et le lecteur en ont besoin)
    n = int((duration - first_beat) / period)
    grid = [round(first_beat + i * period, 3) for i in range(max(0, n))]

    rms = librosa.feature.rms(y=y, hop_length=HOP)[0]
    loud_db = 20 * np.log10(np.maximum(1e-5, np.percentile(rms, 90)))
    onset_density = float(np.mean(onset_env))
    # énergie perçue 0..1 : volume (dB) + densité d'attaques
    energy = float(
        np.clip(0.55 * (loud_db + 30) / 24 + 0.45 * np.tanh(onset_density / 2.5), 0.05, 1.0)
    )

    # sections : regroupement agglomératif sur chroma + MFCC synchronisés au temps
    sections: list[float] = [0.0]
    repetition = 0.5
    chorus_at: float | None = None
    try:
        chroma = librosa.feature.chroma_cqt(y=y, sr=sr, hop_length=HOP)
        mfcc = librosa.feature.mfcc(y=y, sr=sr, hop_length=HOP, n_mfcc=13)
        frames = (
            librosa.time_to_frames(beat_times, sr=sr, hop_length=HOP)
            if beat_times.size > 8
            else None
        )
        feat = np.vstack(
            [librosa.util.normalize(chroma, axis=0), librosa.util.normalize(mfcc, axis=1)]
        )
        if frames is not None:
            feat = librosa.util.sync(feat, frames, aggregate=np.median)
        k = int(np.clip(duration / 7, 3, 6))
        bounds = librosa.segment.agglomerative(feat, k)
        if frames is not None:
            times = [
                float(beat_times[min(b, beat_times.size - 1)]) if b > 0 else 0.0 for b in bounds
            ]
        else:
            times = list(librosa.frames_to_time(bounds, sr=sr, hop_length=HOP))
        sections = sorted({round(float(t), 2) for t in times if t < duration - 1})
        rec = librosa.segment.recurrence_matrix(chroma, mode="affinity", sym=True, width=3)
        repetition = float(np.clip(rec.mean() * 8.0, 0.0, 1.0))
        # refrain : la section la plus forte (RMS) qui revient le plus (affinité)
        best, best_score = None, -1.0
        rec_row = rec.sum(axis=0)
        for i, s0 in enumerate(sections):
            s1 = sections[i + 1] if i + 1 < len(sections) else duration
            a, b = librosa.time_to_frames([s0, s1], sr=sr, hop_length=HOP)
            if b - a < 8:
                continue
            score = float(np.mean(rms[a:b])) * (
                1 + float(np.mean(rec_row[a : min(b, rec_row.size)])) / (rec_row.max() + 1e-9)
            )
            if score > best_score:
                best, best_score = s0, score
        chorus_at = best
    except Exception:
        pass

    return Features(
        track_id=track_id,
        bpm=round(bpm, 2),
        first_beat=round(first_beat, 3),
        beat_period=round(period, 4),
        beat_times=grid,
        energy=round(energy, 3),
        sections=sections,
        repetition=round(repetition, 3),
        chorus_at=chorus_at,
        duration=round(duration, 2),
        analyzed=True,
    )


def analyze_safe(args: tuple[str, int, float]) -> dict[str, Any] | None:
    """Point d'entrée pour un pool de processus."""
    path, tid, bpm = args
    try:
        return analyze(Path(path), tid, bpm).model_dump()
    except Exception as exc:
        return {"track_id": tid, "error": str(exc)}
