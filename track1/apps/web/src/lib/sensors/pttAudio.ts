"use client";

/**
 * Capture micro pour le bouton « parler au DJ » (appui maintenu).
 * Convertit l'audio du téléphone en PCM 16 bits LE mono 24 kHz (base64)
 * compatible avec le contrat WebSocket voice.audio -> Gradium ASR.
 */

export const PTT_SAMPLE_RATE = 24_000;
const CHUNK_SAMPLES = 4800; // 200 ms à 24 kHz

export function pttAudioSupported(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof navigator !== "undefined" &&
    !!navigator.mediaDevices?.getUserMedia &&
    (typeof AudioContext !== "undefined" ||
      typeof (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext !==
        "undefined")
  );
}

/** Rééchantillonnage linéaire simple vers 24 kHz (mono Float32). */
export function resampleTo24k(input: Float32Array, fromRate: number): Float32Array {
  if (fromRate === PTT_SAMPLE_RATE || input.length === 0) return input;
  const ratio = fromRate / PTT_SAMPLE_RATE;
  const outLen = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLen);
  for (let i = 0; i < outLen; i++) {
    const pos = i * ratio;
    const i0 = Math.floor(pos);
    const i1 = Math.min(i0 + 1, input.length - 1);
    const frac = pos - i0;
    out[i] = (input[i0] ?? 0) * (1 - frac) + (input[i1] ?? 0) * frac;
  }
  return out;
}

/** Encode des échantillons Float32 [-1, 1] en PCM 16 bits LE base64. */
export function float32ToPcm16Base64(samples: Float32Array): string {
  const bytes = new Uint8Array(samples.length * 2);
  const view = new DataView(bytes.buffer);
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i] ?? 0));
    view.setInt16(i * 2, s < 0 ? Math.round(s * 0x8000) : Math.round(s * 0x7fff), true);
  }
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x4000) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 0x4000));
  }
  return btoa(bin);
}

export interface PttRecorderHandle {
  utterance: string;
  stop: () => void;
}

export interface PttRecorderOptions {
  onChunk: (pcmBase64: string, seq: number, final: boolean) => void;
  onLevel?: (rms: number) => void;
  onError?: (reason: string) => void;
}

export async function startPttAudio(opts: PttRecorderOptions): Promise<PttRecorderHandle | null> {
  if (!pttAudioSupported()) {
    opts.onError?.("unsupported");
    return null;
  }
  const utterance =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 16)
      : "ptt-" + Date.now().toString(36);

  // Créé avant tout « await » : sur Safari iOS, l'AudioContext doit naître dans le geste
  // de l'utilisateur (l'appui sur le bouton), sinon il reste suspendu et ne capte rien.
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const ctx = new Ctx();
  void ctx.resume().catch(() => {});

  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
  } catch {
    void ctx.close().catch(() => {});
    opts.onError?.("denied");
    return null;
  }

  if (ctx.state === "suspended") {
    try {
      await ctx.resume();
    } catch {
      // ignoré
    }
  }

  const source = ctx.createMediaStreamSource(stream);
  const processor = ctx.createScriptProcessor(4096, 1, 1);
  const silent = ctx.createGain();
  silent.gain.value = 0;

  let seq = 0;
  let stopped = false;
  const pending: number[] = [];

  const flush = (forceAll: boolean) => {
    while (pending.length >= CHUNK_SAMPLES || (forceAll && pending.length > 0)) {
      const take = forceAll ? pending.length : CHUNK_SAMPLES;
      const slice = new Float32Array(pending.splice(0, take));
      opts.onChunk(float32ToPcm16Base64(slice), seq++, false);
    }
  };

  processor.onaudioprocess = (ev) => {
    if (stopped) return;
    const ch = ev.inputBuffer.getChannelData(0);
    if (opts.onLevel) {
      let sum = 0;
      for (let i = 0; i < ch.length; i++) sum += (ch[i] ?? 0) ** 2;
      opts.onLevel(Math.sqrt(sum / Math.max(1, ch.length)));
    }
    const resampled = resampleTo24k(ch, ctx.sampleRate);
    for (let i = 0; i < resampled.length; i++) {
      pending.push(resampled[i] ?? 0);
    }
    flush(false);
  };

  source.connect(processor);
  processor.connect(silent);
  silent.connect(ctx.destination);

  const stop = () => {
    if (stopped) return;
    stopped = true;
    flush(true);
    opts.onChunk("", seq++, true);
    try {
      processor.disconnect();
      source.disconnect();
      silent.disconnect();
    } catch {
      // déjà déconnecté
    }
    stream.getTracks().forEach((t) => t.stop());
    void ctx.close().catch(() => {});
  };

  return { utterance, stop };
}
