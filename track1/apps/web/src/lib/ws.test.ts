import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PROTOCOL_VERSION } from "@/protocol/messages";
import { DeezyConnection } from "./ws";

class FakeSocket {
  static CONNECTING = 0;
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = FakeSocket.CONNECTING;
  sent: { type: string; data: Record<string, unknown> }[] = [];
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;

  constructor(public url: string) {
    FakeSocket.all.push(this);
  }
  send(text: string): void {
    this.sent.push(JSON.parse(text) as { type: string; data: Record<string, unknown> });
  }
  open(): void {
    this.readyState = FakeSocket.OPEN;
    this.onopen?.();
  }
  close(): void {
    this.readyState = 3;
    this.onclose?.();
  }
  receive(type: string, data: unknown): void {
    this.onmessage?.({ data: JSON.stringify({ v: PROTOCOL_VERSION, type, ts: 1, data }) });
  }
}

const listeners = { addEventListener: () => {}, removeEventListener: () => {} };

describe("DeezyConnection : reconnexion", () => {
  beforeEach(() => {
    FakeSocket.all = [];
    vi.useFakeTimers();
    vi.stubGlobal("WebSocket", FakeSocket);
    vi.stubGlobal("document", { visibilityState: "visible", ...listeners });
    vi.stubGlobal("window", {
      location: { protocol: "https:", port: "", host: "deezy.test", hostname: "deezy.test" },
      ...listeners,
    });
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("reprend le même invité après une coupure (téléphone verrouillé, Wi-Fi perdu)", () => {
    const conn = new DeezyConnection({ code: "ABCD", role: "guest", guestId: null });
    conn.connect();
    const first = FakeSocket.all[0]!;
    first.open();
    expect(first.url).not.toContain("guestId");
    first.receive("hello.ack", { clientId: "c1", role: "guest", guestId: "g123", serverTs: 1 });

    first.close();
    vi.advanceTimersByTime(1000);

    const second = FakeSocket.all[1]!;
    expect(second.url).toContain("guestId=g123");
    second.open();
    expect(second.sent.find((m) => m.type === "hello")?.data.guestId).toBe("g123");
    conn.close();
  });
});
