"use client";

import { useEffect, useMemo, useState } from "react";
import { ConnectionGate, LiveBadge } from "@/components/ui/ConnectionState";
import { guestStorage } from "@/lib/guestStorage";
import { useConnection } from "@/lib/useConnection";
import { guestSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { StepDeezy, StepIntent, StepName, StepSensors } from "./Onboarding";
import { RemoteLive } from "./RemoteLive";
import { StepTastes } from "./StepTastes";
import { RemoteFrame, StepTitle } from "./ui";
import { PartyOverSheet } from "@/components/deezer/PartyOverSheet";
import { StepSwap } from "@/components/ui/motion";

type Step = "name" | "intent" | "tastes" | "deezy" | "sensors" | "live";

export function RemoteScreen({ code }: { code: string }) {
  // Lecture du stockage local après le montage (pas de SSR) : même invité après rechargement.
  const [boot, setBoot] = useState<{
    guestId: string | null;
    name: string;
    deezyId: string | null;
  } | null>(null);
  useEffect(() => {
    const p = guestStorage.profile();
    setBoot({
      guestId: guestStorage.guestId(code),
      name: p?.name ?? "",
      deezyId: p?.deezyId ?? null,
    });
  }, [code]);

  const conn = useConnection(code, "guest", {
    enabled: boot !== null,
    guestId: boot?.guestId,
    hello: { name: boot?.name ?? "", deezyId: boot?.deezyId ?? undefined },
  });

  useEffect(() => {
    guestSensors.bind(conn);
  }, [conn]);

  // Télécommande installable (manifest + service worker minimal).
  useEffect(() => {
    if ("serviceWorker" in navigator && window.isSecureContext) {
      navigator.serviceWorker.register("/sw.js").catch(() => {});
    }
  }, []);

  return (
    <ConnectionGate code={code}>
      <LiveBadge />
      <RemoteFlow code={code} initialName={boot?.name ?? ""} />
      <PartyOverSheet code={code} name={boot?.name ?? ""} />
    </ConnectionGate>
  );
}

function RemoteFlow({ code, initialName }: { code: string; initialName: string }) {
  const conn = usePartyStore((s) => s.conn);
  const guestId = usePartyStore((s) => s.guestId);
  const guest = usePartyStore((s) => (guestId ? s.guests[guestId] : undefined));
  const [step, setStepRaw] = useState<Step | null>(null);
  // sens du glissement entre étapes : 1 pour avancer, -1 pour revenir
  const [dir, setDir] = useState<1 | -1>(1);
  const setStep = (next: Step, d: 1 | -1 = 1) => {
    setDir(d);
    setStepRaw(next);
  };

  useEffect(() => {
    if (guestId) guestStorage.setGuestId(code, guestId);
  }, [code, guestId]);

  // Étape initiale : un invité déjà accueilli (rechargement, retour) reprend sur la piste.
  const initial = useMemo<Step>(() => {
    if (!guest) return "name";
    // retour de la connexion Deezer : on reprend à l'étape des goûts
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).has("deezer"))
      return "tastes";
    if (guest.onboarded && guest.deezy) return "live";
    if (guest.onboarded || guest.liked?.length) return guest.deezy?.character ? "sensors" : "deezy";
    return "name";
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guest?.id]);
  const current = step ?? initial;
  const onboarded = Boolean(guest?.onboarded && guest.deezy);

  useEffect(() => {
    if (guest?.deezyId) {
      const prev = guestStorage.profile();
      guestStorage.setProfile({
        ...prev,
        deezyId: guest.deezyId,
        name: guest.name,
        shape: guest.deezy?.shape,
        primary: guest.deezy?.primary,
        character: guest.deezy?.character ?? undefined,
      });
    }
  }, [
    guest?.deezyId,
    guest?.name,
    guest?.deezy?.shape,
    guest?.deezy?.primary,
    guest?.deezy?.character,
  ]);

  const party = usePartyStore((s) => s.party);
  if (!conn) return null;

  // la soirée s'ouvre quand elle a un nom (saisi sur la TV) : en attendant, on patiente
  if (party && !party.title && current === "name" && !onboarded)
    return <WaitingForName code={code} />;

  const renderStep = () => {
    switch (current) {
      case "name":
        return (
          <StepName
            code={code}
            initial={guest?.name && guest.name !== "Invité" ? guest.name : initialName}
            onDone={(name) => {
              conn.send("deezy.update", { name });
              setStep(guest?.onboarded ? "sensors" : "intent");
            }}
          />
        );
      case "intent":
        return (
          <StepIntent
            code={code}
            onBack={() => setStep("name", -1)}
            onDone={(intent) => {
              if (intent) conn.send("deezy.update", { intent });
              setStep("tastes");
            }}
          />
        );
      case "tastes":
        return (
          <StepTastes
            code={code}
            step={3}
            total={5}
            onBack={() => setStep("intent", -1)}
            onDone={(liked) => {
              // Goûts de l'invité (recherche ou import) ; liste vide : le serveur prend les favoris du compte
              conn.send("taste.submit", {
                liked: liked.map((a) => ({ id: a.id, name: a.name, picture: a.picture })),
                hated: null,
              });
              setStep("deezy");
            }}
          />
        );
      case "deezy":
        return (
          <StepDeezy
            code={code}
            guest={guest}
            onBack={() => setStep(onboarded ? "live" : "tastes", -1)}
            onDone={(character) => {
              conn.send("deezy.update", { character });
              setStep("sensors");
            }}
          />
        );
      case "sensors":
        return (
          <StepSensors
            code={code}
            onBack={() => setStep(onboarded ? "live" : "deezy", -1)}
            onDone={() => setStep("live")}
          />
        );
      case "live":
        return (
          <RemoteLive
            code={code}
            onEdit={() => setStep("deezy", -1)}
            onSensors={() => setStep("sensors", -1)}
          />
        );
    }
  };

  return (
    <StepSwap id={current} dir={dir}>
      {renderStep()}
    </StepSwap>
  );
}

/** La TV n'a pas encore nommé la soirée : l'invité attend, l'écran change tout seul. */
function WaitingForName({ code }: { code: string }) {
  return (
    <RemoteFrame code={code}>
      <div className="flex flex-1 flex-col items-center justify-center text-center">
        <span aria-hidden className="beat-oval mb-6 inline-block h-16 w-9 bg-purple" />
        <StepTitle>La soirée ouvre dans un instant</StepTitle>
        <p className="mt-3 max-w-xs text-muted">
          L&apos;hôte lui donne un nom sur la TV. Cet écran s&apos;ouvre tout seul.
        </p>
      </div>
    </RemoteFrame>
  );
}
