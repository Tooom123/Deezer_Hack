"use client";

import { create } from "zustand";
import { MotionSampler, motionSupported, requestMotionPermission } from "@/lib/sensors/motion";
import type { DeezyConnection } from "@/lib/ws";

export type WakeLockStatus = "off" | "on" | "unsupported";

interface SensorsState {
  motion: "off" | "on" | "denied" | "unsupported" | "silent";
  wakeLock: WakeLockStatus;
  energy: number;
}

export const useSensors = create<SensorsState>(() => ({
  motion: "off",
  wakeLock: "off",
  energy: 0,
}));



/** Contrôleur unique des capteurs du téléphone (survit aux changements d'écran). */
class GuestSensors {
  private conn: DeezyConnection | null = null;
  private motion: MotionSampler | null = null;
  private energyTimer: ReturnType<typeof setInterval> | null = null;
  private wakeSentinel: WakeLockSentinel | null = null;
  private wantWakeLock = false;
  private visibilityBound = false;

  bind(conn: DeezyConnection | null): void {
    this.conn = conn;
    if (typeof document !== "undefined" && !this.visibilityBound) {
      this.visibilityBound = true;
      document.addEventListener("visibilitychange", () => {
        if (document.visibilityState === "visible" && this.wantWakeLock) {
          void this.acquireWakeLock();
        }
      });
    }
  }

  private report(): void {
    const s = useSensors.getState();
    this.conn?.send("sensor.status", {
      sensors: {
        motion: s.motion === "on",
        hr: false,
        mic: false,
        motionSource: s.motion === "on" ? "device" : "none",
        hrSource: "none",
      },
    });
  }

  /** Empêche le téléphone de se verrouiller tant que la soirée tourne (Safari 16.4+, Chrome). */
  async enableWakeLock(): Promise<void> {
    this.wantWakeLock = true;
    await this.acquireWakeLock();
  }

  private async acquireWakeLock(): Promise<void> {
    if (typeof navigator === "undefined") return;
    const wl = navigator.wakeLock;
    if (!wl || typeof wl.request !== "function") {
      useSensors.setState({ wakeLock: "unsupported" });
      return;
    }
    if (this.wakeSentinel && !this.wakeSentinel.released) {
      useSensors.setState({ wakeLock: "on" });
      return;
    }
    try {
      const sentinel = await wl.request("screen");
      this.wakeSentinel = sentinel;
      useSensors.setState({ wakeLock: "on" });
      sentinel.addEventListener?.("release", () => {
        if (this.wakeSentinel === sentinel) {
          this.wakeSentinel = null;
          useSensors.setState({ wakeLock: "off" });
        }
      });
    } catch {
      useSensors.setState({ wakeLock: "off" });
    }
  }

  releaseWakeLock(): void {
    this.wantWakeLock = false;
    const s = this.wakeSentinel;
    this.wakeSentinel = null;
    if (s && !s.released) {
      void s.release().catch(() => {});
    }
    useSensors.setState({ wakeLock: "off" });
  }

  /** À appeler depuis un geste (obligatoire sur iOS). */
  async enableMotion(): Promise<void> {
    void this.enableWakeLock();
    if (!motionSupported()) {
      useSensors.setState({ motion: "unsupported" });
      return;
    }
    const perm = await requestMotionPermission();
    if (perm !== "granted") {
      useSensors.setState({ motion: perm === "unsupported" ? "unsupported" : "denied" });
      return;
    }
    this.motion?.stop();
    this.motion = new MotionSampler(
      () => this.conn?.clock.now() ?? Date.now(),
      (samples, gravity) => this.conn?.send("sensor.motion", { hz: 20, gravity, samples }),
    );
    this.motion.start();
    useSensors.setState({ motion: "on" });
    if (this.energyTimer) clearInterval(this.energyTimer);
    this.energyTimer = setInterval(() => {
      if (!this.motion) return;
      useSensors.setState({ energy: this.motion.energy });
      // ordinateur sans accéléromètre : l'événement n'arrive jamais
      if (this.motion.receivedEvents === 0 && useSensors.getState().motion === "on") {
        useSensors.setState({ motion: "silent" });
      }
    }, 1500);
    this.report();
  }

  disableMotion(): void {
    this.motion?.stop();
    this.motion = null;
    useSensors.setState({ motion: "off", energy: 0 });
    this.report();
  }
}

export const guestSensors = new GuestSensors();
