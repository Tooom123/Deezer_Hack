"use client";

/**
 * Session Deezer du navigateur (Scène) : état de connexion, CSRF, appels GraphQL via le relais
 * serveur, et redirection des requêtes que le SDK fait lui-même (Pipe, CDN MP3) vers nos relais.
 * D'après le kit officiel Unaite × Deezer (public/app.js). Ne jamais afficher ni journaliser
 * un jeton ou une URL signée.
 */

export interface DeezerSessionInfo {
  authenticated: boolean;
  csrf: string;
  appId: string;
  configured: boolean;
  expiresAt: number | null;
  origin: string;
}

const PIPE_URL = "https://pipe.deezer.com/api";
// Hôtes du CDN audio (« f-cdnt-stream » observé en test réel, absent du kit)
const CDN_PREFIXES = [
  "https://cdnt-stream.dzcdn.net/media/",
  "https://f-cdnt-stream.dzcdn.net/media/",
];

let session: DeezerSessionInfo | null = null;
let originalFetch: typeof fetch | null = null;

export async function loadDeezerSession(): Promise<DeezerSessionInfo | null> {
  try {
    const res = await (originalFetch ?? fetch)("/api/deezer/session", {
      credentials: "same-origin",
    });
    if (!res.ok) return null;
    session = (await res.json()) as DeezerSessionInfo;
    return session;
  } catch {
    return null;
  }
}

export function deezerSession(): DeezerSessionInfo | null {
  return session;
}

/** La connexion OAuth n'est possible que sur l'origine enregistrée (http://localhost:3000). */
export function canLoginHere(info: DeezerSessionInfo | null): boolean {
  return !!info && typeof window !== "undefined" && window.location.origin === info.origin;
}

/** Lance la connexion Deezer (formulaire POST, comme le kit : redirection 303 vers OAuth). */
export function startDeezerLogin(
  info: DeezerSessionInfo,
  opts: { role?: "stage" | "guest"; returnTo?: string } = {},
): void {
  const form = document.createElement("form");
  form.method = "POST";
  form.action = "/api/deezer/login";
  const input = document.createElement("input");
  input.type = "hidden";
  input.name = "csrf";
  input.value = info.csrf;
  const back = document.createElement("input");
  back.type = "hidden";
  back.name = "return";
  back.value = opts.returnTo ?? window.location.pathname + window.location.search;
  const role = document.createElement("input");
  role.type = "hidden";
  role.name = "role";
  role.value = opts.role ?? "stage";
  form.append(input, back, role);
  document.body.append(form);
  form.submit();
}

async function post<T>(path: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!session) throw new Error("login_required");
  const res = await (originalFetch ?? fetch)(path, {
    method: "POST",
    credentials: "same-origin",
    headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf },
    body: JSON.stringify(payload),
  });
  const data = (await res.json()) as T & { error?: string };
  if (!res.ok) throw new Error(data.error ?? "request_failed");
  return data;
}

export async function deezerToken(): Promise<string> {
  return (await post<{ access_token: string }>("/api/deezer/token")).access_token;
}

export async function gql<T = Record<string, unknown>>(
  query: string,
  variables: Record<string, unknown> = {},
): Promise<T> {
  const result = await post<{ data?: T; errors?: unknown[] }>("/api/deezer/pipe", {
    query,
    variables,
  });
  if (result.errors?.length || !result.data) throw new Error("graphql_failed");
  return result.data;
}

/** Le SDK appelle Pipe et le CDN directement : on redirige ces deux URL exactes vers nos relais. */
export function installSdkFetchRelay(): void {
  if (originalFetch || typeof window === "undefined") return;
  originalFetch = window.fetch.bind(window);
  const base = originalFetch;
  window.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    if (session && url === PIPE_URL) {
      const body =
        (init?.body as string | undefined) ??
        (input instanceof Request ? await input.clone().text() : "{}");
      const parsed = JSON.parse(body) as { query?: string; variables?: Record<string, unknown> };
      return base("/api/deezer/pipe", {
        method: "POST",
        credentials: "same-origin",
        headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf },
        body: JSON.stringify({ query: parsed.query, variables: parsed.variables ?? {} }),
      });
    }
    if (session && CDN_PREFIXES.some((p) => url.startsWith(p))) {
      const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : {}));
      return base("/api/deezer/media", {
        method: "POST",
        credentials: "same-origin",
        signal: init?.signal ?? (input instanceof Request ? input.signal : undefined),
        headers: { "Content-Type": "application/json", "X-CSRF-Token": session.csrf },
        body: JSON.stringify({ url, range: headers.get("Range") ?? "" }),
      });
    }
    return base(input, init);
  };
}
