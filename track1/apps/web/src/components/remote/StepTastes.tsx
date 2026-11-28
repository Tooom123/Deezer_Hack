"use client";

import { useEffect, useRef, useState } from "react";
import { AppleMusicLogo, SpotifyLogo } from "@/components/deezer/brands";
import { Button, Spinner } from "@/components/ui/primitives";
import { api, type ArtistHit, type DeezerProfile } from "@/lib/api";
import { RemoteFrame, StepTitle, fieldClass, haptic } from "./ui";

/**
 * Étape « Tes goûts » : Deezer au centre. L'invité retrouve son profil Deezer (pseudo ou
 * lien de partage) et ses artistes favoris arrivent (API publique, sans mot de passe : un
 * téléphone ne peut pas utiliser la connexion Deezer, dont le seul callback est localhost).
 * Sinon : importer depuis une autre app (parcours de l'import officiel de Deezer, Tune My
 * Music ; simulé en démo), ou passer (le DJ prend les goûts du compte de la soirée).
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
  const [mode, setMode] = useState<"choose" | "deezer">("choose");
  const [importFrom, setImportFrom] = useState<Platform | null>(null);
  const [picked, setPicked] = useState<ArtistHit[]>([]);
  const [source, setSource] = useState<string | null>(null);

  const done = picked.length > 0;
  return (
    <RemoteFrame
      code={code}
      step={step}
      total={total}
      onBack={mode === "deezer" && !done ? () => setMode("choose") : onBack}
      action={
        done ? (
          <Button size="xl" className="w-full" onClick={() => onDone(picked)}>
            C&apos;est parti ({picked.length} artistes)
          </Button>
        ) : (
          <button
            type="button"
            onClick={() => onDone([])}
            className="w-full py-2 text-sm font-semibold text-muted"
          >
            Passer, je fais confiance au DJ
          </button>
        )
      }
    >
      <StepTitle>Ta musique dans la soirée</StepTitle>
      <p className="mt-2 text-muted">Le DJ mélange les goûts de toute la salle.</p>

      {done ? (
        <ImportedSummary
          picked={picked}
          source={source}
          onReset={() => {
            setPicked([]);
            setSource(null);
            setMode("choose");
          }}
        />
      ) : mode === "deezer" ? (
        <DeezerProfilePicker
          onImported={(list, who) => {
            haptic(20);
            setPicked(list);
            setSource(`Deezer · ${who}`);
          }}
        />
      ) : (
        <div className="mt-6 flex flex-1 flex-col justify-center gap-4">
          <button
            type="button"
            onClick={() => {
              haptic();
              setMode("deezer");
            }}
            className="beat-glow flex flex-col items-center gap-2 rounded-beat bg-purple px-6 py-8 text-center text-white transition-transform duration-quick active:scale-[0.98]"
          >
            <span className="font-display text-3xl font-extrabold leading-none">
              Continuer avec Deezer
            </span>
            <span className="text-sm text-white/85">
              Tes artistes favoris arrivent en un geste, sans mot de passe
            </span>
          </button>
          <p className="text-center text-xs font-semibold uppercase tracking-[0.16em] text-muted">
            ou importe depuis une autre app
          </p>
          <div className="grid grid-cols-2 gap-2">
            {PLATFORMS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => setImportFrom(p)}
                className="flex h-14 items-center justify-center gap-2 rounded-field bg-white/[0.08] text-sm font-bold transition-colors duration-quick hover:bg-white/[0.14]"
              >
                <p.Logo size={22} />
                {p.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {importFrom && (
        <ImportSheet
          platform={importFrom}
          onClose={() => setImportFrom(null)}
          onImported={(list) => {
            setPicked(list);
            setSource(importFrom.label);
            setImportFrom(null);
          }}
        />
      )}
    </RemoteFrame>
  );
}

/** Retrouver son profil Deezer public (pseudo ou lien de partage), puis ses favoris. */
function DeezerProfilePicker({
  onImported,
}: {
  onImported: (list: ArtistHit[], who: string) => void;
}) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<DeezerProfile[]>([]);
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const seq = useRef(0);

  useEffect(() => {
    const term = q.trim();
    setError(null);
    if (term.length < 2) {
      setHits([]);
      setBusy(false);
      return;
    }
    const id = ++seq.current;
    setBusy(true);
    const t = window.setTimeout(() => {
      api
        .deezerProfiles(term)
        .then((r) => id === seq.current && setHits(r))
        .catch(() => id === seq.current && setHits([]))
        .finally(() => id === seq.current && setBusy(false));
    }, 300);
    return () => window.clearTimeout(t);
  }, [q]);

  async function choose(p: DeezerProfile) {
    setLoading(p.id);
    setError(null);
    try {
      const list = await api.deezerProfileArtists(p.id);
      if (list.length === 0) {
        setError("Ce profil n'a pas d'artistes favoris publics. Essaie une autre option.");
      } else {
        onImported(list, p.name);
      }
    } catch {
      setError("Profil privé ou introuvable.");
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="mt-5 flex min-h-0 flex-1 flex-col">
      <label htmlFor="deezer-q" className="text-sm font-semibold">
        Ton pseudo Deezer, ou le lien de ton profil
      </label>
      <input
        id="deezer-q"
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="ex. Inès, ou deezer.com/profile/…"
        autoComplete="off"
        enterKeyHint="search"
        className={`${fieldClass} mt-2 text-lg`}
      />
      <p className="mt-2 text-xs text-muted">
        Dans l&apos;app Deezer : Profil → Partager → Copier le lien.
      </p>
      <ul className="mt-3 min-h-0 flex-1 divide-y divide-line overflow-hidden">
        {busy && hits.length === 0 && (
          <li className="py-3 text-sm text-muted">
            <Spinner label="Recherche" />
          </li>
        )}
        {!busy && q.trim().length >= 2 && hits.length === 0 && (
          <li className="py-3 text-sm text-muted">
            Aucun profil trouvé. Colle plutôt le lien de ton profil.
          </li>
        )}
        {hits.slice(0, 5).map((p) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => void choose(p)}
              disabled={loading !== null}
              className="flex w-full items-center gap-3 py-2.5 text-left"
            >
              {p.picture ? (
                <img src={p.picture} alt="" className="h-10 w-10 rounded-full object-cover" />
              ) : (
                <span className="h-10 w-10 rounded-full bg-surface" />
              )}
              <span className="min-w-0 flex-1 truncate font-semibold">{p.name}</span>
              {loading === p.id ? (
                <Spinner label="Import des favoris" />
              ) : (
                <span className="text-sm font-bold text-accent-text">C&apos;est moi</span>
              )}
            </button>
          </li>
        ))}
      </ul>
      {error && <p className="mt-2 text-sm font-semibold text-orange">{error}</p>}
    </div>
  );
}

function ImportedSummary({
  picked,
  source,
  onReset,
}: {
  picked: ArtistHit[];
  source: string | null;
  onReset: () => void;
}) {
  return (
    <div className="mt-6 flex flex-1 flex-col items-center justify-center text-center">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
        {source ?? "Tes goûts"}
      </p>
      <p className="mt-2 font-display text-4xl font-extrabold">{picked.length} artistes</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        {picked.slice(0, 8).map((a) => (
          <span
            key={`${a.id}-${a.name}`}
            className="flex items-center gap-2 rounded-chip bg-white/[0.08] py-1 pl-1 pr-3 text-sm font-semibold"
          >
            <ArtistPic a={a} size={26} />
            {a.name}
          </span>
        ))}
        {picked.length > 8 && (
          <span className="rounded-chip bg-white/[0.08] px-3 py-1 text-sm text-muted">
            +{picked.length - 8}
          </span>
        )}
      </div>
      <button type="button" onClick={onReset} className="mt-5 text-sm font-semibold text-muted">
        Changer
      </button>
    </div>
  );
}

function ArtistPic({ a, size }: { a: ArtistHit; size: number }) {
  return a.picture ? (
    <img
      src={a.picture}
      alt=""
      width={size}
      height={size}
      className="shrink-0 rounded-full object-cover"
      style={{ width: size, height: size }}
    />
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
          <button
            type="button"
            onClick={onClose}
            aria-label="Fermer"
            className="p-1 text-2xl leading-none text-muted"
          >
            ×
          </button>
        </div>
        <p className="mt-1 text-xs text-muted">
          Avec Tune My Music, le service d&apos;import de Deezer
        </p>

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
                      onClick={() =>
                        setChosen((c) => (on ? c.filter((x) => x !== p.id) : [...c, p.id]))
                      }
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
            <Button
              size="xl"
              className="mt-4 w-full"
              disabled={chosen.length === 0}
              onClick={() => void runImport()}
            >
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
