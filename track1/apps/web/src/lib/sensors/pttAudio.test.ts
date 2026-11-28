import { describe, expect, it } from "vitest";
import { float32ToPcm16Base64, PTT_SAMPLE_RATE, resampleTo24k } from "./pttAudio";

describe("pttAudio", () => {
  it("rééchantillonne 48 kHz vers 24 kHz en divisant par deux", () => {
    const input = new Float32Array(960);
    for (let i = 0; i < input.length; i++) input[i] = Math.sin(i / 10);
    const out = resampleTo24k(input, 48_000);
    expect(out.length).toBe(480);
    expect(PTT_SAMPLE_RATE).toBe(24_000);
  });

  it("encode en PCM 16 bits LE base64 de taille attendue", () => {
    const samples = new Float32Array([0, 0.5, -0.5, 1, -1]);
    const b64 = float32ToPcm16Base64(samples);
    const raw = atob(b64);
    expect(raw.length).toBe(samples.length * 2);
  });
});
