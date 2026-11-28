"use client";

import { create } from "zustand";
import { MotionSampler, motionSupported, requestMotionPermission } from "@/lib/sensors/motion";
import { BleHeartRate, SimHeartRate, bluetoothAvailable, isIOS } from "@/lib/sensors/hr";
import type { DeezyConnection } from "@/lib/ws";

export type HrMode = "off" | "ble" | "sim";

interface SensorsState {
  motion: "off" | "on" | "denied" | "unsupported" | "silent";
  hr: HrMode;
  hrDevice: string | null;
  hrError: string | null;
  bpm: number | null;
  energy: number;
  bleAvailable: boolean;
  ios: boolean;
}

export const useSensors = create<SensorsState>(() => ({
  motion: "off",
  hr: "off",
  hrDevice: null,
  hrError: null,
  bpm: null,
  energy: 0,
  bleAvailable: false,
  ios: false,
}));

/** Contrôleur unique des capteurs du téléphone (survit aux changements d'écran). */
class GuestSensors {
  private conn: DeezyConnection | null = null;
  private motion: MotionSampler | null = null;
  private ble: BleHeartRate | null = null;
  private sim: SimHeartRate | null = null;
  private energyTimer: ReturnType<typeof setInterval> | null = null;

  bind(conn: DeezyConnection | null): void {
    this.conn = conn;
    useSensors.setState({ bleAvailable: bluetoothAvailable() && !isIOS(), ios: isIOS() });
  }

  private report(): void {
    const s = useSensors.getState();
    this.conn?.send("sensor.status", {
      sensors: {
        motion: s.motion === "on",
        hr: s.hr !== "off",
        mic: false,
        motionSource: s.motion === "on" ? "device" : "none",
        hrSource: s.hr === "off" ? "none" : s.hr,
      },
    });
  }

  /** À appeler depuis un geste (obligatoire sur iOS). */
  async enableMotion(): Promise<void> {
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

  async connectBle(): Promise<void> {
    this.stopHr();
    useSensors.setState({ hrError: null });
    const ble = new BleHeartRate(
      (r) => {
        useSensors.setState({ bpm: r.bpm });
        this.conn?.send("sensor.hr", {
          ts: this.conn.clock.now(),
          bpm: r.bpm,
          rr: r.rr,
          source: "ble",
        });
      },
      () => {
        useSensors.setState({ hr: "off", hrDevice: null, hrError: "Capteur déconnecté" });
        this.report();
      },
    );
    try {
      const name = await ble.connect();
      this.ble = ble;
      useSensors.setState({ hr: "ble", hrDevice: name });
    } catch (e) {
      const msg =
        e instanceof Error && e.name === "NotFoundError"
          ? "Aucun capteur choisi"
          : "Connexion impossible";
      useSensors.setState({ hr: "off", hrError: msg });
    }
    this.report();
  }

  startSimHr(): void {
    this.stopHr();
    this.sim = new SimHeartRate(
      (r) => {
        useSensors.setState({ bpm: r.bpm });
        this.conn?.send("sensor.hr", {
          ts: this.conn.clock.now(),
          bpm: r.bpm,
          rr: r.rr,
          source: "sim",
        });
      },
      () => useSensors.getState().energy,
    );
    this.sim.start();
    useSensors.setState({ hr: "sim", hrDevice: null, hrError: null });
    this.report();
  }

  stopHr(): void {
    this.ble?.disconnect();
    this.sim?.stop();
    this.ble = null;
    this.sim = null;
    useSensors.setState({ hr: "off", bpm: null, hrDevice: null });
    this.report();
  }
}

export const guestSensors = new GuestSensors();
