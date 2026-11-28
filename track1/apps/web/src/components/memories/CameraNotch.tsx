"use client";

import { useEffect, useRef, useState } from "react";
import { captureFrame, compressPhoto } from "@/lib/photo";
import { FilePick } from "./FilePick";
import { CloseIcon } from "./icons";

function stopCamera(stream: MediaStream | null) {
  stream?.getTracks().forEach((track) => track.stop());
}

export function CameraNotch({
  onClose,
  onSave,
}: {
  onClose: () => void;
  onSave: (photo: Blob) => Promise<void>;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const captured = useRef<Blob | null>(null);
  const [ready, setReady] = useState(false);
  const [cameraError, setCameraError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const panel = dialog.current!;
    const preview = video.current!;
    let cancelled = false;
    panel.showModal();

    async function start() {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          setCameraError("Aperçu caméra indisponible dans ce navigateur.");
          return;
        }
        const feed = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: "environment" }, width: { ideal: 1600 } },
          audio: false,
        });
        if (cancelled) {
          stopCamera(feed);
          return;
        }
        stream.current = feed;
        preview.srcObject = feed;
        feed.getVideoTracks()[0]?.addEventListener(
          "ended",
          () => {
            if (!cancelled) setCameraError("Caméra déconnectée.");
          },
          { once: true },
        );
        await preview.play();
      } catch (err) {
        if (cancelled) return;
        stopCamera(stream.current);
        setCameraError(
          err instanceof DOMException && err.name === "NotAllowedError"
            ? "Accès à la caméra refusé."
            : "Caméra indisponible.",
        );
      }
    }
    void start();
    return () => {
      cancelled = true;
      stopCamera(stream.current);
      stream.current = null;
      preview.srcObject = null;
      panel.close();
    };
  }, []);

  async function save(file?: File) {
    if (busy) return;
    setBusy(true);
    setSaveError("");
    try {
      const photo =
        captured.current ?? (file ? await compressPhoto(file) : await captureFrame(video.current!));
      captured.current = photo;
      stopCamera(stream.current);
      await onSave(photo);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : "Envoi impossible.");
    } finally {
      setBusy(false);
    }
  }

  const message = busy ? "Envoi…" : saveError || cameraError || (!ready && "Ouverture…");
  return (
    <dialog
      ref={dialog}
      aria-label="Appareil photo du Space"
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget && !busy) onClose();
      }}
      className="fixed inset-x-0 top-auto bottom-[calc(7.5rem+env(safe-area-inset-bottom))] mx-auto mb-0 w-[min(13rem,85vw,58dvh)] overflow-hidden rounded-[28px] border border-white/20 bg-[#18161c] p-0 text-white shadow-2xl backdrop:bg-transparent motion-safe:open:animate-[rise-in_180ms_ease-out]"
    >
      <div className="relative aspect-square">
        <video
          ref={video}
          muted
          playsInline
          autoPlay
          onLoadedData={() => setReady(true)}
          className="absolute inset-0 h-full w-full object-cover"
        />
        {message && (
          <div
            role="status"
            className="absolute inset-0 grid place-content-center gap-2 bg-[#18161c] px-4 text-center text-xs"
          >
            <span>{message}</span>
            {!busy && saveError && (
              <button
                type="button"
                className="rounded-full bg-white/15 px-3 py-2 font-semibold"
                onClick={() => (captured.current ? void save() : setSaveError(""))}
              >
                Réessayer
              </button>
            )}
            {!busy && !saveError && cameraError && (
              <FilePick
                capture
                label="Utiliser l’appareil photo du téléphone"
                onPick={(file) => void save(file)}
                className="rounded-full bg-white/15 px-3 py-2 font-semibold"
              >
                Ouvrir l’appareil photo
              </FilePick>
            )}
          </div>
        )}
        <button
          type="button"
          aria-label="Fermer l’appareil photo"
          disabled={busy}
          onClick={onClose}
          className="absolute right-1 top-1 grid h-10 w-10 place-items-center rounded-full text-white disabled:invisible"
        >
          <span className="grid h-7 w-7 place-items-center rounded-full bg-black/55">
            <CloseIcon size={16} />
          </span>
        </button>
        {!message && (
          <button
            type="button"
            aria-label="Prendre et ajouter la photo"
            onClick={() => void save()}
            className="absolute bottom-2 left-1/2 grid h-12 w-12 -translate-x-1/2 place-items-center rounded-full border-2 border-white bg-black/25 shadow-md active:scale-95"
          >
            <span className="h-9 w-9 rounded-full bg-white" />
          </button>
        )}
      </div>
    </dialog>
  );
}
