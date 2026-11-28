"use client";

import { AnimatePresence, motion } from "framer-motion";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { tween } from "@/design/tokens";
import { memoriesApi } from "@/lib/memories";
import { timeAgo } from "@/lib/timeAgo";
import { useReducedMotion } from "@/lib/useReducedMotion";
import { QUICK_REACTIONS } from "./emoji";
import { useNow } from "./hooks";
import { CloseIcon, ImageIcon, NoteIcon, PlusIcon, QuoteIcon } from "./icons";
import { layersOf, typo, withReaction, wordOf, type LayerKey } from "./logic";
import { TAP } from "./motion";
import { DeezyTile, StickerGlyph } from "./parts";
import { StickerSheet } from "./StickerSheet";
import type { Person, SpaceCard, TrackRef } from "./types";

const LAYER: Record<LayerKey, { label: string; icon: ReactNode }> = {
  photo: { label: "Photo", icon: <ImageIcon size={18} /> },
  track: { label: "Titre", icon: <NoteIcon size={18} /> },
  word: { label: "Le mot", icon: <QuoteIcon size={18} /> },
};

/** Hauteur visible de chaque carte derrière celle de devant. */
const PEEK = 30;

/** Places des réactions qui flottent autour de l'auteur. */
const CLOUD = [
  { x: -94, y: 4, size: 34 },
  { x: 66, y: -26, size: 32 },
  { x: -58, y: -34, size: 26 },
  { x: 98, y: 14, size: 24 },
  { x: -124, y: 46, size: 20 },
] as const;

const SLIDE = {
  enter: (d: number) => ({ opacity: 0, y: d * 44 }),
  center: { opacity: 1, y: 0 },
  exit: (d: number) => ({ opacity: 0, y: d * -44 }),
};
const FADE = { enter: { opacity: 0 }, center: { opacity: 1 }, exit: { opacity: 0 } };

function LayerBody({ card, layer }: { card: SpaceCard; layer: LayerKey }) {
  if (layer === "photo" && card.photoUrl) {
    return (
      <div className="relative h-full overflow-hidden rounded-[26px] bg-black/30">
        <img
          src={card.photoUrl}
          alt={card.caption || `Photo de ${card.authorName}`}
          draggable={false}
          className="h-full w-full object-cover"
        />
        {card.late && (
          <span className="absolute left-3 top-3 rounded-full bg-black/60 px-2.5 py-1 text-[11px] font-bold text-orange backdrop-blur-sm">
            En retard
          </span>
        )}
      </div>
    );
  }
  if (layer === "track" && card.track) {
    const t = card.track;
    const cover = t.coverProxy || t.cover;
    return (
      <div className="flex h-full flex-col items-center justify-center gap-4 rounded-[26px] bg-black/25 p-5 text-center">
        <div className="aspect-square w-[58%] overflow-hidden rounded-[18px] bg-surface">
          {cover && (
            <img src={cover} alt="" draggable={false} className="h-full w-full object-cover" />
          )}
        </div>
        <div className="w-full min-w-0">
          <p className="truncate font-display text-xl font-extrabold">{t.title}</p>
          <p className="truncate text-sm text-muted">{t.artist}</p>
        </div>
        {card.unisson != null && (
          <p className="rounded-full bg-purple/25 px-3 py-1 text-xs font-semibold text-purple-100">
            Ambiance <span className="tabular font-bold text-white">{card.unisson}</span> à cet
            instant
          </p>
        )}
        {t.deezerUrl && (
          <a
            href={t.deezerUrl}
            target="_blank"
            rel="noreferrer"
            className="text-xs font-semibold text-accent-text underline-offset-4 hover:underline"
          >
            Écouter sur Deezer
          </a>
        )}
      </div>
    );
  }
  const word = wordOf(card);
  return (
    <div className="flex h-full flex-col items-center justify-center rounded-[26px] bg-black/25 p-6 text-center">
      <p className="font-display text-[26px] font-extrabold leading-[1.08]">
        {typo(`« ${word?.text ?? ""} »`)}
      </p>
      <p className="mt-4 text-xs font-semibold uppercase tracking-[0.1em] text-muted">
        {word?.by ?? card.authorName}
      </p>
    </div>
  );
}

/** Roue de réactions : l'emoji au centre est le plus grand, on fait défiler les autres. */
function ReactionWheel({
  card,
  onReact,
  onMore,
}: {
  card: SpaceCard;
  onReact: (emoji: string) => void;
  onMore: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);

  const resize = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const mid = el.scrollLeft + el.clientWidth / 2;
    for (const child of Array.from(el.children) as HTMLElement[]) {
      const center = child.offsetLeft + child.offsetWidth / 2;
      const d = Math.min(1, Math.abs(center - mid) / 132);
      child.style.transform = `scale(${(1.26 - 0.36 * d).toFixed(3)})`;
      child.style.opacity = (1 - 0.5 * d).toFixed(2);
    }
  }, []);

  useEffect(() => {
    const el = ref.current;
    const heart = el?.children[2] as HTMLElement | undefined;
    if (el && heart) el.scrollLeft = heart.offsetLeft + heart.offsetWidth / 2 - el.clientWidth / 2;
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [resize]);

  return (
    <div
      ref={ref}
      role="group"
      aria-label="Réagir à ce moment"
      onScroll={() => requestAnimationFrame(resize)}
      className="relative flex snap-x snap-mandatory items-center gap-3.5 overflow-x-auto px-[calc(50%-23px)] py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {QUICK_REACTIONS.map((emoji) => {
        const mine = card.reactions.some((r) => r.emoji === emoji && r.mine);
        return (
          <button
            key={emoji}
            type="button"
            aria-label={`Réagir avec ${emoji}`}
            aria-pressed={mine}
            onClick={() => onReact(emoji)}
            className={`grid h-[46px] w-[46px] shrink-0 snap-center place-items-center rounded-full text-[23px] leading-none will-change-transform ${
              mine ? "bg-white/25 outline outline-2 outline-accent-text" : "bg-white/10"
            }`}
          >
            <motion.span className="block" whileTap={{ scale: 1.45 }} transition={TAP}>
              {emoji}
            </motion.span>
          </button>
        );
      })}
      <button
        type="button"
        aria-label="Plus de stickers"
        onClick={onMore}
        className="grid h-[46px] w-[46px] shrink-0 snap-center place-items-center rounded-full bg-white/10 text-white will-change-transform"
      >
        <PlusIcon size={22} />
      </button>
    </div>
  );
}

/**
 * Un moment à la fois (« space update ») : l'auteur et les réactions en haut, les cartes
 * empilées Titre / Le mot / Photo, la roue de réactions en bas. On glisse verticalement
 * pour passer d'un moment à l'autre.
 */
export function MomentViewer({
  cards,
  initialIndex = 0,
  me,
  onUpdate,
  onClose,
  people = [],
  tracks = [],
  onPhoto,
  onText,
}: {
  cards: SpaceCard[];
  initialIndex?: number;
  me: string | null;
  onUpdate: (card: SpaceCard) => void;
  onClose?: () => void;
  people?: Person[];
  tracks?: TrackRef[];
  onPhoto?: (file: File, card: SpaceCard) => void;
  onText?: (text: string, card: SpaceCard) => void;
}) {
  const [index, setIndex] = useState(initialIndex);
  const [dir, setDir] = useState(1);
  const [front, setFront] = useState<LayerKey | null>(null);
  const [sheet, setSheet] = useState(false);
  const [flying, setFlying] = useState<{ id: number; emoji: string }[]>([]);
  const flyId = useRef(0);
  const dragged = useRef(false);
  const lastTap = useRef(0);
  const [heart, setHeart] = useState(0);
  const reduced = useReducedMotion();
  const now = useNow();

  const current = Math.min(Math.max(0, index), Math.max(0, cards.length - 1));
  const card = cards[current];

  const go = useCallback(
    (delta: number) => {
      const next = Math.min(cards.length - 1, Math.max(0, current + delta));
      if (next === current) return;
      setDir(delta > 0 ? 1 : -1);
      setFront(null);
      setIndex(next);
    },
    [cards.length, current],
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (sheet) return;
      if (e.key === "ArrowDown" || e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowUp" || e.key === "ArrowLeft") go(-1);
      else if (e.key === "Escape") onClose?.();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, onClose, sheet]);

  const layers = useMemo(() => {
    if (!card) return [];
    const base = layersOf(card);
    return front && base.includes(front) ? [...base.filter((k) => k !== front), front] : base;
  }, [card, front]);

  if (!card) return null;

  const react = (emoji: string) => {
    if (!me) return;
    const had = card.reactions.some((r) => r.emoji === emoji && r.mine);
    onUpdate(withReaction(card, emoji));
    try {
      navigator.vibrate?.(10);
    } catch {
      /* pas de vibreur */
    }
    if (!had && !reduced) {
      const id = ++flyId.current;
      setFlying((list) => [...list, { id, emoji }]);
    }
    memoriesApi
      .react(card.id, me, emoji)
      .then((res) => onUpdate({ ...card, reactions: res.reactions }))
      .catch(() => onUpdate(card));
  };

  // Double appui sur la photo : un cœur, comme sur les maquettes de référence.
  const onPhotoTap = () => {
    if (dragged.current) return;
    const t = Date.now();
    if (t - lastTap.current > 320) {
      lastTap.current = t;
      return;
    }
    lastTap.current = 0;
    setHeart(t);
    if (!card.reactions.some((r) => r.emoji === "❤️" && r.mine)) react("❤️");
  };

  const dotsFrom = Math.max(0, Math.min(current - 2, cards.length - 5));
  const dots = cards.slice(dotsFrom, dotsFrom + 5);

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {onClose && (
        <button
          type="button"
          aria-label="Fermer"
          onClick={onClose}
          className="absolute left-0 top-1 z-20 grid h-11 w-11 place-items-center rounded-full bg-white/10 transition-transform duration-quick active:scale-95"
        >
          <CloseIcon size={20} />
        </button>
      )}

      {/* L'auteur, entouré des réactions du moment */}
      <div className="relative mx-auto mt-4 flex h-[112px] w-full shrink-0 flex-col items-center">
        <div className="rounded-[25px] p-[3px] outline outline-2 outline-white/90">
          <DeezyTile
            person={{ name: card.authorName, dna: card.authorDna }}
            className="h-[60px] w-[60px] rounded-[20px]"
          />
        </div>
        <p className="relative -mt-3 max-w-[72%] truncate rounded-full bg-black px-3 py-1.5 text-xs font-semibold text-white">
          {card.authorName} · {timeAgo(card.createdAt, now)}
        </p>
        {card.nightTitle && <p className="mt-1.5 text-[11px] text-white/55">{card.nightTitle}</p>}
        {card.reactions.slice(0, CLOUD.length).map((r, i) => {
          const spot = CLOUD[i]!;
          return (
            <motion.span
              key={r.emoji}
              aria-hidden
              className="absolute left-1/2 top-5"
              style={{ x: spot.x - spot.size / 2 }}
              initial={reduced ? false : { scale: 0, y: spot.y }}
              animate={
                reduced ? { scale: 1, y: spot.y } : { scale: 1, y: [spot.y, spot.y - 5, spot.y] }
              }
              transition={{
                scale: tween.enter,
                y: { duration: 3 + i * 0.45, repeat: Infinity, ease: "easeInOut" },
              }}
            >
              <StickerGlyph value={r.emoji} size={spot.size} />
            </motion.span>
          );
        })}
        <p className="sr-only">
          {card.reactions.length
            ? `Réactions : ${card.reactions.map((r) => `${r.emoji} ${r.count}`).join(", ")}`
            : "Aucune réaction pour l'instant"}
        </p>
      </div>

      {/* Les cartes empilées du moment */}
      <div className="relative mx-auto mt-2 min-h-[300px] w-full max-w-[330px] flex-1">
        <AnimatePresence mode="wait" custom={dir} initial={false}>
          <motion.div
            key={card.id}
            custom={dir}
            variants={reduced ? FADE : SLIDE}
            initial="enter"
            animate="center"
            exit="exit"
            transition={tween.quick}
            className="absolute inset-0 touch-pan-x"
            drag={cards.length > 1 ? "y" : false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={0.26}
            onDragStart={() => {
              dragged.current = true;
            }}
            onDragEnd={(_e, info) => {
              window.setTimeout(() => {
                dragged.current = false;
              }, 80);
              if (info.offset.y < -70 || info.velocity.y < -500) go(1);
              else if (info.offset.y > 70 || info.velocity.y > 500) go(-1);
            }}
          >
            {layers.map((key, i) => {
              const depth = layers.length - 1 - i;
              const isFront = depth === 0;
              return (
                <motion.div
                  key={key}
                  className="absolute inset-x-0 bottom-0 flex flex-col overflow-hidden rounded-[34px] border border-white/10 bg-[#25222C]/90 backdrop-blur-md"
                  style={{ top: (layers.length - 1) * PEEK, zIndex: i, transformOrigin: "50% 0%" }}
                  initial={false}
                  animate={{
                    y: -depth * PEEK,
                    scale: 1 - depth * 0.07,
                    opacity: 1 - depth * 0.16,
                  }}
                  transition={tween.enter}
                >
                  <button
                    type="button"
                    disabled={isFront}
                    aria-label={isFront ? undefined : `Afficher la carte ${LAYER[key].label}`}
                    onClick={() => {
                      if (!dragged.current) setFront(key);
                    }}
                    className="flex h-11 w-full shrink-0 items-center justify-between px-5 text-left text-sm font-semibold text-white/90 disabled:cursor-default"
                  >
                    <span>{LAYER[key].label}</span>
                    <span className="text-white/70">{LAYER[key].icon}</span>
                  </button>
                  {isFront && (
                    <div
                      className="relative min-h-0 flex-1 px-2.5 pb-2.5"
                      onClick={key === "photo" ? onPhotoTap : undefined}
                    >
                      <LayerBody card={card} layer={key} />
                      <AnimatePresence>
                        {key === "photo" && heart > 0 && (
                          <motion.span
                            key={heart}
                            aria-hidden
                            className="pointer-events-none absolute inset-0 grid place-items-center text-[104px] leading-none drop-shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
                            initial={{ scale: 0, opacity: 0, rotate: -18 }}
                            animate={{ scale: [0, 1.25, 1], opacity: 1, rotate: 0 }}
                            exit={{ scale: 1.5, opacity: 0, transition: { duration: 0.25 } }}
                            transition={{ duration: 0.45, ease: [0.165, 0.84, 0.44, 1] }}
                            onAnimationComplete={() => window.setTimeout(() => setHeart(0), 380)}
                          >
                            ❤️
                          </motion.span>
                        )}
                      </AnimatePresence>
                    </div>
                  )}
                </motion.div>
              );
            })}
          </motion.div>
        </AnimatePresence>

        {cards.length > 1 && (
          <ol
            aria-hidden
            className="absolute -left-3.5 top-1/2 flex -translate-y-1/2 flex-col items-center gap-1.5"
          >
            {dots.map((c) => (
              <li
                key={c.id}
                className={`rounded-full transition-all duration-base ${
                  c.id === card.id ? "h-2 w-2 bg-white" : "h-1.5 w-1.5 bg-white/35"
                }`}
              />
            ))}
          </ol>
        )}
        {cards.length > 1 && (
          <div className="sr-only">
            <button type="button" onClick={() => go(-1)} disabled={current === 0}>
              Moment précédent
            </button>
            <button type="button" onClick={() => go(1)} disabled={current === cards.length - 1}>
              Moment suivant
            </button>
            <p aria-live="polite">
              Moment {current + 1} sur {cards.length}
            </p>
          </div>
        )}
      </div>

      {/* La roue de réactions, dans la zone du pouce */}
      <div className="relative mt-2 shrink-0">
        <AnimatePresence>
          {flying.flatMap((f) =>
            [-2, -1, 1, 2].map((k) => (
              <motion.span
                key={`${f.id}:${k}`}
                aria-hidden
                className="pointer-events-none absolute bottom-9 left-1/2 z-20 -ml-2"
                initial={{ x: 0, y: 0, opacity: 1, scale: 0.7 }}
                animate={{ x: k * 34, y: -70 - Math.abs(k) * 34, opacity: 0, scale: 0.35 }}
                transition={{ duration: 0.6, ease: [0.165, 0.84, 0.44, 1] }}
              >
                <StickerGlyph value={f.emoji} size={16} />
              </motion.span>
            )),
          )}
          {flying.map((f) => (
            <motion.span
              key={f.id}
              aria-hidden
              className="pointer-events-none absolute bottom-9 left-1/2 z-20 -ml-4"
              initial={{ y: 0, opacity: 1, scale: 1 }}
              animate={{ y: -340, opacity: 0, scale: 1.7 }}
              transition={{ duration: 0.85, ease: [0.165, 0.84, 0.44, 1] }}
              onAnimationComplete={() =>
                setFlying((list) => list.filter((item) => item.id !== f.id))
              }
            >
              <StickerGlyph value={f.emoji} size={32} />
            </motion.span>
          ))}
        </AnimatePresence>
        <ReactionWheel card={card} onReact={react} onMore={() => setSheet(true)} />
      </div>

      <StickerSheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Réagir à ce moment"
        people={people}
        tracks={tracks}
        onPick={(value) => {
          setSheet(false);
          react(value);
        }}
        onPhoto={
          onPhoto
            ? (file) => {
                setSheet(false);
                onPhoto(file, card);
              }
            : undefined
        }
        onText={
          onText
            ? (text) => {
                setSheet(false);
                onText(text, card);
              }
            : undefined
        }
      />
    </div>
  );
}
