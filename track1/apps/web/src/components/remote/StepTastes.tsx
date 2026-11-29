"use client";

import { motion } from "framer-motion";
import { useEffect, useRef, useState } from "react";
import { AppleMusicLogo, SpotifyLogo } from "@/components/deezer/brands";
import { EASE_OUT, POP, PRESS } from "@/components/ui/motion";
import { Button, Spinner } from "@/components/ui/primitives";
import { api, type ArtistHit } from "@/lib/api";
import { loadDeezerSession, startDeezerLogin } from "@/lib/audio/deezerSession";
import { RemoteFrame, StepTitle, fieldClass, haptic } from "./ui";

/**
 * Étape « Tes goûts » : Deezer au centre. « Se connecter avec Deezer » ouvre la connexion
 * Deezer (OAuth PKCE, session marquée « invité » : elle ne remplace jamais le compte de la
 * Scène) ; au retour, les artistes favoris du compte arrivent tout seuls. Sinon : importer
 * depuis une autre app (parcours Tune My Music, simulé en démo) ou passer.
 * Limite : Deezer ne renvoie que vers l'adresse enregistrée (http://localhost:3000/callback).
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
  const [importFrom, setImportFrom] = useState<Platform | null>(null);
  const [picked, setPicked] = useState<ArtistHit[]>([]);
  const [source, setSource] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // retour de la connexion Deezer : on récupère les favoris du compte
  const fetched = useRef(false);
  useEffect(() => {
    if (fetched.current) return;
    if (!new URLSearchParams(window.location.search).has("deezer")) return;
    fetched.current = true;
    setBusy(true);
    fetch("/api/deezer/favorites", { credentials: "same-origin" })
      .then(async (r) => (r.ok ? ((await r.json()) as ArtistHit[]) : Promise.reject(r.status)))
      .then((list) => {
        if (list.length === 0) setError("Aucun artiste favori sur ce compte Deezer.");
        else {
          haptic(20);
          setPicked(list);
          setSource("Ton compte Deezer");
        }
      })
      .catch(() => setError("La connexion Deezer n'a pas abouti. Réessaie ou importe ailleurs."))
      .finally(() => {
        setBusy(false);
        window.history.replaceState(null, "", window.location.pathname);
      });
  }, []);

  async function connectDeezer() {
    haptic();
    setBusy(true);
    setError(null);
    const info = await loadDeezerSession();
    if (!info) {
      setBusy(false);
      setError("Connexion Deezer indisponible pour le moment.");
      return;
    }
    startDeezerLogin(info, { role: "guest", returnTo: `/join/${code}?deezer=1` });
  }

  const done = picked.length > 0;
  return (
    <RemoteFrame
      code={code}
      step={step}
      total={total}
      onBack={onBack}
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
          onAdd={(a) => setPicked((l) => (l.some((x) => x.id === a.id) ? l : [...l, a]))}
          onRemove={(id) => setPicked((l) => l.filter((x) => x.id !== id))}
          onReset={() => {
            setPicked([]);
            setSource(null);
          }}
        />
      ) : (
        <div className="mt-6 flex flex-1 flex-col justify-center gap-4">
          <motion.button
            type="button"
            {...PRESS}
            onClick={() => void connectDeezer()}
            disabled={busy}
            className="beat-glow flex flex-col items-center gap-2 rounded-beat bg-purple px-6 py-8 text-center text-white"
          >
            <span className="font-display text-3xl font-extrabold leading-none">
              {busy ? <Spinner label="Connexion à Deezer" /> : "Se connecter avec Deezer"}
            </span>
            <span className="text-sm text-white/85">Tes artistes favoris arrivent tout seuls</span>
          </motion.button>
          {error && <p className="text-center text-sm font-semibold text-orange">{error}</p>}
          <p className="text-center text-xs font-semibold uppercase tracking-[0.16em] text-muted">
            ou importe depuis une autre app
          </p>
          <div className="grid grid-cols-2 gap-2">
            {PLATFORMS.map((p) => (
              <motion.button
                key={p.id}
                type="button"
                {...PRESS}
                onClick={() => setImportFrom(p)}
                className="flex h-14 items-center justify-center gap-2 rounded-field bg-white/[0.08] text-sm font-bold transition-colors duration-quick hover:bg-white/[0.14]"
              >
                <p.Logo size={22} />
                {p.label}
              </motion.button>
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

function ImportedSummary({
  picked,
  source,
  onAdd,
  onRemove,
  onReset,
}: {
  picked: ArtistHit[];
  source: string | null;
  onAdd: (a: ArtistHit) => void;
  onRemove: (id: number) => void;
  onReset: () => void;
}) {
  return (
    <div className="mt-5 flex min-h-0 flex-1 flex-col">
      <p className="text-sm font-semibold uppercase tracking-[0.16em] text-accent-text">
        {source ?? "Tes goûts"}
      </p>
      <p className="mt-1 font-display text-3xl font-extrabold">
        {picked.length} artiste{picked.length > 1 ? "s" : ""}
      </p>
      <div className="mt-3 flex min-h-0 flex-wrap content-start gap-2 overflow-y-auto">
        {picked.map((a) => (
          <button
            key={`${a.id}-${a.name}`}
            type="button"
            onClick={() => onRemove(a.id)}
            aria-label={`Retirer ${a.name}`}
            className="flex items-center gap-2 rounded-chip bg-white/[0.08] py-1 pl-1 pr-2.5 text-sm font-semibold transition-colors hover:bg-white/[0.14]"
          >
            <ArtistPic a={a} size={26} />
            {a.name}
            <span aria-hidden className="text-muted">
              ×
            </span>
          </button>
        ))}
      </div>
      <AddArtist onAdd={onAdd} exclude={picked} />
      <button
        type="button"
        onClick={onReset}
        className="mt-3 self-center text-sm font-semibold text-muted"
      >
        Recommencer
      </button>
    </div>
  );
}

/** « Ajoute un artiste » : recherche dans le catalogue Deezer, un appui l'ajoute. */
function AddArtist({ onAdd, exclude }: { onAdd: (a: ArtistHit) => void; exclude: ArtistHit[] }) {
  const [q, setQ] = useState("");
  const [hits, setHits] = useState<ArtistHit[]>([]);
  useEffect(() => {
    const term = q.trim();
    if (term.length < 2) {
      setHits([]);
      return;
    }
    const id = window.setTimeout(() => {
      api
        .searchArtists(term)
        .then((r) => setHits(r.filter((a) => !exclude.some((x) => x.id === a.id)).slice(0, 4)))
        .catch(() => setHits([]));
    }, 220);
    return () => window.clearTimeout(id);
  }, [q, exclude]);
  return (
    <div className="mt-4">
      <label htmlFor="add-artist" className="text-sm font-semibold">
        Il en manque ? Ajoute un artiste
      </label>
      <input
        id="add-artist"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Aya Nakamura, Daft Punk…"
        autoComplete="off"
        className={`${fieldClass} mt-2 w-full`}
      />
      {hits.length > 0 && (
        <ul className="mt-2 overflow-hidden rounded-field bg-raised">
          {hits.map((a) => (
            <li key={a.id}>
              <button
                type="button"
                onClick={() => {
                  haptic();
                  onAdd(a);
                  setQ("");
                  setHits([]);
                }}
                className="flex w-full items-center gap-3 px-3 py-2 text-left text-sm font-semibold transition-colors hover:bg-white/[0.06]"
              >
                <ArtistPic a={a} size={32} />
                <span className="min-w-0 flex-1 truncate">{a.name}</span>
                <span aria-hidden className="text-lg text-purple-200">
                  +
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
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
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.2, ease: EASE_OUT }}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60"
      onClick={onClose}
    >
      <motion.div
        role="dialog"
        aria-label={`Importer depuis ${platform.label}`}
        onClick={(e) => e.stopPropagation()}
        initial={{ y: 48, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ duration: 0.28, ease: EASE_OUT }}
        className="w-full max-w-md rounded-t-[28px] bg-raised px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-5"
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
                      <motion.span
                        key={on ? "on" : "off"}
                        initial={{ scale: on ? 0.85 : 1 }}
                        animate={{ scale: 1 }}
                        transition={POP}
                        className={`grid h-6 w-6 place-items-center rounded-md text-sm font-bold ${on ? "bg-purple text-white" : "border border-edge"}`}
                      >
                        {on ? "✓" : ""}
                      </motion.span>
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
      </motion.div>
    </motion.div>
  );
}
