"use client";

/**
 * Accéléromètre du téléphone (DeviceMotionEvent), échantillonné à 20 Hz, envoyé par lots à 5 Hz.
 * Sur iOS, `DeviceMotionEvent.requestPermission()` doit être appelée après un geste de l'utilisateur.
 */

type Sample = [number, number, number, number];

export type MotionPermission = "granted" | "denied" | "unsupported";

interface IOSMotion {
  requestPermission?: () => Promise<"granted" | "denied">;
}

export function motionSupported(): boolean {
  return typeof window !== "undefined" && "DeviceMotionEvent" in window;
}

export async function requestMotionPermission(): Promise<MotionPermission> {
  if (!motionSupported()) return "unsupported";
  const DM = window.DeviceMotionEvent as unknown as IOSMotion;
  if (typeof DM.requestPermission === "function") {
    try {
      return (await DM.requestPermission()) === "granted" ? "granted" : "denied";
    } catch {
      return "denied";
    }
  }
  return "granted";
}

export class MotionSampler {
  private latest: { x: number; y: number; z: number; gravity: boolean } | null = null;
  private buf: Sample[] = [];
  private sampleTimer: ReturnType<typeof setInterval> | null = null;
  private flushTimer: ReturnType<typeof setInterval> | null = null;
  private gravityEst = { x: 0, y: 0, z: 0 };
  private envelope = 0;
  /** énergie locale lissée 0..1, pour animer son propre Deezy sans attendre le serveur */
  energy = 0;
  receivedEvents = 0;

  constructor(
    private now: () => number,
    private send: (samples: Sample[], gravity: boolean) => void,
  ) {}

  private onMotion = (e: DeviceMotionEvent) => {
    this.receivedEvents++;
    const a = e.acceleration;
    if (a && a.x != null && a.y != null && a.z != null) {
      this.latest = { x: a.x, y: a.y, z: a.z, gravity: false };
      return;
    }
    const g = e.accelerationIncludingGravity;
    if (g && g.x != null && g.y != null && g.z != null) {
      this.latest = { x: g.x, y: g.y, z: g.z, gravity: true };
    }
  };

  start(): void {
    window.addEventListener("devicemotion", this.onMotion);
    this.sampleTimer = setInterval(() => this.sample(), 50); // 20 Hz
    this.flushTimer = setInterval(() => this.flush(), 200); // 5 Hz
  }

  stop(): void {
    window.removeEventListener("devicemotion", this.onMotion);
    if (this.sampleTimer) clearInterval(this.sampleTimer);
    if (this.flushTimer) clearInterval(this.flushTimer);
    this.flush();
  }

  private sample(): void {
    const l = this.latest;
    if (!l) return;
    this.buf.push([Math.round(this.now()), +l.x.toFixed(3), +l.y.toFixed(3), +l.z.toFixed(3)]);
    // énergie locale : on retire une gravité estimée (passe-bas) puis on lisse la norme
    let { x, y, z } = l;
    if (l.gravity) {
      const k = 0.08;
      this.gravityEst.x += (x - this.gravityEst.x) * k;
      this.gravityEst.y += (y - this.gravityEst.y) * k;
      this.gravityEst.z += (z - this.gravityEst.z) * k;
      x -= this.gravityEst.x;
      y -= this.gravityEst.y;
      z -= this.gravityEst.z;
    }
    const mag = Math.sqrt(x * x + y * y + z * z);
    this.envelope += (mag - this.envelope) * 0.15;
    this.energy = Math.max(0, Math.min(1, 1 - Math.exp(-this.envelope / 3.5)));
  }

  private flush(): void {
    if (this.buf.length === 0) return;
    const gravity = this.latest?.gravity ?? false;
    this.send(this.buf.splice(0), gravity);
  }
}
