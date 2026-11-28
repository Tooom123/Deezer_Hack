"use client";

/**
 * Dictée via la Web Speech API (adaptateur STT « browser »). Repli : saisie texte.
 * Chrome Android/desktop et Safari iOS (webkitSpeechRecognition) la proposent ; Firefox non.
 */

interface RecognitionResult {
  0: { transcript: string };
  isFinal: boolean;
}
interface RecognitionEvent {
  resultIndex: number;
  results: ArrayLike<RecognitionResult>;
}
interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: RecognitionEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type RecognitionCtor = new () => Recognition;

function ctor(): RecognitionCtor | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: RecognitionCtor;
    webkitSpeechRecognition?: RecognitionCtor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function dictationAvailable(): boolean {
  return ctor() !== null;
}

export const speechLang = (lang: string) => (lang === "pt" ? "pt-BR" : "fr-FR");

export interface DictationHandle {
  stop(): void;
  abort(): void;
}

/**
 * Lance une dictée. `onPartial` reçoit le texte intermédiaire, `onFinal` le texte final.
 * `continuous` garde l'écoute ouverte (mot d'activation sur la Scène).
 */
export function startDictation(opts: {
  lang: string;
  onPartial?: (text: string) => void;
  onFinal: (text: string) => void;
  onError?: (err: string) => void;
  onEnd?: () => void;
  continuous?: boolean;
}): DictationHandle | null {
  const C = ctor();
  if (!C) return null;
  const rec = new C();
  rec.lang = speechLang(opts.lang);
  rec.interimResults = true;
  rec.continuous = opts.continuous ?? false;
  rec.maxAlternatives = 1;
  rec.onresult = (e) => {
    let interim = "";
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const r = e.results[i]!;
      if (r.isFinal) opts.onFinal(r[0].transcript.trim());
      else interim += r[0].transcript;
    }
    if (interim) opts.onPartial?.(interim.trim());
  };
  rec.onerror = (e) => opts.onError?.(e.error);
  rec.onend = () => opts.onEnd?.();
  try {
    rec.start();
  } catch {
    return null;
  }
  return { stop: () => rec.stop(), abort: () => rec.abort() };
}

/** Découpe une phrase dictée en noms d'artistes : « Angèle, Daft Punk et Anitta ». */
export function splitArtists(text: string): string[] {
  return text
    .split(/\s*(?:,|;|\bet\b|\be\b|\band\b|\bpuis\b)\s*/i)
    .map((s) => s.replace(/^(j'aime|j aime|eu gosto de|i like)\s+/i, "").trim())
    .filter((s) => s.length > 1);
}
