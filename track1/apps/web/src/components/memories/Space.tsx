"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useState } from "react";
import { brand, tertiary } from "@/design/tokens";
import { memoriesApi } from "@/lib/memories";
import { compressPhoto } from "@/lib/photo";
import { countdown } from "@/lib/timeAgo";
import { FilePick } from "./FilePick";
import { CloseIcon, NoteIcon, PencilIcon, PlusIcon } from "./icons";
import { cardColor, isLight, nextColor, typo } from "./logic";
import { StickerGlyph } from "./parts";
import { EASE_OUT, POP, TAP } from "./motion";
import { Portal } from "./Portal";
import type { SpaceCard } from "./types";

// ------------------------------------------------------------------ édition
interface Draft {
  colors: Record<string, string>;
  stickers: Record<string, string[]>;
  removed: string[];
}
const EMPTY: Draft = { colors: {}, stickers: {}, removed: [] };

export interface SpaceEditor {
  editing: boolean;
  saving: boolean;
  /** cartes telles qu'elles seront après « Enregistrer » */
  cards: SpaceCard[];
  selected: SpaceCard | null;
  canEdit: (card: SpaceCard) => boolean;
  start: () => void;
  select: (id: string | null) => void;
  cycleColor: () => void;
  setSticker: (value: string) => void;
  remove: (id: string) => void;
  /** Applique le brouillon. Renvoie `false` si une modification n'a pas pu être enregistrée. */
  save: () => Promise<boolean>;
}

/**
 * Mode édition du Space : couleur, sticker et retrait de ses propres cartes sont gardés
 * en brouillon, puis envoyés d'un coup par « Enregistrer ».
 */
export function useSpaceEditor(
  source: SpaceCard[],
  me: string | null,
  onSaved: () => Promise<void> | void,
): SpaceEditor {
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY);

  const cards = useMemo(
    () =>
      source
        .filter((c) => !draft.removed.includes(c.id))
        .map((c) => ({
          ...c,
          color: draft.colors[c.id] ?? c.color,
          stickers: draft.stickers[c.id] ?? c.stickers,
        })),
    [source, draft],
  );
  const selected = cards.find((c) => c.id === selectedId) ?? null;
  const canEdit = useCallback((card: SpaceCard) => Boolean(me) && card.authorId === me, [me]);

  const cycleColor = () => {
    if (!selected || selected.kind === "photo" || !canEdit(selected)) return;
    const next = nextColor(cardColor(selected));
    setDraft((d) => ({ ...d, colors: { ...d.colors, [selected.id]: next } }));
  };

  const setSticker = (value: string) => {
    if (!selected || !canEdit(selected)) return;
    const next = selected.stickers[0] === value ? [] : [value];
    setDraft((d) => ({ ...d, stickers: { ...d.stickers, [selected.id]: next } }));
  };

  const remove = (id: string) => {
    setDraft((d) => ({ ...d, removed: [...d.removed, id] }));
    setSelectedId((cur) => (cur === id ? null : cur));
  };

  const save = async () => {
    if (!me) return false;
    setSaving(true);
    const jobs: Promise<unknown>[] = draft.removed.map((id) => memoriesApi.deleteCard(id, me));
    const touched = new Set([...Object.keys(draft.colors), ...Object.keys(draft.stickers)]);
    for (const id of touched) {
      if (draft.removed.includes(id)) continue;
      const color = draft.colors[id];
      const stickers = draft.stickers[id];
      jobs.push(
        memoriesApi.patchCard(id, me, {
          ...(color ? { color } : {}),
          ...(stickers ? { stickers } : {}),
        }),
      );
    }
    const results = await Promise.allSettled(jobs);
    await onSaved();
    setDraft(EMPTY);
    setSelectedId(null);
    setEditing(false);
    setSaving(false);
    return results.every((r) => r.status === "fulfilled");
  };

  return {
    editing,
    saving,
    cards,
    selected,
    canEdit,
    start: () => setEditing(true),
    select: setSelectedId,
    cycleColor,
    setSticker,
    remove,
    save,
  };
}

// -------------------------------------------------------------------- grille
function cardLabel(card: SpaceCard): string {
  if (card.kind === "photo")
    return `Photo de ${card.authorName}${card.caption ? ` : ${card.caption}` : ""}`;
  if (card.kind === "track" && card.track) return `${card.track.title}, ${card.track.artist}`;
  return `Mot de ${card.authorName} : ${card.text ?? ""}`;
}

/** Le visuel d'une carte du Space (photo, titre épinglé ou mot). */
export function CardFace({ card }: { card: SpaceCard }) {
  const sticker = card.stickers[0];
  const stuck = sticker ? (
    <span className="absolute right-3 top-3">
      <StickerGlyph value={sticker} size={28} />
    </span>
  ) : null;

  if (card.kind === "photo" && card.photoUrl) {
    const foot = card.track?.title ?? card.authorName;
    return (
      <>
        <img
          src={card.photoUrl}
          alt=""
          loading="lazy"
          decoding="async"
          draggable={false}
          className="absolute inset-0 h-full w-full bg-surface object-cover"
        />
        <span
          aria-hidden
          className="absolute inset-x-0 bottom-0 h-3/5 bg-gradient-to-t from-black/80 to-transparent"
        />
        {card.late && (
          <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2 py-0.5 text-[10px] font-bold text-orange backdrop-blur-sm">
            En retard
          </span>
        )}
        <span className="absolute inset-x-3.5 bottom-3 text-white">
          {card.caption && (
            <span className="line-clamp-3 block text-[15px] font-bold leading-[1.15]">
              {typo(card.caption)}
            </span>
          )}
          <span className="mt-1 block truncate text-[9px] font-semibold uppercase tracking-[0.08em] text-white/70">
            {foot}
          </span>
        </span>
        {stuck}
      </>
    );
  }

  const background = cardColor(card);
  const color = isLight(background) ? brand.black : brand.white;

  if (card.kind === "track" && card.track) {
    const cover = card.track.coverProxy || card.track.cover;
    return (
      <span
        className="absolute inset-0 flex flex-col justify-between p-3.5"
        style={{ background, color }}
      >
        <span className="block h-14 w-14 overflow-hidden rounded-[14px] bg-black/20">
          {cover && (
            <img
              src={cover}
              alt=""
              loading="lazy"
              decoding="async"
              draggable={false}
              className="h-full w-full object-cover"
            />
          )}
        </span>
        <span className="min-w-0">
          <span className="block truncate text-[15px] font-semibold leading-tight">
            {card.track.title}
          </span>
          <span className="block truncate text-[11px] opacity-70">{card.track.artist}</span>
        </span>
        {stuck}
      </span>
    );
  }

  return (
    <span
      className="absolute inset-0 flex flex-col justify-end p-3.5"
      style={{ background, color }}
    >
      <span className="line-clamp-5 font-display text-[19px] font-extrabold leading-[1.05]">
        {typo(card.text ?? "")}
      </span>
      <span className="mt-1.5 block truncate text-[9px] font-semibold uppercase tracking-[0.08em] opacity-70">
        {card.authorName}
      </span>
      {stuck}
    </span>
  );
}

export function SpaceGrid({
  cards,
  editor,
  onOpen,
  onSticker,
}: {
  cards: SpaceCard[];
  editor: SpaceEditor | null;
  onOpen: (index: number) => void;
  onSticker: () => void;
}) {
  const editing = editor?.editing ?? false;
  return (
    <ul className="relative mt-4 grid grid-cols-2 gap-2">
      <AnimatePresence mode="popLayout">
        {cards.map((card, index) => {
          const editable = editing && Boolean(editor?.canEdit(card));
          const selected = editing && editor?.selected?.id === card.id;
          // En mode édition, les cartes modifiables frémissent ; celle qu'on tient se pose.
          const wiggle = editable && !selected;
          const delay = Math.min(index, 8) * 0.045;
          return (
            <motion.li
              key={card.id}
              layout="position"
              className="relative"
              initial={{ opacity: 0, scale: 0.9, y: 18 }}
              animate={{
                opacity: 1,
                scale: selected ? 1.03 : 1,
                y: 0,
                rotate: wiggle ? [-0.9, 0.9, -0.9] : 0,
              }}
              exit={{ opacity: 0, scale: 0.6, transition: { duration: 0.2 } }}
              whileTap={{ scale: 0.97 }}
              transition={{
                opacity: { duration: 0.34, ease: EASE_OUT, delay },
                y: { duration: 0.4, ease: EASE_OUT, delay },
                scale: TAP,
                rotate: wiggle
                  ? {
                      duration: 0.36,
                      repeat: Infinity,
                      ease: "easeInOut",
                      delay: (index % 3) * 0.07,
                    }
                  : { duration: 0.15 },
                layout: { duration: 0.32, ease: EASE_OUT },
              }}
            >
              <button
                type="button"
                aria-label={cardLabel(card)}
                aria-pressed={editing ? selected : undefined}
                disabled={editing && !editable}
                onClick={() => {
                  if (!editing) onOpen(index);
                  else editor?.select(selected ? null : card.id);
                }}
                className={`relative block aspect-[1/1.02] w-full overflow-hidden rounded-[28px] bg-surface text-left transition-opacity duration-base ease-out disabled:opacity-35 ${
                  selected ? "outline outline-2 outline-offset-2 outline-white" : ""
                }`}
              >
                <CardFace card={card} />
              </button>
              <AnimatePresence>
                {editable && (
                  <motion.button
                    key="remove"
                    type="button"
                    aria-label="Retirer cette carte"
                    onClick={() => editor?.remove(card.id)}
                    className="absolute -right-1 -top-1 z-10 grid h-8 w-8 place-items-center rounded-full bg-white text-black"
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    whileTap={{ scale: 0.8 }}
                    transition={POP}
                  >
                    <CloseIcon size={16} />
                  </motion.button>
                )}
                {selected && (
                  <motion.button
                    key="sticker"
                    type="button"
                    onClick={onSticker}
                    className="absolute -left-1 -top-1 z-10 flex h-8 items-center gap-1 rounded-full bg-white pl-2 pr-3 text-xs font-bold text-black"
                    initial={{ scale: 0, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    exit={{ scale: 0, opacity: 0 }}
                    whileTap={{ scale: 0.9 }}
                    transition={POP}
                  >
                    <span aria-hidden className="text-base leading-none">
                      {card.stickers[0] && !card.stickers[0].includes(":")
                        ? card.stickers[0]
                        : "🙂"}
                    </span>
                    Sticker
                  </motion.button>
                )}
              </AnimatePresence>
            </motion.li>
          );
        })}
      </AnimatePresence>
    </ul>
  );
}

// ----------------------------------------------------------- barre flottante
const GALLERY_RING = `conic-gradient(${brand.purple}, ${tertiary.pink}, ${brand.orange}, ${brand.acid}, ${brand.teal}, ${tertiary.blue}, ${brand.purple})`;

/**
 * Barre du Space, dans la zone du pouce : « + » prend une photo, la pastille ouvre la galerie.
 * En mode édition : pastille de couleur à gauche, « Enregistrer » à droite.
 */
export function EditorBar({
  editor,
  onCamera,
  onPhoto,
}: {
  editor: SpaceEditor;
  onCamera: () => void;
  onPhoto: (file: File) => void;
}) {
  const card = editor.selected;
  const colorable = editor.editing && card !== null && card.kind !== "photo";
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.5rem+env(safe-area-inset-bottom)+0.75rem)] z-[35] mx-auto max-w-md px-4">
      <motion.div
        className="pointer-events-auto relative flex h-14 items-center gap-2.5 rounded-full bg-[#3B3941]/85 px-3 backdrop-blur-xl"
        initial={{ y: 96, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: "spring", stiffness: 320, damping: 30, delay: 0.15 }}
      >
        {editor.editing ? (
          <button
            type="button"
            aria-label="Changer la couleur de la carte sélectionnée"
            disabled={!colorable}
            onClick={editor.cycleColor}
            className="h-8 w-8 shrink-0 rounded-full border-2 border-white/80 transition-transform duration-quick enabled:active:scale-90 disabled:border-white/30"
            style={{ background: colorable && card ? cardColor(card) : "#8E8B93" }}
          />
        ) : (
          <button
            type="button"
            onClick={editor.start}
            className="flex h-9 items-center gap-1.5 rounded-full px-2.5 text-sm font-semibold text-white transition-colors duration-quick hover:bg-white/10"
          >
            <PencilIcon size={16} />
            Modifier
          </button>
        )}
        <span className="flex-1" />
        <button
          type="button"
          onClick={onCamera}
          aria-haspopup="dialog"
          aria-label="Prendre une photo pour le Space"
          className="absolute left-1/2 top-0 grid h-[52px] w-[52px] -translate-x-1/2 -translate-y-[38%] place-items-center rounded-full bg-white text-black transition-transform duration-quick ease-out active:scale-95"
        >
          <motion.span
            className="grid h-full w-full place-items-center"
            whileTap={{ rotate: 90, scale: 0.82 }}
            transition={TAP}
          >
            <PlusIcon size={24} />
          </motion.span>
        </button>
        <FilePick
          onPick={onPhoto}
          label="Choisir une photo dans la galerie"
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full transition-transform duration-quick active:scale-90"
          style={{ background: GALLERY_RING }}
        >
          <span aria-hidden className="block h-2.5 w-2.5 rounded-full bg-white" />
        </FilePick>
        {editor.editing && (
          <motion.button
            initial={{ opacity: 0, scale: 0.8, x: 10 }}
            animate={{ opacity: 1, scale: 1, x: 0 }}
            whileTap={{ scale: 0.92 }}
            transition={POP}
            type="button"
            onClick={() => void editor.save()}
            disabled={editor.saving}
            className="h-9 shrink-0 rounded-full bg-black px-4 text-sm font-bold text-white transition-transform duration-quick enabled:active:scale-95 disabled:opacity-60"
          >
            {editor.saving ? "Envoi…" : "Enregistrer"}
          </motion.button>
        )}
      </motion.div>
    </div>
  );
}

// ------------------------------------------------------------ nouvelle photo
/**
 * Aperçu d'une photo avant de l'ajouter au Space : le titre qui passe, un mot facultatif,
 * et le compte à rebours pendant un moment photo.
 */
export function PhotoComposer({
  file,
  context,
  deadlineTs,
  clock,
  upload,
  onCancel,
  onDone,
}: {
  file: File;
  context?: { title: string; artist: string } | null;
  deadlineTs?: number | null;
  clock?: () => number;
  upload: (photo: Blob, caption: string) => Promise<SpaceCard>;
  onCancel: () => void;
  onDone: (card: SpaceCard) => void;
}) {
  const [url, setUrl] = useState<string | null>(null);
  const [caption, setCaption] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [left, setLeft] = useState<number | null>(null);

  useEffect(() => {
    const next = URL.createObjectURL(file);
    setUrl(next);
    return () => URL.revokeObjectURL(next);
  }, [file]);

  useEffect(() => {
    if (!deadlineTs) {
      setLeft(null);
      return;
    }
    const tick = () => setLeft(deadlineTs - (clock ? clock() : Date.now()));
    tick();
    const id = window.setInterval(tick, 500);
    return () => window.clearInterval(id);
  }, [deadlineTs, clock]);

  const publish = async () => {
    setBusy(true);
    setError(null);
    try {
      const photo = await compressPhoto(file);
      const card = await upload(photo, caption);
      try {
        navigator.vibrate?.(18);
      } catch {
        /* pas de vibreur */
      }
      onDone(card);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Envoi impossible. Réessaie.");
      setBusy(false);
    }
  };

  return (
    <Portal>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Nouvelle photo"
        className="theme-night fixed inset-0 z-[65] mx-auto flex max-w-md flex-col bg-bg px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))] text-text"
      >
        <div className="flex h-11 items-center justify-between">
          <button
            type="button"
            aria-label="Annuler la photo"
            onClick={onCancel}
            disabled={busy}
            className="grid h-11 w-11 place-items-center rounded-full bg-white/10 transition-transform duration-quick active:scale-95 disabled:opacity-50"
          >
            <CloseIcon size={20} />
          </button>
          {left !== null && (
            <span
              role="timer"
              className={`tabular rounded-full px-3 py-1.5 text-xs font-bold ${
                left > 0 ? "bg-acid text-black" : "bg-orange/20 text-orange"
              }`}
            >
              {left > 0 ? `Moment photo · ${countdown(left)}` : "En retard"}
            </span>
          )}
          <span className="w-11" />
        </div>

        <div className="rise-in relative mt-3 min-h-0 flex-1 overflow-hidden rounded-[32px] bg-surface">
          {url && <img src={url} alt="Aperçu de la photo" className="h-full w-full object-cover" />}
          {context && (
            <p className="absolute inset-x-3 bottom-3 flex items-center gap-2 rounded-full bg-black/60 px-3.5 py-2 text-xs text-white backdrop-blur-md">
              <NoteIcon size={14} />
              <span className="min-w-0 truncate">
                <span className="font-bold">{context.title}</span>{" "}
                <span className="text-white/70">{context.artist}</span>
              </span>
            </p>
          )}
        </div>

        <input
          type="text"
          value={caption}
          maxLength={120}
          onChange={(e) => setCaption(e.target.value)}
          placeholder="Ajoute un mot"
          aria-label="Mot qui accompagne la photo"
          enterKeyHint="done"
          className="mt-3 h-12 w-full bg-transparent text-center text-lg font-semibold text-white placeholder:text-muted focus-visible:outline-none"
        />
        <p role="alert" className="min-h-5 text-center text-sm font-semibold text-orange">
          {error}
        </p>
        <button
          type="button"
          onClick={() => void publish()}
          disabled={busy}
          className="mt-2 h-14 w-full rounded-full bg-white text-base font-bold text-black transition-transform duration-quick ease-out enabled:active:scale-[0.98] disabled:opacity-60"
        >
          {busy ? "Envoi…" : error ? "Réessayer" : "Ajouter au Space"}
        </button>
      </div>
    </Portal>
  );
}
