"use client";

import { useEffect, useMemo, useState } from "react";
import { ConnectionGate, LiveBadge } from "@/components/ui/ConnectionState";
import { PartyCurve } from "@/components/ui/PartyCurve";
import { Signature } from "@/components/ui/primitives";
import { deezyColors } from "@/design/tokens";
import { api } from "@/lib/api";
import { useConnection } from "@/lib/useConnection";
import type { ConsoleCommand } from "@/protocol/messages";
import { usePartyStore } from "@/store/party";
import { Panel, Sparkline, SubScore, Switch } from "./parts";
import { ConsolePlayer } from "./ConsolePlayer";

interface ScenarioInfo {
  name: string;
  title: string;
  description: string;
  duration: number;
  guests: number;
}
interface SessionInfo {
  file: string;
  code: string;
  startedAt: number;
  guests: number;
  durationS: number | null;
  sizeKb: number;
}

const FLAG_LABELS: Record<string, string> = {
  dj_voice: "Voix du DJ",
  ambiance_auto: "Ambiance automatique",
  dropout: "Qui décroche",
  blindtest: "Blind test",
  wake_word: "« Hé Deezy »",
  statues: "Statues musicales",
  dedications: "Dédicaces",
  veto: "Veto démocratique",
  chorale: "La chorale",
  fredonne: "Manche « Fredonne-le »",
  bilingual: "Bascule FR/PT",
  artist_report: "Rapport artistes",
  photo_moments: "Moment photo au pic d'ambiance",
  live_mix: "Mix vivant (extraits : la salle pilote le son)",
};

export function ConsoleScreen({ code }: { code: string }) {
  useConnection(code, "console");
  return (
    <ConnectionGate code={code}>
      <LiveBadge />
      <Console code={code} />
    </ConnectionGate>
  );
}

function useCommand() {
  const conn = usePartyStore((s) => s.conn);
  return (cmd: ConsoleCommand["cmd"], args: Record<string, unknown> = {}) =>
    conn?.send("console.command", { cmd, args });
}

function Console({ code }: { code: string }) {
  const send = useCommand();
  const party = usePartyStore((s) => s.party);
  const scenario = usePartyStore((s) => s.scenario);
  const recording = usePartyStore((s) => s.recording);
  const [scenarios, setScenarios] = useState<ScenarioInfo[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);

  useEffect(() => {
    api
      .get<ScenarioInfo[]>("/api/scenarios")
      .then(setScenarios)
      .catch(() => setScenarios([]));
  }, []);
  useEffect(() => {
    api
      .get<SessionInfo[]>("/api/sessions")
      .then(setSessions)
      .catch(() => setSessions([]));
  }, [recording]);

  // Raccourcis clavier de régie (sans modificateur, hors champs de saisie).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (
        e.metaKey ||
        e.ctrlKey ||
        e.altKey ||
        el.closest("input, textarea, select, [contenteditable]")
      )
        return;
      const k = e.key.toLowerCase();
      if (k === "a") send("sim.add", { count: 1 });
      else if (k === "x") send("sim.clear");
      else if (k === "r") send(recording ? "record.stop" : "record.start");
      else if (k === "s") send("track.skip");
      else if (k === "b") send("blindtest.start");
      else if (k === "escape") send("scenario.stop");
      else if (/^[1-9]$/.test(k)) {
        const sc = scenarios[Number(k) - 1];
        if (sc) send("scenario.run", { name: sc.name });
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [send, scenarios, recording]);

  const mocks = party?.adapters?.filter((a) => a.mock) ?? [];

  return (
    <main className="theme-night min-h-dvh overflow-x-hidden bg-black px-4 py-4 text-[14px] lg:px-6">
      <header className="mb-4 flex flex-wrap items-center gap-x-4 gap-y-2">
        <h1 className="font-display text-2xl font-extrabold">
          Console <span className="tabular text-purple">{code}</span>
        </h1>
        <nav className="flex flex-wrap gap-2 text-sm">
          <a
            className="rounded-full bg-surface px-3 py-1.5 font-semibold hover:bg-line"
            href={`/stage/${code}`}
            target="_blank"
            rel="noreferrer"
          >
            Ouvrir la Scène ↗
          </a>
          <a
            className="rounded-full bg-surface px-3 py-1.5 font-semibold hover:bg-line"
            href={`/join/${code}`}
            target="_blank"
            rel="noreferrer"
          >
            Télécommande ↗
          </a>
          <a
            className="rounded-full bg-surface px-3 py-1.5 font-semibold hover:bg-line"
            href={`/radio/${code}`}
            target="_blank"
            rel="noreferrer"
          >
            Radio ↗
          </a>
        </nav>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          {mocks.length > 0 && (
            <span
              className="rounded-full border border-line px-3 py-1 text-xs text-muted"
              title={mocks.map((m) => `${m.name} : ${m.note}`).join("\n")}
            >
              Mode factice : {mocks.map((m) => m.name).join(", ")}
            </span>
          )}
          <LangToggle />
        </div>
      </header>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)_minmax(320px,0.8fr)]">
        <div className="min-w-0 space-y-4">
          <IndexPanel />
          <GuestsPanel />
        </div>
        <div className="min-w-0 space-y-4">
          <ConsolePlayer />
          <Panel title="Courbe de soirée & ambiance">
            <PartyCurve />
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="h-9 rounded-full bg-surface px-4 text-xs font-semibold hover:bg-line"
                onClick={() => send("ambiance.force", { ambiance: "apero" })}
              >
                Forcer apéro
              </button>
              <button
                type="button"
                className="h-9 rounded-full bg-surface px-4 text-xs font-semibold hover:bg-line"
                onClick={() => send("ambiance.force", { ambiance: "piste" })}
              >
                Forcer piste
              </button>
            </div>
          </Panel>
          <Panel title="Souvenirs">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                className="h-10 rounded-full bg-acid px-4 font-display font-bold text-black hover:brightness-95"
                onClick={() => send("photo.prompt")}
              >
                Lancer un moment photo
              </button>
              <button
                type="button"
                className="h-10 rounded-full bg-surface px-4 font-semibold hover:bg-line"
                onClick={() => send("replay.build")}
              >
                Envoyer le bilan aux invités
              </button>
              {party?.nightId && (
                <a
                  className="h-10 rounded-full bg-surface px-4 font-semibold leading-10 hover:bg-line"
                  href={`/night/${party.nightId}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  Page de la soirée ↗
                </a>
              )}
            </div>
            <p className="mt-2 text-xs text-muted">
              Chaque téléphone a une minute pour prendre une photo ; elle s&apos;affiche sur la
              Scène et entre dans le Space de la soirée.
            </p>
          </Panel>
          <Panel title="Simulateur" kbd="A · X">
            <div className="flex flex-wrap gap-2">
              {[1, 3, 8].map((n) => (
                <button
                  key={n}
                  type="button"
                  className="h-10 rounded-full bg-purple px-4 font-display font-bold hover:bg-purple-700"
                  onClick={() => send("sim.add", { count: n })}
                >
                  + {n} invité{n > 1 ? "s" : ""}
                </button>
              ))}
              <button
                type="button"
                className="h-10 rounded-full bg-surface px-4 font-semibold hover:bg-line"
                onClick={() => send("sim.clear")}
              >
                Retirer les simulés
              </button>
            </div>
            <ol className="mt-4 divide-y divide-line">
              {scenarios.length === 0 && (
                <li className="py-2 text-muted">Aucun scénario trouvé dans apps/api/scenarios.</li>
              )}
              {scenarios.map((sc, i) => {
                const active = scenario === sc.name;
                return (
                  <li key={sc.name} className="flex items-center gap-3 py-2">
                    <kbd className="grid h-7 w-7 shrink-0 place-items-center rounded-md bg-surface font-mono text-xs">
                      {i + 1}
                    </kbd>
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold">
                        {sc.title}
                        {active && (
                          <span className="ml-2 rounded-full bg-acid px-2 py-0.5 text-xs font-bold text-black">
                            en cours
                          </span>
                        )}
                      </p>
                      <p className="truncate text-xs text-muted" title={sc.description}>
                        {sc.guests} invités · {Math.round(sc.duration)} s · {sc.description}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={`h-9 shrink-0 rounded-full px-4 font-semibold ${active ? "bg-surface hover:bg-line" : "bg-white text-black hover:bg-purple-100"}`}
                      onClick={() =>
                        send(active ? "scenario.stop" : "scenario.run", { name: sc.name })
                      }
                    >
                      {active ? "Arrêter" : "Lancer"}
                    </button>
                  </li>
                );
              })}
            </ol>
          </Panel>
          <Panel title="Enregistrement et rejeu" kbd="R">
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => send(recording ? "record.stop" : "record.start")}
                className={`h-10 rounded-full px-4 font-display font-bold ${recording ? "bg-orange text-black" : "bg-surface hover:bg-line"}`}
              >
                {recording ? "■ Arrêter l'enregistrement" : "● Enregistrer la session"}
              </button>
              {recording && <span className="text-sm text-orange">Enregistrement en cours…</span>}
            </div>
            <ul className="mt-3 max-h-48 divide-y divide-line overflow-auto">
              {sessions.length === 0 && (
                <li className="py-2 text-muted">Aucune session enregistrée.</li>
              )}
              {sessions.map((s) => (
                <li key={s.file} className="flex items-center gap-2 py-2">
                  <span className="min-w-0 flex-1 truncate font-mono text-xs" title={s.file}>
                    {s.file}
                  </span>
                  <span className="tabular text-xs text-muted">
                    {s.guests} inv. · {s.durationS ? `${Math.round(s.durationS)} s` : "—"}
                  </span>
                  {[1, 4].map((sp) => (
                    <button
                      key={sp}
                      type="button"
                      className="h-8 rounded-full bg-surface px-3 text-xs font-semibold hover:bg-line"
                      onClick={() => send("session.replay", { file: s.file, speed: sp })}
                    >
                      ▶ ×{sp}
                    </button>
                  ))}
                </li>
              ))}
            </ul>
          </Panel>
          <FlagsPanel />
        </div>
        <div className="min-w-0 space-y-4">
          <SystemPanel />
          <LogPanel />
        </div>
      </div>
      <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <span>
          Raccourcis : <kbd>A</kbd> ajouter · <kbd>X</kbd> vider · <kbd>1–5</kbd> scénarios ·{" "}
          <kbd>Échap</kbd> stop · <kbd>S</kbd> suivant · <kbd>B</kbd> blind test · <kbd>R</kbd>{" "}
          enregistrer
        </span>
        <Signature className="text-xs" />
      </footer>
    </main>
  );
}

function LangToggle() {
  const send = useCommand();
  const lang = usePartyStore((s) => s.party?.lang ?? "fr");
  return (
    <div role="group" aria-label="Langue de la soirée" className="flex rounded-full bg-surface p-1">
      {(["fr", "pt"] as const).map((l) => (
        <button
          key={l}
          type="button"
          aria-pressed={lang === l}
          onClick={() => send("lang.set", { lang: l })}
          className={`h-8 rounded-full px-3 text-xs font-bold uppercase ${lang === l ? "bg-white text-black" : "text-muted"}`}
        >
          {l === "fr" ? "Français" : "Português"}
        </button>
      ))}
    </div>
  );
}

function IndexPanel() {
  const tick = usePartyStore((s) => s.tick);
  const history = usePartyStore((s) => s.history);
  const values = useMemo(() => history.map((h) => h.u), [history]);
  return (
    <Panel
      title="Ambiance"
      right={
        <span className="tabular text-muted">
          {tick ? `${Math.round(values.length / 4)} s` : ""}
        </span>
      }
    >
      <div className="grid grid-cols-1 items-end gap-4 sm:grid-cols-[auto_minmax(0,1fr)] sm:gap-6">
        <p
          className="tabular font-display text-[96px] font-extrabold leading-[0.8]"
          aria-live="off"
        >
          {Math.round(tick?.u ?? 0)}
        </p>
        <div className="space-y-2 pb-1">
          <SubScore
            label="M · mouvement (groupe 0,6 + rythme 0,3)"
            weight="0,90"
            value={tick?.m}
            color="bg-acid"
          />
          <SubScore label="V · voix de la salle" weight="0,10" value={tick?.v} color="bg-teal" />
        </div>
      </div>
      <Sparkline values={values} className="mt-4 h-20 w-full" />
      <p className="mt-2 text-xs text-muted">
        Poids renormalisés selon les signaux disponibles · EMA τ = 3 s · parole{" "}
        {tick?.speechRatio != null ? `${Math.round(tick.speechRatio * 100)} %` : "—"} · chœur{" "}
        {tick?.chorus != null ? `${Math.round(tick.chorus * 100)} %` : "—"}
      </p>
    </Panel>
  );
}

function GuestsPanel() {
  const send = useCommand();
  const guests = usePartyStore((s) => s.guests);
  const per = usePartyStore((s) => s.tick?.perGuest);
  const list = Object.values(guests).sort((a, b) => (a.joinedAt ?? 0) - (b.joinedAt ?? 0));
  const pct = (x: number | null | undefined) => (x == null ? "—" : `${Math.round(x * 100)}`);
  return (
    <Panel title={`Invités (${list.length})`}>
      {list.length === 0 ? (
        <p className="py-6 text-center text-muted">
          Personne pour l&apos;instant. Ajoutez des invités simulés ou scannez le QR de la Scène.
        </p>
      ) : (
        <div className="-mx-2 overflow-x-auto">
          <table className="w-full text-left">
            <thead className="text-xs uppercase tracking-[0.08em] text-muted">
              <tr>
                <th className="px-2 py-1.5 font-semibold">Invité</th>
                <th className="px-2 py-1.5 text-right font-semibold">U</th>
                <th className="px-2 py-1.5 text-right font-semibold">Énergie</th>
                <th className="px-2 py-1.5 text-right font-semibold">Synchro</th>
                <th className="px-2 py-1.5 text-right font-semibold">PLV</th>
                <th className="px-2 py-1.5" />
              </tr>
            </thead>
            <tbody className="tabular">
              {list.map((g, i) => {
                const p = per?.[g.id];
                return (
                  <tr
                    key={g.id}
                    className={`border-t border-line ${!g.connected ? "opacity-40" : ""}`}
                  >
                    <td className="px-2 py-1.5">
                      <span className="inline-flex items-center gap-2">
                        <span
                          aria-hidden
                          className="beat-oval inline-block h-5 w-3.5"
                          style={{
                            background: g.deezy?.primary ?? deezyColors[i % deezyColors.length],
                          }}
                        />
                        <span className="font-semibold">{g.name}</span>
                        <span className="text-xs text-muted">
                          {g.kind === "sim"
                            ? "simulé"
                            : g.kind === "replay"
                              ? "rejeu"
                              : g.kind === "radio"
                                ? "radio"
                                : "téléphone"}
                        </span>
                        {p?.dropped && (
                          <span className="rounded-full bg-orange px-2 text-xs font-bold text-black">
                            décroche
                          </span>
                        )}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 text-right font-bold">
                      {p ? Math.round(p.u ?? 0) : "—"}
                    </td>
                    <td className="px-2 py-1.5 text-right">{pct(p?.energy)}</td>
                    <td className="px-2 py-1.5 text-right">{pct(p?.sync)}</td>
                    <td className="px-2 py-1.5 text-right">{pct(p?.plv)}</td>
                    <td className="px-2 py-1.5 text-right">
                      <button
                        type="button"
                        aria-label={`Retirer ${g.name}`}
                        className="h-7 rounded-full px-2 text-xs text-muted hover:bg-surface hover:text-text"
                        onClick={() =>
                          send(g.kind === "sim" ? "sim.remove" : "guest.kick", { guestId: g.id })
                        }
                      >
                        Retirer
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

function FlagsPanel() {
  const send = useCommand();
  const flags = usePartyStore((s) => s.party?.flags ?? {});
  return (
    <Panel title="Fonctionnalités">
      <div className="grid gap-x-6 gap-y-1 sm:grid-cols-2">
        {Object.entries(FLAG_LABELS).map(([k, label]) => (
          <Switch
            key={k}
            label={label}
            checked={!!flags[k]}
            onChange={(v) => send("flag.set", { flag: k, value: v })}
          />
        ))}
      </div>
    </Panel>
  );
}

function SystemPanel() {
  const party = usePartyStore((s) => s.party);
  const conn = usePartyStore((s) => s.conn);
  const guests = usePartyStore((s) => s.guests);
  const [cat, setCat] = useState<{
    online: boolean;
    artists: number;
    tracks: number;
    analyzed: number;
    requests: number;
    errors: number;
  } | null>(null);
  const [, force] = useState(0);
  useEffect(() => {
    const load = () =>
      api
        .get<typeof cat>("/api/catalog/status")
        .then(setCat)
        .catch(() => setCat(null));
    load();
    const id = setInterval(() => {
      load();
      force((x) => x + 1);
    }, 5000);
    return () => clearInterval(id);
  }, []);
  const sensors = Object.values(guests).filter((g) => g.kind === "real");
  return (
    <Panel title="État du système">
      <dl className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-sm">
        <dt className="text-muted">WebSocket</dt>
        <dd className="tabular">{conn ? `aller-retour ${Math.round(conn.rttMs)} ms` : "—"}</dd>
        <dt className="text-muted">Horloge</dt>
        <dd className="tabular">
          {conn?.clock.synced
            ? `décalage ${Math.round(conn.clock.offsetMs)} ms`
            : "synchronisation…"}
        </dd>
        <dt className="text-muted">Catalogue Deezer</dt>
        <dd className="tabular">
          {cat ? (
            <>
              <span className={cat.online ? "text-acid" : "text-orange"}>
                {cat.online ? "en ligne" : "hors ligne (cache)"}
              </span>{" "}
              · {cat.tracks} titres · {cat.analyzed} analysés
            </>
          ) : (
            "—"
          )}
        </dd>
        <dt className="text-muted">Quota API</dt>
        <dd className="tabular">
          {cat ? `${cat.requests} requêtes · ${cat.errors} erreurs` : "—"}
        </dd>
        <dt className="text-muted">Téléphones</dt>
        <dd className="tabular">
          {sensors.length} · {sensors.filter((g) => g.sensors?.motion).length} mouvement
        </dd>
      </dl>
      <h3 className="mt-4 text-xs font-semibold uppercase tracking-[0.08em] text-muted">
        Adaptateurs
      </h3>
      <ul className="mt-1 divide-y divide-line text-sm">
        {party?.adapters
          ?.filter((a) => a.name !== "hr")
          .map((a) => (
            <li key={a.name} className="flex items-center gap-2 py-1.5">
              <span className="w-16 font-mono text-xs text-muted">{a.name}</span>
              <span className="font-semibold">{a.impl}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-muted">{a.note}</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-bold ${a.mock ? "bg-surface text-muted" : a.ready ? "bg-acid text-black" : "bg-orange text-black"}`}
              >
                {a.mock ? "factice" : a.ready ? "réel" : "clé manquante"}
              </span>
            </li>
          ))}
      </ul>
    </Panel>
  );
}

function LogPanel() {
  const log = usePartyStore((s) => s.log);
  const items = log.slice(-80).reverse();
  return (
    <Panel title="Journal">
      <ol className="max-h-[52vh] space-y-1 overflow-auto font-mono text-xs" aria-live="polite">
        {items.length === 0 && <li className="text-muted">Rien pour l&apos;instant.</li>}
        {items.map((e, i) => (
          <li key={`${e.ts}-${i}`} className="flex gap-2">
            <time className="shrink-0 text-muted">
              {new Date(e.ts).toLocaleTimeString("fr-FR")}
            </time>
            <span
              className={`shrink-0 ${e.level === "error" ? "text-orange" : e.level === "warn" ? "text-acid" : "text-purple-200"}`}
            >
              {e.kind}
            </span>
            <span className="min-w-0">{e.text}</span>
          </li>
        ))}
      </ol>
    </Panel>
  );
}
