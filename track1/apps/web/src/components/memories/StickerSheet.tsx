"use client";

import { motion } from "framer-motion";
import { useEffect, useId, useMemo, useState } from "react";
import { BottomSheet } from "./BottomSheet";
import { EMOJIS, recentStickers, rememberSticker } from "./emoji";
import { FilePick } from "./FilePick";
import { CameraIcon, ClockIcon, ImageIcon, SearchIcon, TextIcon } from "./icons";
import { fold } from "./logic";
import { POP } from "./motion";
import { dnaOf, StickerGlyph } from "./parts";
import type { Person, TrackRef } from "./types";

type Category = "recent" | "emoji" | "deezy" | "tracks";

interface Item {
  value: string;
  label: string;
  search: string;
}

const HEX = /^#[0-9a-f]{6}$/i;
const ROUND =
  "grid h-11 w-11 shrink-0 place-items-center rounded-full bg-white/[0.08] text-white transition-[background-color,transform] duration-quick ease-out hover:bg-white/[0.14] active:scale-95";

/**
 * Feuille de stickers : recherche, appareil photo, galerie, mot, puis la grille.
 * Les stickers sont des emojis, les Deezy des invités et les pochettes de la soirée.
 */
export function StickerSheet({
  open,
  onClose,
  onPick,
  title,
  people = [],
  tracks = [],
  onPhoto,
  onText,
}: {
  open: boolean;
  onClose: () => void;
  onPick: (value: string) => void;
  title: string;
  people?: Person[];
  tracks?: TrackRef[];
  onPhoto?: (file: File) => void;
  onText?: (text: string) => void;
}) {
  const [category, setCategory] = useState<Category>("recent");
  const [query, setQuery] = useState("");
  const [writing, setWriting] = useState(false);
  const [text, setText] = useState("");
  const [recents, setRecents] = useState<string[]>([]);
  const fieldId = useId();

  useEffect(() => {
    if (!open) return;
    setRecents(recentStickers());
    setQuery("");
    setWriting(false);
    setText("");
  }, [open]);

  const groups = useMemo(() => {
    const emoji: Item[] = EMOJIS.map(([value, keywords]) => ({
      value,
      label: keywords.split(" ")[0] ?? value,
      search: keywords,
    }));
    const seen = new Set<string>();
    const deezy: Item[] = [];
    for (const person of people) {
      const dna = dnaOf(person);
      const value = `dz:${dna.shape}:${dna.primary}`;
      if (!HEX.test(dna.primary) || seen.has(value)) continue;
      seen.add(value);
      deezy.push({ value, label: `Deezy de ${person.name}`, search: fold(person.name) });
    }
    const covers: Item[] = tracks
      .filter((t) => typeof t.id === "number")
      .map((t) => ({
        value: `cv:${t.id}`,
        label: `${t.title}, ${t.artist}`,
        search: fold(`${t.title} ${t.artist}`),
      }));
    return { emoji, deezy, tracks: covers };
  }, [people, tracks]);

  const categories: { id: Category; label: string }[] = [
    { id: "recent", label: "Récents" },
    { id: "emoji", label: "Emoji" },
    ...(groups.deezy.length ? [{ id: "deezy" as const, label: "Deezy" }] : []),
    ...(groups.tracks.length ? [{ id: "tracks" as const, label: "Titres" }] : []),
  ];
  const current = categories.find((c) => c.id === category) ?? categories[0]!;

  const q = fold(query.trim());
  const everything = [...groups.emoji, ...groups.deezy, ...groups.tracks];
  const items: Item[] = q
    ? everything.filter((item) => item.search.includes(q))
    : current.id === "recent"
      ? recents.map(
          (value) =>
            everything.find((item) => item.value === value) ?? { value, label: value, search: "" },
        )
      : groups[current.id];

  const pick = (value: string) => {
    rememberSticker(value);
    onPick(value);
  };

  return (
    <BottomSheet open={open} onClose={onClose} label={title}>
      <div className="flex items-center gap-2.5 px-4 pt-1">
        <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-2xl bg-white/[0.08] px-3.5 text-muted transition-colors duration-quick focus-within:text-white">
          <SearchIcon size={18} />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setWriting(false);
            }}
            placeholder="Rechercher"
            aria-label="Rechercher un sticker"
            className="h-full min-w-0 flex-1 bg-transparent text-[16px] text-white placeholder:text-muted focus-visible:outline-none"
          />
        </label>
        {onPhoto && (
          <>
            <FilePick capture onPick={onPhoto} label="Prendre une photo" className={ROUND}>
              <CameraIcon size={20} />
            </FilePick>
            <FilePick onPick={onPhoto} label="Choisir une photo" className={ROUND}>
              <ImageIcon size={20} />
            </FilePick>
          </>
        )}
        {onText && (
          <button
            type="button"
            aria-label="Écrire un mot"
            aria-pressed={writing}
            onClick={() => setWriting((v) => !v)}
            className={`${ROUND} ${writing ? "bg-white text-black hover:bg-white" : ""}`}
          >
            <TextIcon size={20} />
          </button>
        )}
      </div>

      {writing && onText ? (
        <form
          className="flex min-h-0 flex-1 flex-col px-4 pt-5"
          onSubmit={(e) => {
            e.preventDefault();
            const clean = text.trim();
            if (clean) onText(clean);
          }}
        >
          <label
            htmlFor={fieldId}
            className="text-[11px] font-bold uppercase tracking-[0.1em] text-muted"
          >
            Ton mot
          </label>
          <textarea
            id={fieldId}
            autoFocus
            rows={4}
            maxLength={140}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Ce refrain, je m'en souviendrai."
            className="mt-3 w-full resize-none rounded-2xl border-2 border-transparent bg-white/[0.08] p-4 text-lg font-semibold leading-snug text-white transition-colors duration-quick placeholder:text-muted focus:border-accent-text focus-visible:outline-none"
          />
          <div className="mt-3 flex items-center justify-between">
            <span className="tabular text-xs text-muted">{text.length}/140</span>
            <button
              type="submit"
              disabled={!text.trim()}
              className="h-11 rounded-full bg-white px-5 text-sm font-bold text-black transition-transform duration-quick enabled:active:scale-[0.97] disabled:opacity-40"
            >
              Ajouter au Space
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="px-4 pt-5 text-[11px] font-bold uppercase tracking-[0.1em] text-muted">
            {q ? "Résultats" : current.label}
          </p>
          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-4 pt-2">
            {items.length === 0 ? (
              <p className="px-2 pt-8 text-center text-sm text-muted">
                Aucun sticker pour « {query.trim()} ».
              </p>
            ) : (
              <ul className="grid grid-cols-5 gap-y-1">
                {items.map((item, i) => (
                  <motion.li
                    key={`${q ? "q" : current.id}:${item.value}`}
                    className="grid place-items-center"
                    initial={{ opacity: 0, scale: 0.4 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ ...POP, delay: Math.min(i, 24) * 0.012 }}
                  >
                    <motion.button
                      type="button"
                      aria-label={item.label}
                      onClick={() => pick(item.value)}
                      whileTap={{ scale: 0.72 }}
                      whileHover={{ scale: 1.12 }}
                      transition={POP}
                      className="grid h-[60px] w-[60px] place-items-center rounded-2xl transition-colors duration-quick ease-out hover:bg-white/[0.06] active:bg-white/10"
                    >
                      <StickerGlyph value={item.value} size={40} />
                    </motion.button>
                  </motion.li>
                ))}
              </ul>
            )}
          </div>
          <div
            role="tablist"
            aria-label="Catégories de stickers"
            className="flex shrink-0 items-center gap-1 bg-black/25 px-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2.5"
          >
            {categories.map((c) => {
              const on = !q && c.id === current.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  role="tab"
                  aria-selected={on}
                  aria-label={c.label}
                  onClick={() => {
                    setCategory(c.id);
                    setQuery("");
                  }}
                  className={`flex h-9 items-center rounded-full px-3.5 text-sm font-semibold transition-colors duration-quick ${
                    on ? "bg-white/[0.14] text-white" : "text-muted hover:text-white/80"
                  }`}
                >
                  {c.id === "recent" ? <ClockIcon size={18} /> : c.label}
                </button>
              );
            })}
          </div>
        </>
      )}
    </BottomSheet>
  );
}
