"use client";

import { useCallback, useEffect, useState } from "react";
import { memoriesApi, type PhotoTarget } from "@/lib/memories";
import { CameraNotch } from "./CameraNotch";
import { MomentViewer } from "./MomentViewer";
import { EmptyState } from "./parts";
import { Portal } from "./Portal";
import { EditorBar, PhotoComposer, SpaceGrid, type SpaceEditor } from "./Space";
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
            editor={canAdd ? editor : null}
            onOpen={setViewer}
            onSticker={() => setStickers(true)}
          />
        </div>
      )}

      {canAdd && target && (
        <Portal>
          <EditorBar editor={editor} onCamera={() => setCameraOpen(true)} onPhoto={setFile} />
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
