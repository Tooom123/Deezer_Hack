"use client";

/**
 * URL joignable pour le QR code : URL publique (tunnel / PUBLIC_URL) en priorité,
 * sinon l'origine du navigateur. Une origine « localhost » n'est pas joignable par un téléphone :
 * on le signale à l'écran.
 */
export function joinUrl(
  code: string,
  publicUrl: string | null | undefined,
): { url: string; reachable: boolean } {
  const base = (publicUrl || (typeof window !== "undefined" ? window.location.origin : "")).replace(
    /\/$/,
    "",
  );
  const local = /\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/.test(base);
  return { url: `${base}/join/${code}`, reachable: !local };
}
