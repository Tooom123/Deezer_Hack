"use client";

/** Petit client REST (même origine : le proxy unique ou les réécritures Next relaient /api). */
async function req<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { "content-type": "application/json", ...(init?.headers ?? {}) },
  });
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`${res.status} ${text}`);
  }
  return (await res.json()) as T;
}

export interface DeezerProfile {
  id: string;
  name: string;
  picture: string | null;
}

export interface ArtistHit {
  id: number;
  name: string;
  picture: string | null;
  genre?: string | null;
}

export const api = {
  createParty: (hostName?: string, title?: string) =>
    req<{ code: string }>("/api/parties", {
      method: "POST",
      body: JSON.stringify({ host_name: hostName, title }),
    }),
  setPartyTitle: (code: string, title: string) =>
    req<{ title: string | null }>(`/api/parties/${encodeURIComponent(code)}/title`, {
      method: "POST",
      body: JSON.stringify({ title }),
    }),
  getParty: (code: string) =>
    req<{ code: string; guests: number; lang: string; mode: string }>(
      `/api/parties/${encodeURIComponent(code)}`,
    ),
  config: () =>
    req<{ publicUrl: string | null; demoMode: boolean; serverTs: number }>("/api/config"),
  deezerProfiles: (q: string) =>
    req<DeezerProfile[]>(`/api/deezer-profile/search?q=${encodeURIComponent(q)}`),
  deezerProfileArtists: (id: string) =>
    req<ArtistHit[]>(`/api/deezer-profile/${encodeURIComponent(id)}/artists`),
  searchArtists: (q: string) => req<ArtistHit[]>(`/api/catalog/artists?q=${encodeURIComponent(q)}`),
  suggestedArtists: (lang = "fr") => req<ArtistHit[]>(`/api/catalog/suggestions?lang=${lang}`),
  get: <T>(path: string) => req<T>(path),
  post: <T>(path: string, body: unknown) =>
    req<T>(path, { method: "POST", body: JSON.stringify(body) }),
};
