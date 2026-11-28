import { describe, expect, it } from "vitest";
import { parseHeartRate } from "./hr";

const view = (bytes: number[]) => new DataView(new Uint8Array(bytes).buffer);

describe("parseHeartRate (GATT 0x2A37)", () => {
  it("lit un bpm uint8 sans RR", () => {
    expect(parseHeartRate(view([0x00, 72]))).toEqual({ bpm: 72, rr: [], contact: null });
  });
  it("lit un bpm uint16", () => {
    expect(parseHeartRate(view([0x01, 0x2c, 0x01])).bpm).toBe(300);
  });
  it("lit les intervalles RR en 1/1024 s et saute l'énergie dépensée", () => {
    // flags : uint8, contact supporté + détecté, énergie présente, RR présents
    const r = parseHeartRate(view([0x1e, 80, 0x10, 0x00, 0x00, 0x04, 0x00, 0x02]));
    expect(r.bpm).toBe(80);
    expect(r.contact).toBe(true);
    expect(r.rr).toHaveLength(2);
    expect(r.rr[0]).toBeCloseTo(1000, 3); // 1024/1024 s
    expect(r.rr[1]).toBeCloseTo(500, 3); // 512/1024 s
  });
});
