/**
 * Synchronisation d'horloge façon NTP (même algorithme que apps/api/deezy_api/services/clock.py).
 * offset = horloge serveur − horloge client.
 */

export interface PingSample {
  t0: number; // envoi client
  t1: number; // réception serveur
  t2: number; // émission serveur
  t3: number; // réception client
}

export interface ClockEstimate {
  offsetMs: number;
  rttMs: number;
  samples: number;
}

export const rttOf = (s: PingSample) => s.t3 - s.t0 - (s.t2 - s.t1);
export const offsetOf = (s: PingSample) => (s.t1 - s.t0 + (s.t2 - s.t3)) / 2;

export function median(values: number[]): number {
  if (values.length === 0) throw new Error("median: liste vide");
  const v = [...values].sort((a, b) => a - b);
  const mid = Math.floor(v.length / 2);
  return v.length % 2 ? v[mid]! : (v[mid - 1]! + v[mid]!) / 2;
}

/** Médiane des décalages des `keep` pings au plus court aller-retour. */
export function estimateOffset(samples: PingSample[], keep = 4): ClockEstimate {
  if (samples.length === 0) throw new Error("au moins un échantillon est nécessaire");
  const best = [...samples].sort((a, b) => rttOf(a) - rttOf(b)).slice(0, Math.max(1, keep));
  return {
    offsetMs: median(best.map(offsetOf)),
    rttMs: median(best.map(rttOf)),
    samples: samples.length,
  };
}

/** Horloge locale corrigée : renvoie l'heure serveur estimée. */
export class ServerClock {
  offsetMs = 0;
  rttMs = 0;
  synced = false;
  private pending: PingSample[] = [];

  now(): number {
    return Date.now() + this.offsetMs;
  }

  toLocal(serverTs: number): number {
    return serverTs - this.offsetMs;
  }

  /** Converti une heure serveur en temps `performance.now()` (pour WebAudio / rAF). */
  serverToPerf(serverTs: number): number {
    return performance.now() + (serverTs - this.now());
  }

  addSample(s: PingSample): void {
    this.pending.push(s);
  }

  commit(): ClockEstimate | null {
    if (this.pending.length === 0) return null;
    const est = estimateOffset(this.pending);
    this.offsetMs = est.offsetMs;
    this.rttMs = est.rttMs;
    this.synced = true;
    this.pending = [];
    return est;
  }
}
