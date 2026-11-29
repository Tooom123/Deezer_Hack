"use client";

import { useCallback, useEffect, useState } from "react";
import { memoriesApi, type PhotoTarget } from "@/lib/memories";
import { CameraNotch } from "./CameraNotch";
import { MomentViewer } from "./MomentViewer";
import { EmptyState } from "./parts";
import { Portal } from "./Portal";
import { FilePick } from "./FilePick";
import { CameraIcon } from "./icons";
import { PhotoComposer, SpaceGrid, type SpaceEditor } from "./Space";
import { StickerSheet } from "./StickerSheet";
import type { NowPlaying, Person, SpaceCard, TrackRef } from "./types";

const VIEWER_HALO =
  "radial-gradient(120% 78% at 68% 6%, rgba(78,1,147,0.62) 0%, rgba(30,0,57,0.62) 44%, rgba(15,13,19,0) 84%)";

/**
 * L'onglet SPACE d'un profil ou d'une soirée : la grille de cartes, la barre « + »,
 * l'aperçu d'une nouvelle photo, et la vue d'un moment en plein écran.
 */
export function SpaceSection({
  editor,
  me,
  canAdd,
  target,
  nightId,
  people,
  tracks,
  playing,
  empty,
  onUpdate,
  onAdded,
  notify,
}: {
  editor: SpaceEditor;
  me: string | null;
  /** propriétaire du profil ou participant de la soirée */
  canAdd: boolean;
  target: PhotoTarget | null;
  nightId: string | null;
  people: Person[];
  tracks: TrackRef[];
  playing: NowPlaying | null;
  empty: { title: string; body: string };
  onUpdate: (card: SpaceCard) => void;
  onAdded: (card: SpaceCard) => void;
  notify: (message: string) => void;
}) {
  const [cameraOpen, setCameraOpen] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const [viewer, setViewer] = useState<number | null>(null);
  const [stickers, setStickers] = useState(false);
  const cards = editor.cards;
  const viewing = viewer !== null && cards.length > 0;

  useEffect(() => {
    if (!viewing) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prev;
    };
  }, [viewing]);

  const upload = useCallback(
    (photo: Blob, caption: string) =>
      target
        ? memoriesApi.uploadPhoto(target, photo, caption)
        : Promise.reject(new Error("Profil indisponible. Recharge la page.")),
    [target],
  );

  const addWord = async (text: string) => {
    if (!me) return;
    try {
      onAdded(await memoriesApi.addCard({ deezyId: me, kind: "quote", nightId, text }));
      notify("Mot ajouté au Space");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Ajout impossible");
    }
  };

  return (
    <>
      {cards.length === 0 ? (
        <EmptyState title={empty.title} body={empty.body} />
      ) : (
        <div className={canAdd ? "pb-24" : "pb-4"}>
          <SpaceGrid
            cards={cards}
            editor={null}
            onOpen={setViewer}
            onSticker={() => setStickers(true)}
          />
        </div>
      )}

      {canAdd && target && (
        <Portal>
          <AddBar onCamera={() => setCameraOpen(true)} onPhoto={setFile} />
          {cameraOpen && (
            <CameraNotch
              onClose={() => setCameraOpen(false)}
              onSave={async (photo) => {
                const card = await upload(photo, "");
                setCameraOpen(false);
                onAdded(card);
                notify("Photo ajoutée au Space");
              }}
            />
          )}
        </Portal>
      )}

      {viewing && (
        <Portal>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Moments du Space"
            className="theme-night fixed inset-0 z-50 mx-auto flex max-w-md flex-col overflow-hidden bg-bg px-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-text"
          >
            <div
              aria-hidden
              className="pointer-events-none absolute inset-0"
              style={{ background: VIEWER_HALO }}
            />
            <MomentViewer
              cards={cards}
              initialIndex={viewer ?? 0}
              me={me}
              onUpdate={onUpdate}
              onClose={() => setViewer(null)}
              people={people}
              tracks={tracks}
              onPhoto={canAdd && target ? (picked) => setFile(picked) : undefined}
              onText={canAdd ? (text) => void addWord(text) : undefined}
            />
          </div>
        </Portal>
      )}

      {file && (
        <PhotoComposer
          file={file}
          context={playing?.live ? { title: playing.title, artist: playing.artist } : null}
          upload={upload}
          onCancel={() => setFile(null)}
          onDone={(card) => {
            setFile(null);
            onAdded(card);
            notify("Photo ajoutée au Space");
          }}
        />
      )}

      <StickerSheet
        open={stickers}
        onClose={() => setStickers(false)}
        title="Coller un sticker sur la carte"
        people={people}
        tracks={tracks}
        onPick={(value) => {
          editor.setSticker(value);
          setStickers(false);
        }}
      />
    </>
  );
}

/**
 * Barre du bas du Space : deux gestes, nommés en clair (plus de mode « Modifier », de pastille
 * de couleur ni de bouton « Enregistrer », qu'on ne comprenait pas).
 */
function AddBar({ onCamera, onPhoto }: { onCamera: () => void; onPhoto: (file: File) => void }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.75rem)] z-[35] mx-auto max-w-md px-4">
      <div className="pointer-events-auto flex gap-2 rounded-full bg-[#3B3941]/85 p-1.5 backdrop-blur-xl">
        <button
          type="button"
          onClick={onCamera}
          aria-haspopup="dialog"
          className="flex h-12 flex-1 items-center justify-center gap-2 rounded-full bg-white text-sm font-bold text-black transition-transform duration-quick active:scale-[0.98]"
        >
          <CameraIcon size={18} />
          Prendre une photo
        </button>
        <FilePick
          onPick={onPhoto}
          label="Choisir une photo dans la galerie"
          className="flex h-12 items-center justify-center rounded-full px-5 text-sm font-bold text-white transition-colors duration-quick hover:bg-white/10"
        >
          Galerie
        </FilePick>
      </div>
    </div>
  );
}
