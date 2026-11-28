"use client";

import { useEffect, useRef, useState } from "react";
import { AppleMusicLogo, SpotifyLogo } from "@/components/deezer/brands";
import { Button, Spinner } from "@/components/ui/primitives";
import { api, type ArtistHit } from "@/lib/api";
import { RemoteFrame, StepTitle, fieldClass, haptic } from "./ui";

/**
 * Étape « Tes goûts » : chercher des artistes dans le catalogue Deezer, ou importer ses goûts
 * depuis une autre app. L'import reprend le parcours de l'import officiel de Deezer (Tune My Music) ;
 * en démo il est simulé (pas de compte Spotify ou Apple Music des jurés), les artistes viennent du
 * catalogue Deezer.
 */
export function StepTastes({
  code,
  step,
  total,
  onDone,
  onBack,
}: {
  code: string;
  step: number;
  total: number;
  onDone: (liked: ArtistHit[]) => void;
  onBack?: () => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ArtistHit[]>([]);
  const [searching, setSearching] = useState(false);
  const [picked, setPicked] = useState<ArtistHit[]>([]);
  const [importFrom, setImportFrom] = useState<Platform | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      setSearching(false);
      return;
    }
    const id = ++seq.current;
    setSearching(true);
    const t = window.setTimeout(() => {
      api
        .searchArtists(term)
        .then((r) => id === seq.current && setHits(r))
        .catch(() => id === seq.current && setHits([]))
        .finally(() => id === seq.current && setSearching(false));
    }, 250);
    return () => window.clearTimeout(t);
  }, [q]);

  const has = (a: ArtistHit) => picked.some((p) => p.id === a.id || p.name === a.name);
  const toggle = (a: ArtistHit) => {
    haptic();
    setPicked((list) => (has(a) ? list.filter((p) => p.id !== a.id && p.name !== a.name) : [...list, a]));
  };
  const addMany = (list: ArtistHit[]) =>
    setPicked((cur) => [...cur, ...list.filter((a) => !cur.some((p) => p.id === a.id || p.name === a.name))]);

  return (
    <RemoteFrame
      code={code}
      step={step}
      total={total}
      onBack={onBack}
      action={
        <div className="flex w-full flex-col gap-2">
          <Button size="xl" className="w-full" onClick={() => onDone(picked)} disabled={picked.length === 0}>
            {picked.length === 0 ? "Choisis au moins un artiste" : `C'est bon (${picked.length})`}
          </Button>
          <button type="button" onClick={() => onDone([])} className="py-1 text-sm font-semibold text-muted">
            Passer, je fais confiance au DJ
          </button>
        </div>
      }
    >
      <StepTitle>Qu&apos;est-ce que tu aimes ?</StepTitle>
      <p className="mt-3 text-muted">Le DJ mélange les goûts de toute la salle. Ajoute les tiens.</p>

      <label htmlFor="taste-q" className="sr-only">
        Chercher un artiste
      </label>
      <div className="relative mt-5">
        <input
          id="taste-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Chercher un artiste"
          autoComplete="off"
          enterKeyHint="search"
          className={`${fieldClass} pl-11 text-lg`}
        />
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted"
          fill="none"
          stroke="currentColor"
          strokeWidth={2}
          strokeLinecap="round"
        >
          <circle cx="11" cy="11" r="6.5" />
          <path d="m16 16 4.5 4.5" />
        </svg>
      </div>

      {picked.length > 0 && (
        <ul aria-label="Artistes choisis" className="mt-4 flex flex-wrap gap-2">
          {picked.map((a) => (
            <li key={`${a.id}-${a.name}`}>
              <button
                type="button"
                onClick={() => toggle(a)}
                className="flex items-center gap-2 rounded-chip bg-purple py-1 pl-1 pr-3 text-sm font-bold text-white"
              >
                <ArtistPic a={a} size={26} />
                {a.name}
                <span aria-hidden className="text-white/70">×</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <ul className="mt-3 divide-y divide-line">
        {searching && hits.length === 0 && (
          <li className="py-3 text-sm text-muted">
            <Spinner label="Recherche" />
          </li>
        )}
        {hits.slice(0, 6).map((a) => (
          <li key={a.id}>
            <button type="button" onClick={() => toggle(a)} className="flex w-full items-center gap-3 py-2.5 text-left">
              <ArtistPic a={a} size={44} />
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{a.name}</span>
                {a.genre && <span className="block truncate text-xs text-muted">{a.genre}</span>}
              </span>
              <span
                className={`grid h-8 w-8 place-items-center rounded-full text-lg font-bold ${has(a) ? "bg-purple text-white" : "border border-edge text-muted"}`}
              >
                {has(a) ? "✓" : "+"}
              </span>
            </button>
          </li>
        ))}
      </ul>

      <section className="mt-6 border-t border-line pt-5">
        <p className="text-sm font-semibold text-muted">Ou importe tes goûts depuis ton app</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {PLATFORMS.map((p) => (
            <button
              key={p.id}
              type="button"
              onClick={() => setImportFrom(p)}
              className="flex h-14 items-center justify-center gap-2 rounded-field bg-surface font-bold"
            >
              <p.Logo size={24} />
              {p.label}
            </button>
          ))}
        </div>
      </section>

      {importFrom && (
        <ImportSheet
          platform={importFrom}
          onClose={() => setImportFrom(null)}
          onImported={(list) => {
            addMany(list);
            setImportFrom(null);
          }}
        />
      )}
    </RemoteFrame>
  );
}

function ArtistPic({ a, size }: { a: ArtistHit; size: number }) {
  return a.picture ? (
    <img src={a.picture} alt="" width={size} height={size} className="shrink-0 rounded-full object-cover" style={{ width: size, height: size }} />
  ) : (
    <span
      className="grid shrink-0 place-items-center rounded-full bg-surface font-bold"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {a.name.slice(0, 1)}
    </span>
  );
}

/* ------------------------------------------------------------------ import */

interface Platform {
  id: "spotify" | "apple";
  label: string;
  Logo: (p: { size?: number }) => React.ReactElement;
}

const PLATFORMS: Platform[] = [
  { id: "spotify", label: "Spotify", Logo: SpotifyLogo },
  { id: "apple", label: "Apple Music", Logo: AppleMusicLogo },
];

const PLAYLISTS = [
  { id: "liked", name: "Titres likés", count: 412 },
  { id: "summer", name: "Été 2026", count: 58 },
  { id: "party", name: "Soirée", count: 96 },
];

/** Parcours de l'import Deezer (Tune My Music) : plateforme → connexion → playlists → import. */
function ImportSheet({
  platform,
  onClose,
  onImported,
}: {
  platform: Platform;
  onClose: () => void;
  onImported: (list: ArtistHit[]) => void;
}) {
  const [phase, setPhase] = useState<"connect" | "choose" | "import">("connect");
  const [chosen, setChosen] = useState<string[]>(["liked", "party"]);

  useEffect(() => {
    if (phase !== "connect") return;
    const t = window.setTimeout(() => setPhase("choose"), 1300);
    return () => window.clearTimeout(t);
  }, [phase]);

  async function runImport() {
    setPhase("import");
    const [found] = await Promise.all([
      api.suggestedArtists("fr").catch(() => [] as ArtistHit[]),
      new Promise((r) => window.setTimeout(r, 1200)),
    ]);
    const shift = platform.id === "spotify" ? 0 : 3;
    const list = [...found.slice(shift), ...found.slice(0, shift)].slice(0, 4 + chosen.length);
    onImported(list);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" onClick={onClose}>
      <div
        role="dialog"
        aria-label={`Importer depuis ${platform.label}`}
        onClick={(e) => e.stopPropagation()}
        className="rise-in w-full max-w-md rounded-t-[28px] bg-raised px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5"
      >
        <div className="flex items-center justify-between">
          <p className="flex items-center gap-2 text-lg font-extrabold">
            <platform.Logo size={26} />
            Importer depuis {platform.label}
          </p>
          <button type="button" onClick={onClose} aria-label="Fermer" className="p-1 text-2xl leading-none text-muted">
            ×
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">Avec Tune My Music, le service d&apos;import de Deezer</p>

        {phase === "connect" && (
          <div className="grid place-items-center py-10 text-muted">
            <Spinner label={`Connexion à ${platform.label}`} />
            <p className="mt-3 text-sm">Connexion à ton compte {platform.label}…</p>
          </div>
        )}

        {phase === "choose" && (
          <>
            <p className="mt-5 text-sm font-semibold">Choisis ce qu&apos;on importe</p>
            <ul className="mt-2 divide-y divide-line">
              {PLAYLISTS.map((p) => {
                const on = chosen.includes(p.id);
                return (
                  <li key={p.id}>
                    <button
                      type="button"
                      onClick={() => setChosen((c) => (on ? c.filter((x) => x !== p.id) : [...c, p.id]))}
                      className="flex w-full items-center gap-3 py-3 text-left"
                    >
                      <span
                        className={`grid h-6 w-6 place-items-center rounded-md text-sm font-bold ${on ? "bg-purple text-white" : "border border-edge"}`}
                      >
                        {on ? "✓" : ""}
                      </span>
                      <span className="flex-1 font-semibold">{p.name}</span>
                      <span className="text-sm text-muted">{p.count} titres</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <Button size="xl" className="mt-4 w-full" disabled={chosen.length === 0} onClick={() => void runImport()}>
              Importer
            </Button>
          </>
        )}

        {phase === "import" && (
          <div className="grid place-items-center py-10 text-muted">
            <Spinner label="Import" />
            <p className="mt-3 text-sm">On retrouve tes artistes dans le catalogue Deezer…</p>
          </div>
        )}
      </div>
    </div>
  );
}
