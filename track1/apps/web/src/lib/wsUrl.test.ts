import { afterEach, describe, expect, it, vi } from "vitest";
import { wsUrl } from "./ws";

const at = (url: string) => {
  const u = new URL(url);
  vi.stubGlobal("window", {
    location: { protocol: u.protocol, port: u.port, host: u.host, hostname: u.hostname },
  });
};

describe("wsUrl", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("dev sur :3000 → API directe sur :8000", () => {
    at("http://192.168.1.20:3000/stage/1016");
    expect(wsUrl("1016", "stage")).toBe("ws://192.168.1.20:8000/ws/1016?role=stage");
  });

  it("sur la machine derrière un proxy qui ne relaie pas /ws (aperçu) → :8000", () => {
    at("http://127.0.0.1:53063/app/party/1016");
    expect(wsUrl("1016", "console")).toBe("ws://127.0.0.1:8000/ws/1016?role=console");
  });

  it("tunnel HTTPS → même origine, en wss", () => {
    at("https://x.trycloudflare.com/join/1016");
    expect(wsUrl("1016", "guest")).toBe("wss://x.trycloudflare.com/ws/1016?role=guest");
  });
});
