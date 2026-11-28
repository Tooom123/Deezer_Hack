"use client";

/**
 * Lecteur Deezer complet (adaptateur PLAYER=sdk) : `@deezer/sdk-player` avec le compte Premium
 * de la Scène. Même interface que `PreviewPlayer` (schedule, duckFor, setVolume, level…).
 *
 * Contraintes du SDK (docs/DEEZER_SDK.md) : un seul lecteur, pas d'accès à l'audio, vitesse
 * interdite pour la musique. Une transition = fondu de volume sortant, changement de titre
 * (file d'attente), fondu entrant, à l'heure serveur du cue. Initialisation d'après le kit
 * officiel Unaite × Deezer (public/app.js).
 */
import type { ServerClock } from "@/lib/clock";
import type { Cue } from "./player";
import { deezerSession, deezerToken, gql, installSdkFetchRelay } from "./deezerSession";

const DUCK_GAIN = Math.pow(10, -12 / 20);
const MIX_INTERVAL_MS = 40;

/* Sous-ensemble du SDK utilisé ici (les types publiés passent par des espaces de noms internes). */
interface SdkPlayerApi {
  init(config: Record<string, unknown>): Promise<void>;
  play(): void;
  pause(): void;
  seek(positionInSeconds: number): void;
  setVolume(volume: number): void;
  getCurrentPosition(): number;
  settings?: { setVolumeNormalisationEnabled(enabled: boolean): void };
  queueList: { setQueue(playables: unknown[]): void };
  subscribeOnPlayerError(listener: (error: unknown) => void): void;
  subscribeOnCurrentMediaChanged(listener: (media: unknown) => void): void;
}
interface SdkModule {
  DeezerPlayer: new () => SdkPlayerApi;
  DeezerAudioQualities: Record<string, unknown>;
  Playable: { withDefault(id: unknown, ctx: unknown, listen: unknown): unknown };
  PlayableIdentifier: new (type: unknown, id: string) => unknown;
  PlayableType: { TRACK: { name: string } };
  StreamContext: new (id: string, type: string) => unknown;
  ListenType: { MOD: unknown };
}

/** BPM plausible ou null (Deezer renvoie parfois 0). */
export function validBpm(bpm: number | null | undefined): number | null {
  return typeof bpm === "number" && bpm >= 50 && bpm <= 220 ? bpm : null;
}

/** Impulsion 0..1 au tempo : attaque sur chaque temps, décroissance rapide, accent tous les 4 temps. */
export function beatPulse(elapsedS: number, bpm: number): number {
  const beats = Math.max(0, elapsedS) * (bpm / 60);
  const phase = beats % 1;
  const accent = Math.floor(beats) % 4 === 0 ? 1 : 0.7;
  return 0.2 + 0.6 * accent * Math.exp(-phase * 5);
}

let sdkModule: Promise<SdkModule> | null = null;
function loadSdk(): Promise<SdkModule> {
  sdkModule ??= import("@deezer/sdk-player").then((m) => m as unknown as SdkModule);
  return sdkModule;
}

export class SdkPlayer {
  readonly kind = "sdk" as const;
  /** pas d'analyseur : le SDK ne donne pas accès au signal audio */
  readonly analyser: AnalyserNode | null = null;
  ctx: AudioContext | null = null;
  volume = 1;
  muted = false;
  lastError: string | null = null;
  private api: SdkPlayerApi | null = null;
  private sdk: SdkModule | null = null;
  private initializing: Promise<void> | null = null;
  private currentId: number | null = null;
  private fade = 1; // 0..1, fondus de transition
  private duckUntil = 0;
  private mixTimer: ReturnType<typeof setInterval> | null = null;
  private pending: ReturnType<typeof setTimeout>[] = [];
  private startedAt = 0;
  private bpm = 120;

  constructor(private clock: ServerClock) {}

  get ready(): boolean {
    return this.api !== null;
  }

  /** À appeler depuis un geste (autoplay) : charge et initialise le SDK. */
  async unlock(): Promise<void> {
    this.initializing ??= this.init().catch((e: unknown) => {
      this.initializing = null;
      this.lastError = e instanceof Error ? e.message : "playback_failed";
      throw e;
    });
    await this.initializing;
  }

  private async init(): Promise<void> {
    const session = deezerSession();
    if (!session?.authenticated) throw new Error("login_required");
    if (!session.appId) throw new Error("app_id_missing");
    installSdkFetchRelay();
    const perms = await gql<{ permissions?: { access?: { hasLimitedPermissions?: boolean } } }>(
      "query Access { permissions { access { hasLimitedPermissions } } }",
    );
    if (perms.permissions?.access?.hasLimitedPermissions !== false) throw new Error("premium_required");
    const sdk = await loadSdk();
    const api = new sdk.DeezerPlayer();
    api.subscribeOnPlayerError(() => {
      this.lastError = "playback_failed";
    });
    await api.init({
      app: { id: session.appId, name: "Deezy", version: "1.0.0" },
      debug: false,
      userProvider: async () => {
        const data = await gql<{
          me: { user: { id: string } };
          tokens: {
            mediaServiceLicenseToken: unknown;
            liveToken: unknown;
            recToken: unknown;
          };
        }>(
          "query PlayerUser { me { user { id } } tokens { mediaServiceLicenseToken { token expirationDate } liveToken { token expirationDate } recToken { token expirationDate } } }",
        );
        return {
          id: data.me.user.id,
          licenseToken: data.tokens.mediaServiceLicenseToken,
          liveToken: data.tokens.liveToken,
          authToken: data.tokens.recToken,
        };
      },
      getToken: deezerToken,
      trackMediaRequestProvider: async (trackId: string) => {
        const data = await gql<{
          track?: {
            media?: {
              id: string;
              gain?: number;
              version?: string;
              token?: { payload: string; expiresAt: string };
            };
          };
        }>(
          "query TrackMedia($trackId: String!) { track(trackId: $trackId) { media { id gain version token { payload expiresAt } } } }",
          { trackId },
        );
        const media = data.track?.media;
        if (!media?.token?.payload) throw new Error("playback_failed");
        return {
          externalUrl: "",
          gain: media.gain ?? undefined,
          mediaId: media.id,
          mediaVersion: media.version ?? "0",
          trackToken: {
            expirationDateSec: new Date(media.token.expiresAt).getTime(),
            value: media.token.payload,
          },
        };
      },
      adsMediaProvider: {
        fetchAds: async () => {
          throw new Error("playback_failed");
        },
      },
      adsMediaRenderer: {
        playAds: () => {
          api.pause();
          this.lastError = "ads_not_supported";
        },
      },
      defaultAudioQuality: sdk.DeezerAudioQualities.MP3_128,
    });
    api.settings?.setVolumeNormalisationEnabled(true);
    this.sdk = sdk;
    this.api = api;
    this.mixTimer = setInterval(() => this.applyVolume(), MIX_INTERVAL_MS);
    this.applyVolume();
  }

  /** Rien à précharger : le SDK récupère le titre au moment du changement de file. */
  preload(_id: number, _url: string): Promise<null> {
    return Promise.resolve(null);
  }

  /** Transition à l'heure serveur : fondu sortant, nouveau titre, fondu entrant. */
  async schedule(cue: Cue): Promise<void> {
    if (!this.api || !this.sdk) return;
    if (cue.track.id === this.currentId) return;
    const fadeMs = Math.max(300, cue.fadeMs);
    const half = fadeMs / 2;
    const delay = Math.max(0, cue.startAtServerTs - this.clock.now());
    const hadTrack = this.currentId !== null;
    this.clearPending();
    // fondu sortant : il finit pile à l'heure du cue
    if (hadTrack) this.rampFade(0, Math.min(half, delay || half), Math.max(0, delay - half));
    this.pending.push(
      setTimeout(() => {
        this.switchTo(cue);
        this.fade = 0;
        this.rampFade(1, half, 0);
      }, delay),
    );
  }

  private switchTo(cue: Cue): void {
    const api = this.api;
    const sdk = this.sdk;
    if (!api || !sdk) return;
    const id = String(cue.track.id);
    try {
      api.queueList.setQueue([
        sdk.Playable.withDefault(
          new sdk.PlayableIdentifier(sdk.PlayableType.TRACK, id),
          new sdk.StreamContext(id, sdk.PlayableType.TRACK.name),
          sdk.ListenType.MOD,
        ),
      ]);
      api.play();
      this.currentId = cue.track.id;
      this.startedAt = this.clock.now();
      this.lastError = null;
      this.bpm = validBpm(cue.track.bpm) ?? 120;
      void this.fetchOfficialBpm(cue.track.id);
    } catch {
      this.lastError = "playback_failed";
    }
  }

  private rampFade(target: number, durationMs: number, afterMs: number): void {
    this.pending.push(
      setTimeout(() => {
        const from = this.fade;
        const t0 = performance.now();
        const step = () => {
          const k = durationMs <= 0 ? 1 : Math.min(1, (performance.now() - t0) / durationMs);
          this.fade = from + (target - from) * k;
          if (k < 1) this.pending.push(setTimeout(step, MIX_INTERVAL_MS));
        };
        step();
      }, afterMs),
    );
  }

  private clearPending(): void {
    for (const t of this.pending) clearTimeout(t);
    this.pending = [];
  }

  private applyVolume(): void {
    if (!this.api) return;
    const ducked = performance.now() < this.duckUntil ? DUCK_GAIN : 1;
    const v = this.muted ? 0 : this.volume * this.fade * ducked;
    try {
      this.api.setVolume(Math.max(0, Math.min(1, v)));
    } catch {
      /* lecteur pas encore prêt */
    }
  }

  stopAll(): void {
    this.clearPending();
    try {
      this.api?.pause();
    } catch {
      /* rien */
    }
    this.currentId = null;
  }

  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
  }

  setMuted(m: boolean): void {
    this.muted = m;
  }

  /** Ducking : -12 dB pendant que le DJ parle (volume du lecteur, pas de gain WebAudio). */
  duckFor(ms: number): void {
    this.duckUntil = Math.max(this.duckUntil, performance.now() + ms);
  }

  unduck(): void {
    this.duckUntil = 0;
  }

  /** BPM officiel Deezer du titre (GraphQL `track.bpm`), plus fiable que l'estimation sur l'extrait. */
  private async fetchOfficialBpm(trackId: number): Promise<void> {
    try {
      const data = await gql<{ track?: { bpm?: number | null } }>(
        "query TrackBpm($trackId: String!) { track(trackId: $trackId) { bpm } }",
        { trackId: String(trackId) },
      );
      const bpm = validBpm(data.track?.bpm);
      if (bpm && this.currentId === trackId) this.bpm = bpm;
    } catch {
      /* on garde le BPM du catalogue */
    }
  }

  /** BPM utilisé pour les lumières (exposé pour les tests). */
  get tempo(): number {
    return this.bpm;
  }

  /**
   * Pas de signal audio avec le SDK : les lumières pulsent au tempo du titre (impulsion sur
   * chaque temps, plus forte sur le premier temps de la mesure).
   */
  level(): number {
    if (this.currentId === null) return 0;
    return beatPulse((this.clock.now() - this.startedAt) / 1000, this.bpm);
  }

  positionOf(id: number): number | null {
    if (id !== this.currentId || !this.api) return null;
    try {
      return this.api.getCurrentPosition();
    } catch {
      return null;
    }
  }

  /** La vitesse ne peut pas changer pour la musique : pas de correction de dérive. */
  correctDrift(id: number, expectedPosS: number): number {
    const pos = this.positionOf(id);
    return pos == null ? 0 : pos - expectedPosS;
  }

  dispose(): void {
    this.stopAll();
    if (this.mixTimer) clearInterval(this.mixTimer);
    this.mixTimer = null;
  }
}
