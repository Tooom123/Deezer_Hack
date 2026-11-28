"use client";

import { useEffect, useMemo, useState } from "react";
import { ConnectionGate, LiveBadge } from "@/components/ui/ConnectionState";
import { guestStorage } from "@/lib/guestStorage";
import { useConnection } from "@/lib/useConnection";
import { guestSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { StepDeezy, StepName, StepSensors, StepTastes } from "./Onboarding";
import { RemoteLive } from "./RemoteLive";

type Step = "name" | "tastes" | "deezy" | "sensors" | "live";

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
    </ConnectionGate>
  );
}

function RemoteFlow({ code, initialName }: { code: string; initialName: string }) {
  const conn = usePartyStore((s) => s.conn);
  const guestId = usePartyStore((s) => s.guestId);
  const guest = usePartyStore((s) => (guestId ? s.guests[guestId] : undefined));
  const [step, setStep] = useState<Step | null>(null);

  useEffect(() => {
    if (guestId) guestStorage.setGuestId(code, guestId);
  }, [code, guestId]);

  // Étape initiale : un invité déjà accueilli (rechargement, retour) reprend sur la piste.
  const initial = useMemo<Step>(() => {
    if (!guest) return "name";
    if (guest.onboarded && guest.deezy) return "live";
    if (guest.onboarded || guest.liked?.length) return "deezy";
    return initialName ? "tastes" : "name";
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
      });
    }
  }, [guest?.deezyId, guest?.name, guest?.deezy?.shape, guest?.deezy?.primary]);

  if (!conn) return null;

  switch (current) {
    case "name":
      return (
        <StepName
          code={code}
          initial={guest?.name && guest.name !== "Invité" ? guest.name : initialName}
          onDone={(name) => {
            conn.send("deezy.update", { name });
            setStep("tastes");
          }}
        />
      );
    case "tastes":
      return (
        <StepTastes
          code={code}
          guest={guest}
          onBack={() => setStep("name")}
          onDone={(liked, hated) => {
            conn.send("taste.submit", { liked, hated });
            setStep("deezy");
          }}
        />
      );
    case "deezy":
      return (
        <StepDeezy
          code={code}
          guest={guest}
          onBack={() => setStep(onboarded ? "live" : "tastes")}
          onDone={(shape, primary) => {
            conn.send("deezy.update", { shape, primary });
            setStep("sensors");
          }}
        />
      );
    case "sensors":
      return (
        <StepSensors
          code={code}
          onBack={() => setStep(onboarded ? "live" : "deezy")}
          onDone={() => setStep("live")}
        />
      );
    case "live":
      return (
        <RemoteLive
          code={code}
          onEdit={() => setStep("deezy")}
          onSensors={() => setStep("sensors")}
        />
      );
  }
}
