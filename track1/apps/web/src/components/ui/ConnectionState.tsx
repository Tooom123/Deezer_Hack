"use client";

import { usePartyStore } from "@/store/party";
import { LinkButton, Spinner } from "./primitives";

/** États de connexion partagés : connexion, reconnexion, soirée introuvable. */
export function ConnectionGate({ code, children }: { code: string; children: React.ReactNode }) {
  const status = usePartyStore((s) => s.status);
  const party = usePartyStore((s) => s.party);

  if (status === "no_party") {
    return (
      <main className="theme-night grid min-h-dvh place-items-center px-4 text-center">
        <div className="max-w-sm">
          <h1 className="text-4xl font-extrabold leading-none">Soirée introuvable</h1>
          <p className="mt-4 text-muted">
            Le code « {code} » ne correspond à aucune soirée. Vérifiez le code affiché sur la Scène,
            ou scannez de nouveau le QR code.
          </p>
          <LinkButton href="/" size="lg" className="mt-8">
            Retour à l&apos;accueil
          </LinkButton>
        </div>
      </main>
    );
  }
  if (!party) {
    return (
      <main className="theme-night grid min-h-dvh place-items-center">
        <div className="flex flex-col items-center gap-4 text-muted">
          <span className="text-accent-text">
            <Spinner label="Connexion à la soirée" />
          </span>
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
