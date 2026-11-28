"use client";

/**
 * Détection d'activité vocale (VAD) côté téléphone pour le Mode Blindé.
 * Utilise `@ricky0123/vad-web` (Silero VAD) si ses assets ONNX sont disponibles,
 * avec repli propre sur une enveloppe RMS Web Audio (aucune clé API requise).
 */

export interface VadHandle {
  stop(): void;
}

export interface VadCallbacks {
  onSpeechStart(serverTs: number): void;
  onSpeechEnd(serverTs: number): void;
}

export async function startVad(
  serverNow: () => number,
  cb: VadCallbacks,
): Promise<VadHandle | null> {
  if (typeof window === "undefined" || !navigator.mediaDevices?.getUserMedia) return null;

  // 1. Tentative Silero VAD (@ricky0123/vad-web)
  try {
    const mod = await import("@ricky0123/vad-web");
    if (mod.MicVAD?.new) {
      const vad = await mod.MicVAD.new({
        onSpeechStart: () => cb.onSpeechStart(serverNow()),
        onSpeechEnd: () => cb.onSpeechEnd(serverNow()),
      });
      vad.start();
      return {
        stop() {
          try {
            vad.pause();
            vad.destroy();
          } catch {
            // arrêt silencieux
          }
        },
      };
    }
  } catch {
    // Repli RMS ci-dessous (assets ONNX/WASM absents ou micro refusé)
  }

  // 2. Repli Web Audio RMS
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    const ctx = new AudioContext();
    const src = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = 512;
    src.connect(analyser);
    const data = new Float32Array(analyser.fftSize);
    let speaking = false;
    let silenceFrames = 0;

    const timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(data);
      let sum = 0;
      for (let i = 0; i < data.length; i++) {
        const v = data[i] ?? 0;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / data.length);
      if (rms > 0.045) {
        silenceFrames = 0;
        if (!speaking) {
          speaking = true;
          cb.onSpeechStart(serverNow());
        }
      } else if (speaking) {
        silenceFrames++;
        if (silenceFrames > 8) {
          speaking = false;
          cb.onSpeechEnd(serverNow());
        }
      }
    }, 60);

    return {
      stop() {
        window.clearInterval(timer);
        stream.getTracks().forEach((t) => t.stop());
        void ctx.close();
      },
    };
  } catch {
    return null;
  }
}
