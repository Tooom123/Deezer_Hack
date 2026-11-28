"use client";

/** Client REST des souvenirs (profil, soirées, Space) et identité du téléphone. */
import type {
  CardKind,
  CardReaction,
  NightDetail,
  ProfileFeed,
  SpaceCard,
} from "@/components/memories/types";
import { guestStorage } from "@/lib/guestStorage";

export class ApiError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, init);
  } catch {
    throw new ApiError(0, "Pas de réseau. Réessaie dans un instant.");
  }
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { detail?: unknown } | null;
    throw new ApiError(
      res.status,
      typeof body?.detail === "string" ? body.detail : "Deezy ne répond pas. Réessaie.",
    );
  }
  return (await res.json()) as T;
}

const json = (method: string, body: unknown): RequestInit => ({
  method,
  headers: { "content-type": "application/json" },
  body: JSON.stringify(body),
});
const enc = encodeURIComponent;
const withViewer = (viewer?: string | null) => (viewer ? `?viewer=${enc(viewer)}` : "");

/** Où ranger une photo : la soirée en cours (Télécommande), une soirée, ou le profil. */
export type PhotoTarget =
  | { kind: "party"; code: string; guestId: string; promptId?: string | null }
  | { kind: "night"; nightId: string; deezyId: string }
  | { kind: "profile"; deezyId: string };

export const memoriesApi = {
  feed: (id: string, viewer?: string | null) =>
    req<ProfileFeed>(`/api/deezy/${enc(id)}/feed${withViewer(viewer)}`),
  night: (id: string, viewer?: string | null) =>
    req<NightDetail>(`/api/nights/${enc(id)}${withViewer(viewer)}`),
  react: (cardId: string, deezyId: string, emoji: string) =>
    req<{ on: boolean; reactions: CardReaction[] }>(
      `/api/cards/${enc(cardId)}/reactions`,
      json("POST", { deezyId, emoji }),
    ),
  patchCard: (
    cardId: string,
    deezyId: string,
    patch: { color?: string; caption?: string; stickers?: string[] },
  ) => req<SpaceCard>(`/api/cards/${enc(cardId)}`, json("PATCH", { deezyId, ...patch })),
  deleteCard: (cardId: string, deezyId: string) =>
    req<{ ok: boolean }>(`/api/cards/${enc(cardId)}?deezyId=${enc(deezyId)}`, {
      method: "DELETE",
    }),
  addCard: (body: {
    deezyId: string;
    kind: Exclude<CardKind, "photo">;
    nightId?: string | null;
    trackId?: number;
    text?: string;
    color?: string;
  }) => req<SpaceCard>("/api/cards", json("POST", body)),
  setStickers: (deezyId: string, stickers: string[]) =>
    req<{ stickers: string[] }>(`/api/deezy/${enc(deezyId)}/stickers`, json("PUT", { stickers })),
  uploadPhoto: (target: PhotoTarget, photo: Blob, caption = "") => {
    const q = new URLSearchParams();
    if (caption.trim()) q.set("caption", caption.trim());
    let path: string;
    if (target.kind === "party") {
      path = `/api/parties/${enc(target.code)}/photos`;
      q.set("guestId", target.guestId);
      if (target.promptId) q.set("promptId", target.promptId);
    } else if (target.kind === "night") {
      path = `/api/nights/${enc(target.nightId)}/photos`;
      q.set("deezyId", target.deezyId);
    } else {
      path = `/api/deezy/${enc(target.deezyId)}/photos`;
    }
    const query = q.toString();
    return req<SpaceCard>(query ? `${path}?${query}` : path, {
      method: "POST",
      headers: { "content-type": photo.type || "image/jpeg" },
      body: photo,
    });
  },
  saveDeezy: (body: {
    id?: string;
    name: string;
    shape?: string;
    primary?: string;
    character?: string;
  }) => req<{ id: string; name: string }>("/api/deezy", json("POST", body)),
};

// ------------------------------------------------------------------ identité
/** Ancienne clé de la page « Mon Deezy » : relue pour ne perdre aucun profil existant. */
const LEGACY_KEY = "deezy.profile.id";

export function storedDeezyId(): string | null {
  const fromProfile = guestStorage.profile()?.deezyId;
  if (fromProfile) return fromProfile;
  try {
    return window.localStorage.getItem(LEGACY_KEY);
  } catch {
    return null;
  }
}

export function rememberDeezy(id: string, name: string): void {
  const prev = guestStorage.profile();
  guestStorage.setProfile({ ...prev, deezyId: id, name });
  try {
    window.localStorage.setItem(LEGACY_KEY, id);
  } catch {
    /* stockage indisponible */
  }
}

let pending: Promise<string> | null = null;

/**
 * Identifiant du profil de ce téléphone : le même pour la Télécommande et le profil.
 * Créé au premier passage (ou si le serveur ne le connaît plus).
 */
export function ensureDeezyId(): Promise<string> {
  if (!pending) {
    pending = (async () => {
      const stored = storedDeezyId();
      if (stored) {
        const res = await fetch(`/api/deezy/${enc(stored)}`).catch(() => null);
        if (!res) throw new ApiError(0, "Pas de réseau. Réessaie dans un instant.");
        if (res.ok) {
          const prof = (await res.json()) as { id: string; name: string };
          rememberDeezy(prof.id, prof.name);
          return prof.id;
        }
        if (res.status !== 404) throw new ApiError(res.status, "Deezy ne répond pas. Réessaie.");
      }
      const created = await memoriesApi.saveDeezy({
        name: guestStorage.profile()?.name || "Invité Deezy",
      });
      rememberDeezy(created.id, created.name);
      return created.id;
    })().catch((err: unknown) => {
      pending = null;
      throw err;
    });
  }
  return pending;
}

/** Partage natif (feuille de partage du téléphone), sinon copie du lien. */
export async function shareLink(
  title: string,
  text: string,
  url: string,
): Promise<"shared" | "copied" | "failed"> {
  try {
    if (typeof navigator.share === "function") {
      await navigator.share({ title, text, url });
      return "shared";
    }
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") return "shared";
  }
  try {
    await navigator.clipboard.writeText(url);
    return "copied";
  } catch {
    return "failed";
  }
}
