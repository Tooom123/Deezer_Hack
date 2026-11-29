"use client";

/**
 * Lecteur d'extraits (adaptateur PLAYER=preview) : WebAudio, programmation en temps serveur,
 * fondus calés sur le temps, vitesse ±4 %, ducking du DJ (−12 dB en 150 ms) et analyseur
 * (énergie audio pour les lumières de la Scène).
 */
import type { ServerClock } from "@/lib/clock";
import type { DriveMix } from "./drive";

export interface Cue {
  track: {
    id: number;
    audioUrl: string;
    firstBeat?: number;
    durationMs?: number;
    bpm?: number;
  };
  startAtServerTs: number;
  fadeMs: number;
  rate: number;
  /** départ en cours de titre (blind test), en ms */
  offsetMs?: number;
}

interface Voice {
  id: number;
  src: AudioBufferSourceNode;
  gain: GainNode;
  startCtx: number;
  rate: number;
}

const DUCK_DB = -12;
const DUCK_RAMP_S = 0.15;
// Mix vivant : fréquences de coupure des trois couches et constante de temps des gains
const DRIVE_LOW_HZ = 200;
const DRIVE_HIGH_HZ = 2500;
const DRIVE_TAU_S = 0.35;

export class PreviewPlayer {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private duck!: GainNode;
  /** point de mixage des extraits, avant le mix vivant */
  private bus!: GainNode;
  private dry!: GainNode;
  private wet!: GainNode;
  private layers!: { low: GainNode; mid: GainNode; high: GainNode };
  private drive: DriveMix | null = null;
  analyser!: AnalyserNode;
  private buffers = new Map<number, Promise<AudioBuffer | null>>();
  private voices: Voice[] = [];
  private freq: Uint8Array<ArrayBuffer> = new Uint8Array(0);
  volume = 1;
  muted = false;
  lastError: string | null = null;
  private duckUntil = 0;

  constructor(private clock: ServerClock) {}

  get ready(): boolean {
    return this.ctx !== null && this.ctx.state === "running";
  }

  /** Doit être appelée depuis un geste (politique d'autoplay des navigateurs). */
  async unlock(): Promise<void> {
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx({ latencyHint: "playback" });
      this.master = this.ctx.createGain();
      this.duck = this.ctx.createGain();
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.smoothingTimeConstant = 0.6;
      this.freq = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.buildDrive(this.ctx);
      this.duck.connect(this.master);
      this.master.connect(this.analyser);
      this.analyser.connect(this.ctx.destination);
      this.master.gain.value = this.volume;
      this.setDrive(this.drive, true);
    }
    if (this.ctx.state !== "running") await this.ctx.resume();
  }

  /**
   * Mix vivant : le bus part en direct (mix d'origine) et dans trois couches (socle, corps,
   * éclat) séparées par des filtres de Linkwitz-Riley d'ordre 4, dont la somme rend le morceau.
   */
  private buildDrive(ctx: AudioContext): void {
    const filter = (
      type: "lowpass" | "highpass",
      hz: number,
    ): [BiquadFilterNode, BiquadFilterNode] => {
      const make = () => {
        const f = ctx.createBiquadFilter();
        f.type = type;
        f.frequency.value = hz;
        f.Q.value = Math.SQRT1_2;
        return f;
      };
      const a = make();
      const b = make();
      a.connect(b);
      return [a, b];
    };
    this.bus = ctx.createGain();
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.wet.gain.value = 0;
    this.layers = { low: ctx.createGain(), mid: ctx.createGain(), high: ctx.createGain() };
    const [lowIn, lowOut] = filter("lowpass", DRIVE_LOW_HZ);
    const [restIn, restOut] = filter("highpass", DRIVE_LOW_HZ);
    const [midIn, midOut] = filter("lowpass", DRIVE_HIGH_HZ);
    const [highIn, highOut] = filter("highpass", DRIVE_HIGH_HZ);
    this.bus.connect(this.dry).connect(this.duck);
    this.bus.connect(lowIn);
    this.bus.connect(restIn);
    restOut.connect(midIn);
    restOut.connect(highIn);
    lowOut.connect(this.layers.low).connect(this.wet);
    midOut.connect(this.layers.mid).connect(this.wet);
    highOut.connect(this.layers.high).connect(this.wet);
    this.wet.connect(this.duck);
  }

  /** Applique le mix vivant (gains des couches) ; `null` rend le mix d'origine. */
  setDrive(mix: DriveMix | null, immediate = false): void {
    this.drive = mix;
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const to = (p: AudioParam, v: number) => {
      if (immediate) p.setValueAtTime(v, t);
      else p.setTargetAtTime(v, t, DRIVE_TAU_S);
    };
    to(this.dry.gain, mix ? 0 : 1);
    to(this.wet.gain, mix ? mix.lift : 0);
    if (mix) {
      to(this.layers.low.gain, mix.low);
      to(this.layers.mid.gain, mix.mid);
      to(this.layers.high.gain, mix.high);
    }
  }

  /** heure AudioContext correspondant à une heure serveur */
  private ctxTimeOf(serverTs: number): number {
    const ctx = this.ctx!;
    return ctx.currentTime + (serverTs - this.clock.now()) / 1000;
  }

  preload(id: number, url: string): Promise<AudioBuffer | null> {
    let p = this.buffers.get(id);
    if (!p) {
      p = (async () => {
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          const data = await res.arrayBuffer();
          const ctx = this.ctx ?? new OfflineAudioContext(1, 1, 44100);
          return await ctx.decodeAudioData(data);
        } catch (e) {
          this.lastError = e instanceof Error ? e.message : "audio indisponible";
          this.buffers.delete(id);
          return null;
        }
      })();
      this.buffers.set(id, p);
      if (this.buffers.size > 12) this.buffers.delete(this.buffers.keys().next().value!);
    }
    return p;
  }

  /** Programme un extrait : départ à l'heure serveur, fondu entrant, fondu sortant des autres. */
  async schedule(cue: Cue): Promise<void> {
    const buf = await this.preload(cue.track.id, cue.track.audioUrl);
    if (!buf || !this.ctx) return;
    if (this.voices.some((v) => v.id === cue.track.id)) return;
    const ctx = this.ctx;
    const startCtx = this.ctxTimeOf(cue.startAtServerTs);
    const now = ctx.currentTime;
    const rate = Math.max(0.96, Math.min(1.04, cue.rate || 1));
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const gain = ctx.createGain();
    src.connect(gain).connect(this.bus);

    const fade = Math.max(0.05, cue.fadeMs / 1000);
    // l'entrée du premier temps marque la transition : fondu centré sur lui
    const beatCtx = startCtx + (cue.track.firstBeat ?? 0) / rate;
    const fadeStart = Math.max(now, beatCtx - fade / 2);
    let offset = 0;
    let when = startCtx;
    if (startCtx < now) {
      offset = (now - startCtx) * rate; // arrivée en retard : on rattrape la position
      when = now;
    }
    if (offset >= buf.duration - 0.2) return;
    gain.gain.setValueAtTime(0, now);
    gain.gain.setValueAtTime(0, fadeStart);
    gain.gain.linearRampToValueAtTime(1, fadeStart + fade);
    src.start(when, offset);
    // fin : fondu de sortie sur les 1,5 dernières secondes de l'extrait
    const endCtx = startCtx + buf.duration / rate;
    gain.gain.setValueAtTime(1, Math.max(fadeStart + fade, endCtx - 1.5));
    gain.gain.linearRampToValueAtTime(0, endCtx);

    for (const v of this.voices) {
      v.gain.gain.cancelScheduledValues(fadeStart);
      v.gain.gain.setValueAtTime(v.gain.gain.value, fadeStart);
      v.gain.gain.linearRampToValueAtTime(0, fadeStart + fade);
      try {
        v.src.stop(fadeStart + fade + 0.05);
      } catch {
        /* déjà arrêtée */
      }
    }
    const voice: Voice = { id: cue.track.id, src, gain, startCtx, rate };
    src.onended = () => {
      this.voices = this.voices.filter((v) => v !== voice);
    };
    this.voices.push(voice);
  }

  stopAll(): void {
    for (const v of this.voices) {
      try {
        v.src.stop();
      } catch {
        /* rien */
      }
    }
    this.voices = [];
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.ctx)
      this.master.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.4);
  }

  setMuted(m: boolean): void {
    this.muted = m;
    this.setVolume(this.volume);
  }

  /** Ducking : la musique baisse de 12 dB en 150 ms pendant que le DJ parle. */
  duckFor(ms: number): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    const low = Math.pow(10, DUCK_DB / 20);
    this.duckUntil = Math.max(this.duckUntil, t + ms / 1000);
    const g = this.duck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(low, t + DUCK_RAMP_S);
    g.setValueAtTime(low, this.duckUntil);
    g.linearRampToValueAtTime(1, this.duckUntil + 0.4);
  }

  /** Le DJ est interrompu : la musique remonte tout de suite. */
  unduck(): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.duckUntil = t;
    const g = this.duck.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(1, t + 0.25);
  }

  /** Énergie audio instantanée 0..1 (basses + médiums), pour les lumières. */
  level(): number {
    if (!this.ctx || !this.analyser) return 0;
    this.analyser.getByteFrequencyData(this.freq);
    let sum = 0;
    const n = Math.min(48, this.freq.length);
    for (let i = 1; i < n; i++) sum += this.freq[i]!;
    return sum / ((n - 1) * 255);
  }

  /** Position (s) de l'extrait en cours selon l'horloge audio (pour la correction de dérive). */
  positionOf(id: number): number | null {
    const v = this.voices.find((x) => x.id === id);
    if (!v || !this.ctx) return null;
    return (this.ctx.currentTime - v.startCtx) * v.rate;
  }

  /** Correction de dérive (Radio) : ±2 % de vitesse si l'écart dépasse 80 ms. */
  correctDrift(id: number, expectedPosS: number): number {
    const v = this.voices.find((x) => x.id === id);
    const pos = this.positionOf(id);
    if (!v || pos == null || !this.ctx) return 0;
    const drift = pos - expectedPosS;
    const base = v.rate;
    let target = base;
    if (Math.abs(drift) > 0.08) target = base * (drift > 0 ? 0.98 : 1.02);
    v.src.playbackRate.setTargetAtTime(target, this.ctx.currentTime, 0.2);
    return drift;
  }
}
