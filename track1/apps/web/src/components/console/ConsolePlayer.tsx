"use client";

import { usePartyStore } from "@/store/party";
import { Panel } from "./parts";

/** En cours / à suivre, et forçage du titre (le lecteur complet arrive avec le catalogue). */
export function ConsolePlayer() {
  const conn = usePartyStore((s) => s.conn);
  const track = usePartyStore((s) => s.track);
  const next = usePartyStore((s) => s.nextTrack);
  const reason = usePartyStore((s) => s.queueReason);
  const tick = usePartyStore((s) => s.tick);
  const pos = tick?.positionMs ?? 0;
  const dur = track?.durationMs ?? 30000;
  return (
    <Panel title="Platine" kbd="S">
      {track ? (
        <div className="flex gap-3">
          {track.cover ? (
            <img src={track.cover} alt="" className="h-16 w-16 rounded-xl object-cover" />
          ) : (
            <div className="h-16 w-16 rounded-xl bg-surface" />
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate font-display text-lg font-bold">{track.title}</p>
            <p className="truncate text-muted">
              {track.artist} · <span className="tabular">{Math.round(track.bpm ?? 120)} BPM</span> ·
              énergie {Math.round((track.energy ?? 0.5) * 100)}
            </p>
            <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-line">
              <div
                className="h-full bg-acid"
                style={{ width: `${Math.min(100, (pos / dur) * 100)}%` }}
              />
            </div>
          </div>
          <button
            type="button"
            className="h-10 self-center rounded-full bg-surface px-4 font-semibold hover:bg-line"
            onClick={() => conn?.send("console.command", { cmd: "track.skip", args: {} })}
          >
            Suivant
          </button>
        </div>
      ) : (
        <p className="text-muted">
          Aucun titre en cours : la musique démarre dès le premier invité.
        </p>
      )}
      {next && (
        <p className="mt-3 truncate text-sm">
          <span className="text-muted">À suivre :</span> <strong>{next.title}</strong> —{" "}
          {next.artist}
          {reason && <span className="text-muted"> · {reason}</span>}
        </p>
      )}
    </Panel>
  );
}
