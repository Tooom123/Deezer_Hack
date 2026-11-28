"use client";

import Link from "next/link";
import { usePartyStore } from "@/store/party";
import { Spinner } from "./primitives";

/** États de connexion partagés : connexion, reconnexion, soirée introuvable. */
export function ConnectionGate({ code, children }: { code: string; children: React.ReactNode }) {
  const status = usePartyStore((s) => s.status);
  const party = usePartyStore((s) => s.party);

  if (status === "no_party") {
    return (
      <main className="theme-night grid min-h-dvh place-items-center px-6 text-center">
        <div className="max-w-md">
          <p className="font-display text-sm font-bold uppercase tracking-[0.12em] text-orange">
            Soirée introuvable
          </p>
          <h1 className="mt-3 text-4xl font-extrabold">
            Le code « {code} » ne correspond à aucune soirée
          </h1>
          <p className="mt-4 text-muted">
            Vérifiez le code affiché sur la Scène, ou scannez de nouveau le QR code.
          </p>
          <Link
            href="/"
            className="mt-8 inline-flex h-14 items-center rounded-full bg-purple px-8 font-display font-bold"
          >
            Retour à l&apos;accueil
          </Link>
        </div>
      </main>
    );
  }
  if (!party) {
    return (
      <main className="theme-night grid min-h-dvh place-items-center">
        <div className="flex flex-col items-center gap-4 text-muted">
          <Spinner label="Connexion à la soirée" />
          <p>
            {status === "reconnecting"
              ? "Connexion perdue, on réessaie…"
              : `Connexion à la soirée ${code}…`}
          </p>
        </div>
      </main>
    );
  }
  return <>{children}</>;
}

/** Petit indicateur discret quand la liaison temps réel tombe en cours de route. */
export function LiveBadge() {
  const status = usePartyStore((s) => s.status);
  if (status === "open") return null;
  return (
    <div
      role="status"
      className="fixed left-1/2 top-3 z-50 -translate-x-1/2 rounded-full bg-orange px-4 py-2 text-sm font-bold text-black"
    >
      {status === "reconnecting" ? "Liaison perdue — reconnexion…" : "Connexion…"}
    </div>
  );
}
