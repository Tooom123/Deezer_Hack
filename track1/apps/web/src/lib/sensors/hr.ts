"use client";

/**
 * Pouls : Web Bluetooth, service standard Heart Rate 0x180D, caractéristique 0x2A37.
 * Disponible sur Chrome Android et desktop, pas sur iOS Safari.
 */

export interface HrReading {
  bpm: number;
  /** intervalles RR en millisecondes */
  rr: number[];
  contact: boolean | null;
}

/**
 * Décode une mesure Heart Rate (GATT 0x2A37).
 * Octet de drapeaux : bit0 = format (0 : uint8, 1 : uint16), bits1-2 = contact capteur,
 * bit3 = énergie dépensée présente (uint16), bit4 = intervalles RR présents (uint16, 1/1024 s).
 */
export function parseHeartRate(view: DataView): HrReading {
  const flags = view.getUint8(0);
  const is16 = (flags & 0x01) !== 0;
  const contactSupported = (flags & 0x04) !== 0;
  const contact = contactSupported ? (flags & 0x02) !== 0 : null;
  const hasEnergy = (flags & 0x08) !== 0;
  const hasRr = (flags & 0x10) !== 0;
  let offset = 1;
  const bpm = is16 ? view.getUint16(offset, true) : view.getUint8(offset);
  offset += is16 ? 2 : 1;
  if (hasEnergy) offset += 2;
  const rr: number[] = [];
  if (hasRr) {
    while (offset + 1 < view.byteLength) {
      rr.push((view.getUint16(offset, true) / 1024) * 1000);
      offset += 2;
    }
  }
  return { bpm, rr, contact };
}

export function bluetoothAvailable(): boolean {
  return typeof navigator !== "undefined" && "bluetooth" in navigator;
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return (
    /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)
  );
}

interface BtCharacteristic extends EventTarget {
  value?: DataView;
  startNotifications(): Promise<BtCharacteristic>;
  stopNotifications(): Promise<BtCharacteristic>;
}
interface BtDevice extends EventTarget {
  name?: string;
  gatt?: { connect(): Promise<BtServer>; connected: boolean; disconnect(): void };
}
interface BtServer {
  getPrimaryService(
    s: string | number,
  ): Promise<{ getCharacteristic(c: string | number): Promise<BtCharacteristic> }>;
}
interface BtNavigator {
  bluetooth: { requestDevice(o: unknown): Promise<BtDevice> };
}

/** Ceinture cardio (niveau A) ou montre qui diffuse son pouls (niveau B). */
export class BleHeartRate {
  device: BtDevice | null = null;
  private ch: BtCharacteristic | null = null;
  private handler = (e: Event) => {
    const v = (e.target as BtCharacteristic).value;
    if (v) this.onReading(parseHeartRate(v));
  };

  constructor(
    private onReading: (r: HrReading) => void,
    private onDisconnect: () => void,
  ) {}

  /** Doit être appelée depuis un geste de l'utilisateur. */
  async connect(): Promise<string> {
    const nav = navigator as unknown as BtNavigator;
    this.device = await nav.bluetooth.requestDevice({ filters: [{ services: ["heart_rate"] }] });
    this.device.addEventListener("gattserverdisconnected", () => this.onDisconnect());
    const server = await this.device.gatt!.connect();
    const service = await server.getPrimaryService("heart_rate");
    this.ch = await service.getCharacteristic("heart_rate_measurement");
    this.ch.addEventListener("characteristicvaluechanged", this.handler);
    await this.ch.startNotifications();
    return this.device.name ?? "Capteur cardio";
  }

  disconnect(): void {
    this.ch?.removeEventListener("characteristicvaluechanged", this.handler);
    this.ch?.stopNotifications().catch(() => {});
    if (this.device?.gatt?.connected) this.device.gatt.disconnect();
  }
}

/** Simulateur de pouls (repli iOS, ou pas de capteur) : 1 mesure/s, qui suit l'énergie. */
export class SimHeartRate {
  private timer: ReturnType<typeof setInterval> | null = null;
  private bpm = 72 + Math.random() * 10;
  constructor(
    private onReading: (r: HrReading) => void,
    private energy: () => number,
  ) {}
  start(): void {
    this.timer = setInterval(() => {
      const target = 70 + 65 * this.energy();
      this.bpm += (target - this.bpm) * 0.08 + (Math.random() - 0.5) * 1.6;
      const bpm = Math.round(this.bpm);
      this.onReading({ bpm, rr: [60000 / bpm], contact: true });
    }, 1000);
  }
  stop(): void {
    if (this.timer) clearInterval(this.timer);
  }
}
