"use client";

import { motion } from "framer-motion";
import { useCallback, useEffect, useState } from "react";
import { FilePick } from "@/components/memories/FilePick";
import { useToast } from "@/components/memories/hooks";
import { CameraIcon } from "@/components/memories/icons";
import { Toast } from "@/components/memories/parts";
import { Portal } from "@/components/memories/Portal";
import { PhotoComposer } from "@/components/memories/Space";
import { memoriesApi } from "@/lib/memories";
import { countdown } from "@/lib/timeAgo";
import type { PhotoPrompt } from "@/protocol/messages";
import { guestSensors } from "@/store/sensors";
import { usePartyStore } from "@/store/party";
import { glassButton } from "./ui";

const GHOST = glassButton;

/**
 * Les souvenirs sur la Télécommande : le « moment photo » lancé par Deezy (compte à rebours
 * d'une minute), la photo libre, et l'accès au Space de la soirée. La photo se prend sans
 * quitter la page : les capteurs continuent de tourner.
 */
export function PhotoMoment({
  code,
  extra,
  bar = true,
}: {
  code: string;
  extra?: React.ReactNode;
  /** false : seulement le moment photo (la barre du téléphone remplace l'accès au Space) */
  bar?: boolean;
}) {
  const conn = usePartyStore((s) => s.conn);
  const guestId = usePartyStore((s) => s.guestId);
  const nightId = usePartyStore((s) => s.party?.nightId ?? null);
  const track = usePartyStore((s) => s.track);
  const replayId = usePartyStore((s) => s.lastReplayId);
  // Lu dans le store : connu même si la page s'ouvre (ou se reconnecte) après le lancement.
  const prompt = usePartyStore((s) => s.photoPrompt);
  const promptId = prompt?.id ?? null;
  const toast = useToast();
  const [handled, setHandled] = useState<string | null>(null);
  const [left, setLeft] = useState(0);
  const [shot, setShot] = useState<{ file: File; prompt: PhotoPrompt | null } | null>(null);

  useEffect(() => {
    if (!promptId) return;
    try {
      navigator.vibrate?.([30, 60, 30]);
    } catch {
      /* pas de vibreur */
    }
  }, [promptId]);

  useEffect(() => {
    if (!prompt || !conn) return;
    const tick = () => setLeft(prompt.deadlineTs - conn.clock.now());
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [prompt, conn]);

  const clock = useCallback(() => conn?.clock.now() ?? Date.now(), [conn]);
  const active = prompt !== null && handled !== prompt.id && left > 0;

  const pick = (file: File, forPrompt: PhotoPrompt | null) => {
    void guestSensors.enableWakeLock();
    setShot({ file, prompt: forPrompt });
  };

  if (!guestId) return null;

  return (
    <>
      {replayId && (
        <a
          href={`/night/${replayId}`}
          target="_blank"
          rel="noreferrer"
          className="rise-in mb-2 flex items-center justify-between gap-3 rounded-card bg-purple px-4 py-3 text-white"
        >
          <span className="min-w-0">
            <span className="block text-sm font-bold">Le bilan de la soirée est prêt</span>
            <span className="block truncate text-xs text-white/80">
              Titres, photos et Wrapped dans ton profil
            </span>
          </span>
          <span className="shrink-0 rounded-full bg-white px-3 py-1.5 text-xs font-bold text-black">
            Voir
          </span>
        </a>
      )}

      {bar && (
        <nav aria-label="La soirée" className="flex items-center gap-3 pb-1">
          <FilePick
            capture
            onPick={(file) => pick(file, active ? prompt : null)}
            label="Prendre une photo pour le Space de la soirée"
            className="grid h-14 w-14 shrink-0 place-items-center rounded-full bg-white text-black shadow-[0_8px_24px_-8px_rgb(0_0_0/0.6)] transition-transform duration-quick active:scale-90"
          >
            <CameraIcon size={24} />
          </FilePick>
          {nightId ? (
            <a
              href={`/night/${nightId}`}
              target="_blank"
              rel="noreferrer"
              className={`${GHOST} h-14 flex-1 rounded-full text-base`}
            >
              Space de la soirée
            </a>
          ) : (
            <span className={`${GHOST} h-14 flex-1 rounded-full text-base opacity-60`}>
              Space de la soirée
            </span>
          )}
          {extra}
        </nav>
      )}

      {active && prompt && !shot && (
        <Portal>
          <motion.div
            role="dialog"
            aria-label="Moment photo"
            className="theme-night fixed inset-x-0 bottom-0 z-40 mx-auto max-w-md px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] text-text"
            initial={{ y: "110%" }}
            animate={{ y: 0 }}
            transition={{ type: "spring", stiffness: 380, damping: 32 }}
          >
            <div className="rounded-beat bg-raised p-4 outline outline-1 outline-white/10">
              <div className="flex items-center justify-between gap-3">
                <p className="font-display text-2xl font-extrabold leading-none">Moment photo</p>
                <span
                  role="timer"
                  className="tabular rounded-full bg-acid px-3 py-1 text-sm font-bold text-black"
                >
                  {countdown(left)}
                </span>
              </div>
              <p className="mt-2 truncate text-sm text-muted">
                {prompt.trackTitle ? `Sur « ${prompt.trackTitle} »` : "Deezy immortalise la soirée"}
                {prompt.reason === "peak" && prompt.unisson != null
                  ? ` · Ambiance ${prompt.unisson}`
                  : ""}
              </p>
              <div className="mt-4 flex gap-2">
                <FilePick
                  capture
                  onPick={(file) => pick(file, prompt)}
                  label="Ouvrir l'appareil photo"
                  className="flex h-14 flex-1 items-center justify-center gap-2 rounded-full bg-white text-base font-bold text-black transition-transform duration-quick ease-out active:scale-[0.98]"
                >
                  <CameraIcon size={20} />
                  <span aria-hidden>Prendre la photo</span>
                </FilePick>
                <button
                  type="button"
                  onClick={() => setHandled(prompt.id)}
                  className="h-14 rounded-full px-4 text-sm font-semibold text-muted transition-colors duration-quick hover:text-text"
                >
                  Plus tard
                </button>
              </div>
            </div>
          </motion.div>
        </Portal>
      )}

      {shot && (
        <PhotoComposer
          file={shot.file}
          context={track ? { title: track.title, artist: track.artist } : null}
          deadlineTs={shot.prompt?.deadlineTs ?? null}
          clock={clock}
          upload={(photo, caption) =>
            memoriesApi.uploadPhoto(
              { kind: "party", code, guestId, promptId: shot.prompt?.id },
              photo,
              caption,
            )
          }
          onCancel={() => setShot(null)}
          onDone={() => {
            if (shot.prompt) setHandled(shot.prompt.id);
            setShot(null);
            toast.show("Photo ajoutée au Space de la soirée");
          }}
        />
      )}
      <Toast message={toast.message} />
    </>
  );
}
