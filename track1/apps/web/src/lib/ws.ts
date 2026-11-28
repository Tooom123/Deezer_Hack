"use client";

import {
  CLIENT_TYPES,
  PROTOCOL_VERSION,
  REQUIRED_KEYS,
  SERVER_TYPES,
  type ClientMessages,
  type ClientType,
  type ServerEnvelope,
  type ServerMessages,
  type ServerType,
} from "@/protocol/messages";
import { ServerClock } from "./clock";

export type Role = "stage" | "guest" | "console" | "radio";
export type ConnStatus = "connecting" | "open" | "reconnecting" | "closed" | "no_party";

type Listener<K extends ServerType> = (data: ServerMessages[K], ts: number) => void;

const serverTypes = new Set<string>(SERVER_TYPES);
const clientTypes = new Set<string>(CLIENT_TYPES);

/** Validation structurelle d'une enveloppe serveur (types générés depuis Pydantic). */
export function isServerEnvelope(x: unknown): x is ServerEnvelope {
  if (!x || typeof x !== "object") return false;
  const e = x as { v?: unknown; type?: unknown; ts?: unknown; data?: unknown };
  if (e.v !== PROTOCOL_VERSION || typeof e.type !== "string" || typeof e.ts !== "number")
    return false;
  if (!serverTypes.has(e.type) || !e.data || typeof e.data !== "object") return false;
  const req = REQUIRED_KEYS[e.type] ?? [];
  return req.every((k) => k in (e.data as Record<string, unknown>));
}

export function wsUrl(code: string, role: Role, guestId?: string | null): string {
  const loc = window.location;
  const proto = loc.protocol === "https:" ? "wss:" : "ws:";
  // En dev sur :3000, ou sur la machine elle-même derrière un proxy qui ne relaie pas /ws
  // (aperçu du navigateur, proxy local), on vise directement l'API sur :8000.
  const onMachine = loc.protocol === "http:" && /^(localhost|127\.0\.0\.1)$/.test(loc.hostname);
  const host = loc.port === "3000" || onMachine ? `${loc.hostname}:8000` : loc.host;
  const q = new URLSearchParams({ role });
  if (guestId) q.set("guestId", guestId);
  return `${proto}//${host}/ws/${encodeURIComponent(code)}?${q.toString()}`;
}

export interface ConnectionOptions {
  code: string;
  role: Role;
  guestId?: string | null;
  hello?: Partial<ClientMessages["hello"]>;
  onStatus?: (s: ConnStatus) => void;
}

/** Une connexion WebSocket Deezy : reconnexion, synchro d'horloge, messages typés. */
export class DeezyConnection {
  readonly clock = new ServerClock();
  status: ConnStatus = "connecting";
  rttMs = 0;
  private ws: WebSocket | null = null;
  private listeners = new Map<string, Set<Listener<ServerType>>>();
  private retry = 0;
  private closedByUser = false;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private outbox: string[] = [];
  private wakeBound = false;

  constructor(private opts: ConnectionOptions) {}

  /**
   * Retour au premier plan ou réseau retrouvé (téléphone déverrouillé, passage Wi-Fi → 4G) :
   * on reconnecte tout de suite au lieu d'attendre le délai, et on sonde la socket, car
   * Safari iOS peut la laisser « ouverte » alors qu'elle est morte.
   */
  private onWake = (): void => {
    if (this.closedByUser) return;
    if (typeof document !== "undefined" && document.visibilityState !== "visible") return;
    const state = this.ws?.readyState;
    if (state === WebSocket.OPEN) {
      void this.syncClock(2);
    } else if (state !== WebSocket.CONNECTING) {
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.connect();
    }
  };

  connect(): void {
    this.closedByUser = false;
    if (!this.wakeBound && typeof window !== "undefined") {
      this.wakeBound = true;
      document.addEventListener("visibilitychange", this.onWake);
      window.addEventListener("online", this.onWake);
      window.addEventListener("pageshow", this.onWake);
    }
    this.setStatus(this.retry === 0 ? "connecting" : "reconnecting");
    const ws = new WebSocket(wsUrl(this.opts.code, this.opts.role, this.opts.guestId));
    this.ws = ws;
    ws.onopen = () => {
      this.retry = 0;
      this.setStatus("open");
      this.send("hello", {
        role: this.opts.role,
        clientVersion: "1",
        ...this.opts.hello,
        ...(this.opts.guestId ? { guestId: this.opts.guestId } : {}),
      });
      for (const m of this.outbox.splice(0)) ws.send(m);
      void this.syncClock(8);
      if (this.pingTimer) clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => void this.syncClock(8), 30_000);
    };
    ws.onmessage = (ev) => {
      let env: unknown;
      try {
        env = JSON.parse(String(ev.data));
      } catch {
        return;
      }
      if (!isServerEnvelope(env)) return;
      if (env.type === "hello.ack" && env.data.guestId) this.opts.guestId = env.data.guestId;
      if (env.type === "error" && env.data.code === "no_party") {
        this.closedByUser = true;
        this.setStatus("no_party");
      }
      this.emit(env.type, env.data, env.ts);
    };
    ws.onclose = () => {
      if (this.pingTimer) clearInterval(this.pingTimer);
      if (this.closedByUser) {
        if (this.status !== "no_party") this.setStatus("closed");
        return;
      }
      this.retry += 1;
      this.setStatus("reconnecting");
      const delay = Math.min(8000, 400 * 2 ** Math.min(this.retry, 5));
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    };
    ws.onerror = () => ws.close();
  }

  close(): void {
    this.closedByUser = true;
    if (this.wakeBound && typeof window !== "undefined") {
      this.wakeBound = false;
      document.removeEventListener("visibilitychange", this.onWake);
      window.removeEventListener("online", this.onWake);
      window.removeEventListener("pageshow", this.onWake);
    }
    if (this.pingTimer) clearInterval(this.pingTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.ws?.close();
  }

  setGuestId(id: string): void {
    this.opts.guestId = id;
  }

  send<K extends ClientType>(type: K, data: ClientMessages[K]): void {
    if (!clientTypes.has(type)) return;
    const text = JSON.stringify({
      v: PROTOCOL_VERSION,
      type,
      ts: Math.round(this.clock.now()),
      data,
    });
    if (this.ws?.readyState === WebSocket.OPEN) this.ws.send(text);
    else if (type !== "sensor.motion" && type !== "clock.ping") this.outbox.push(text);
  }

  on<K extends ServerType>(type: K, fn: Listener<K>): () => void {
    let set = this.listeners.get(type);
    if (!set) {
      set = new Set();
      this.listeners.set(type, set);
    }
    set.add(fn as Listener<ServerType>);
    return () => set.delete(fn as Listener<ServerType>);
  }

  private emit(type: string, data: unknown, ts: number): void {
    for (const fn of this.listeners.get(type) ?? [])
      (fn as (d: unknown, t: number) => void)(data, ts);
    for (const fn of this.listeners.get("*") ?? [])
      (fn as (d: unknown, t: number) => void)({ type, data }, ts);
  }

  private setStatus(s: ConnStatus): void {
    this.status = s;
    this.opts.onStatus?.(s);
  }

  /** 8 pings espacés ; on garde la médiane des 4 meilleurs aller-retours. */
  async syncClock(n: number): Promise<void> {
    const ws = this.ws;
    if (!ws) return;
    let answered = 0;
    for (let i = 0; i < n; i++) {
      if (ws.readyState !== WebSocket.OPEN) return;
      const sample = await new Promise<{ t0: number; t1: number; t2: number; t3: number } | null>(
        (resolve) => {
          const t0 = Date.now();
          const off = this.on("clock.pong", (d) => {
            if (d.t0 !== t0) return;
            off();
            resolve({ t0, t1: d.t1, t2: d.t2, t3: Date.now() });
          });
          this.send("clock.ping", { t0 });
          setTimeout(() => {
            off();
            resolve(null);
          }, 1500);
        },
      );
      if (sample) {
        answered++;
        this.clock.addSample(sample);
      }
      await new Promise((r) => setTimeout(r, 60));
    }
    // Aucune réponse alors que la socket se dit ouverte : elle est morte, on force la reconnexion.
    if (answered === 0 && ws === this.ws && ws.readyState === WebSocket.OPEN) {
      ws.close();
      return;
    }
    const est = this.clock.commit();
    if (est) this.rttMs = est.rttMs;
  }
}
