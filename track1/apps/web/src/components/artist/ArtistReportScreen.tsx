"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Signature } from "@/components/ui/primitives";
import { brand } from "@/design/tokens";

interface TrackReport {
  track: {
    id: number;
    title: string;
    artist: string;
    cover?: string | null;
    bpm: number;
    energy: number;
    releaseYear?: number | null;
  };
  avgUnisson: number;
  peakUnisson: number;
  vetos: number;
  liveSamples: number;
  timeline: { t: number; u: number; voice: number }[];
}

export function ArtistReportScreen({ trackId }: { trackId: string }) {
  const [report, setReport] = useState<TrackReport | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    fetch(`/api/tracks/${encodeURIComponent(trackId)}/report`)
      .then(async (res) => {
        if (!res.ok) throw new Error("Titre introuvable dans le catalogue Deezy.");
        return (await res.json()) as TrackReport;
      })
      .then((d) => {
        if (active) setReport(d);
      })
      .catch((err: unknown) => {
        if (active) setError(err instanceof Error ? err.message : "Erreur de chargement");
      });
    return () => {
      active = false;
    };
  }, [trackId]);

  if (error) {
    return (
      <main className="theme-day grid min-h-dvh place-items-center bg-[#FAF9F7] p-6 text-[#121016]">
        <div className="space-y-4 text-center">
          <h1 className="font-display text-3xl font-black">Rapport Artiste</h1>
          <p className="text-sm text-[#6B6578]">{error}</p>
          <Link
            href="/"
            className="inline-flex rounded-full px-5 py-2.5 text-sm font-bold text-white"
            style={{ background: brand.purple }}
          >
            Retour à l&apos;accueil
          </Link>
        </div>
      </main>
    );
  }

  if (!report) {
    return (
      <main className="theme-day grid min-h-dvh place-items-center bg-[#FAF9F7] p-6 text-[#121016]">
        <p className="font-display text-lg font-bold">Chargement du rapport artiste…</p>
      </main>
    );
  }

  const pts = report.timeline;
  const poly =
    pts.length > 1
      ? pts
          .map((p, i) => {
            const x = (i / (pts.length - 1)) * 600;
            const y = 140 - (Math.min(100, Math.max(0, p.u)) / 100) * 120;
            return `${x.toFixed(1)},${y.toFixed(1)}`;
          })
          .join(" ")
      : "0,100 600,60";

  return (
    <main className="theme-day min-h-dvh bg-[#FAF9F7] px-4 py-10 text-[#121016] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-black/10 pb-6">
          <div className="flex items-center gap-4">
            {report.track.cover && (
              <img
                src={report.track.cover}
                alt={report.track.title}
                className="h-20 w-20 rounded-2xl object-cover shadow-md"
              />
            )}
            <div>
              <p
                className="text-xs font-extrabold tracking-[0.16em] uppercase"
                style={{ color: brand.purple }}
              >
                Rapport Artiste · Synchronie en soirée
              </p>
              <h1 className="font-display text-3xl font-black sm:text-4xl">{report.track.title}</h1>
              <p className="text-base font-semibold text-[#5A5566]">
                {report.track.artist}
                {report.track.releaseYear ? ` · ${report.track.releaseYear}` : ""} ·{" "}
                {report.track.bpm} BPM
              </p>
            </div>
          </div>
          <Link
            href="/"
            className="rounded-full border border-black/15 px-4 py-2 text-xs font-bold uppercase hover:bg-black/5"
          >
            Accueil
          </Link>
        </header>

        <section className="grid gap-4 sm:grid-cols-3">
          <div className="rounded-2xl border border-black/10 bg-white p-5">
            <p className="text-xs font-bold tracking-wider text-[#6B6578] uppercase">
              Ambiance moyenne
            </p>
            <p
              className="font-display mt-1 text-4xl font-black tabular-nums"
              style={{ color: brand.purple }}
            >
              {report.avgUnisson}
              <span className="text-lg text-[#6B6578]">/100</span>
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5">
            <p className="text-xs font-bold tracking-wider text-[#6B6578] uppercase">
              Pic d&apos;ambiance
            </p>
            <p className="font-display mt-1 text-4xl font-black tabular-nums">
              {report.peakUnisson}
              <span className="text-lg text-[#6B6578]">/100</span>
            </p>
          </div>
          <div className="rounded-2xl border border-black/10 bg-white p-5">
            <p className="text-xs font-bold tracking-wider text-[#6B6578] uppercase">
              Vetos enregistrés
            </p>
            <p className="font-display mt-1 text-4xl font-black tabular-nums">{report.vetos}</p>
          </div>
        </section>

        <section className="rounded-3xl border border-black/10 bg-white p-6">
          <h2 className="font-display text-xl font-black">Courbe d&apos;ambiance sur le titre</h2>
          <p className="mt-1 text-xs text-[#6B6578]">
            {report.liveSamples > 0
              ? `${report.liveSamples} mesures temps réel agrégées.`
              : "Estimation basée sur l'analyse audio (aucune écoute live enregistrée dans cette session)."}
          </p>
          <svg
            viewBox="0 0 600 150"
            className="mt-4 h-40 w-full overflow-visible"
            role="img"
            aria-label="Courbe d'ambiance"
          >
            <polyline
              fill="none"
              stroke={brand.purple}
              strokeWidth="4"
              strokeLinecap="round"
              strokeLinejoin="round"
              points={poly}
            />
          </svg>
        </section>

        <footer className="pb-6 text-center">
          <Signature light />
        </footer>
      </div>
    </main>
  );
}
