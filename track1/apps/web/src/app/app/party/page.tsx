"use client";

import { motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { AppShell, Mosaic, PageTitle, ShakerWord } from "@/components/deezer/AppShell";
import { store, useDemoStore } from "@/components/deezer/data";
import {
  IconChevronRight,
  IconPhone,
  IconSearch,
  IconTv,
  IconWave,
} from "@/components/deezer/icons";
import { EASE_OUT, ITEM, PRESS, StaggerList, TAP } from "@/components/ui/motion";
import { Spinner } from "@/components/ui/primitives";

const MotionLink = motion.create(Link);
// Entrée en cascade des cartes (≤ 400 ms)
function enter(i: number) {
  return {
    initial: { opacity: 0, y: 12 },
    animate: { opacity: 1, y: 0 },
    transition: { duration: 0.26, ease: EASE_OUT, delay: i * 0.05 },
  } as const;
}
import type { NightBrief, ProfileFeed } from "@/components/memories/types";
import { api } from "@/lib/api";
import { memoriesApi, storedDeezyId } from "@/lib/memories";
import { isCompleteCode, sanitizeCode } from "@/lib/partyCode";

/** Onglet « Soirée » : lancer sa soirée, en rejoindre une, retrouver ses soirées passées. */
export default function PartyTab() {
  const router = useRouter();
  const account = useDemoStore(store.account);
  const live = useDemoStore(store.live);
  const saved = useDemoStore(store.nights) ?? [];
  const [title, setTitle] = useState("");
  const [busy, setBusy] = useState<"create" | "join" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");
  const [nights, setNights] = useState<NightBrief[]>([]);

  useEffect(() => {
    if (account && !title) setTitle(`Soirée chez ${account.name}`);
  }, [account, title]);

  // Soirées passées : l'historique Souvenirs (si ce téléphone a déjà dansé quelque part)
  useEffect(() => {
    const id = storedDeezyId();
    if (!id) return;
    memoriesApi
      .feed(id)
      .then((f: ProfileFeed) => setNights(f.nights))
      .catch(() => {});
  }, []);

  async function create() {
    setBusy("create");
    setError(null);
    try {
      const { code: c } = await api.createParty(
        account?.name ?? "Léa",
        title.trim() || "Ma soirée",
      );
      store.setLive({ code: c, title: title.trim() || "Ma soirée" });
      router.push(`/app/party/${c}`);
    } catch {
      setError("Impossible de lancer la soirée pour le moment.");
      setBusy(null);
    }
  }

  async function join(value = code) {
    if (!isCompleteCode(value) || busy) return;
    setBusy("join");
    setError(null);
    try {
      await api.getParty(value);
      router.push(`/join/${value}`);
    } catch {
      setError(`Aucune soirée « ${value} » en cours.`);
      setBusy(null);
    }
  }

  // Soirées locales (enregistrées à la fin) + historique serveur, sans doublon
  const knownIds = new Set(nights.map((n) => n.id));
  const localOnly = saved.filter((s) => !s.nightId || !knownIds.has(s.nightId));

  return (
    <AppShell>
      <PageTitle>Soirée</PageTitle>
      <p className="-mt-2 px-4 text-sm text-muted">
        <ShakerWord live className="text-text" /> · la musique choisie par toute la salle
      </p>

      {live ? (
        <MotionLink
          {...enter(0)}
          whileTap={{ scale: 0.98, transition: TAP }}
          href={`/app/party/${live.code}`}
          className="mx-4 mt-5 block rounded-beat bg-purple p-5 text-white"
        >
          <>
            <span className="flex items-center gap-2 text-sm font-bold text-white/85">
              <span className="h-2 w-2 animate-pulse rounded-full bg-acid" /> En cours · code{" "}
              {live.code}
            </span>
            <p className="mt-2 font-display text-[1.9rem] font-extrabold leading-tight">
              {live.title}
            </p>
            <span className="mt-3 inline-flex items-center gap-1 text-sm font-bold">
              Piloter la soirée <IconChevronRight size={16} />
            </span>
          </>
        </MotionLink>
      ) : (
        <motion.section
          {...enter(0)}
          className="mx-4 mt-5 overflow-hidden rounded-beat bg-gradient-to-br from-purple-700 via-purple-900 to-black p-5"
        >
          <p className="font-display text-[2rem] font-extrabold leading-[1.02]">Lance ta soirée</p>
          <p className="mt-2 text-sm text-white/80">
            Tes invités scannent, ajoutent leurs goûts (même depuis Spotify ou Apple Music), et le
            DJ mélange tout le monde.
          </p>
          <label htmlFor="ptitle" className="mt-4 block text-xs font-semibold text-white/70">
            Nom de la soirée
          </label>
          <input
            id="ptitle"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="mt-1 h-12 w-full rounded-field bg-black/30 px-4 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-acid"
          />
          <motion.button
            {...PRESS}
            onClick={() => void create()}
            disabled={busy !== null}
            className="mt-3 flex h-13 min-h-[52px] w-full items-center justify-center rounded-chip bg-white text-base font-extrabold text-black disabled:opacity-60"
          >
            {busy === "create" ? <Spinner label="Lancement" /> : "Lancer ma soirée"}
          </motion.button>
        </motion.section>
      )}

      <motion.section {...enter(1)} className="mx-4 mt-3 rounded-beat bg-raised p-4">
        <label htmlFor="pcode" className="font-bold">
          Rejoindre une soirée
        </label>
        <div className="mt-3 flex gap-2">
          <input
            id="pcode"
            inputMode="numeric"
            autoComplete="off"
            placeholder="Code à 4 chiffres"
            value={code}
            onChange={(e) => {
              const v = sanitizeCode(e.target.value);
              setCode(v);
              if (isCompleteCode(v)) void join(v);
            }}
            className="h-12 min-w-0 flex-1 rounded-field bg-surface px-4 text-lg font-bold tracking-widest outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
          />
          <motion.button
            {...PRESS}
            onClick={() => void join()}
            disabled={!isCompleteCode(code) || busy !== null}
            className="h-12 rounded-field bg-purple px-5 font-bold text-white disabled:opacity-50"
          >
            {busy === "join" ? <Spinner label="Recherche" /> : "Entrer"}
          </motion.button>
        </div>
        <p role="alert" className="mt-2 min-h-5 text-sm font-semibold text-orange">
          {error && (
            <motion.span
              key={error}
              className="inline-block"
              initial={{ opacity: 0, x: -6 }}
              animate={{ opacity: 1, x: 0 }}
              transition={{ duration: 0.2, ease: EASE_OUT }}
            >
              {error}
            </motion.span>
          )}
        </p>
      </motion.section>

      {(nights.length > 0 || localOnly.length > 0) && (
        <motion.section {...enter(2)} className="mt-6">
          <h2 className="px-4 text-xl font-extrabold">Tes soirées</h2>
          <StaggerList className="mt-3 space-y-2 px-4">
            {nights.map((n) => (
              <motion.li key={n.id} variants={ITEM}>
                <Link
                  href={`/night/${n.id}`}
                  className="flex items-center gap-3 rounded-beat bg-raised p-3"
                >
                  <Mosaic covers={n.covers.length ? n.covers : [n.cover]} className="h-14 w-14" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{n.title}</p>
                    <p className="truncate text-sm text-muted">
                      {n.guestCount} invités · {n.trackCount} titres
                      {n.live ? " · en direct" : ""}
                    </p>
                  </div>
                  <IconChevronRight size={20} className="text-muted" />
                </Link>
              </motion.li>
            ))}
            {localOnly.map((n) => (
              <motion.li key={n.code} variants={ITEM}>
                <Link
                  href={n.nightId ? `/night/${n.nightId}` : `/app/playlist/${n.code}`}
                  className="flex items-center gap-3 rounded-beat bg-raised p-3"
                >
                  <Mosaic covers={n.covers} className="h-14 w-14" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{n.title}</p>
                    <p className="truncate text-sm text-muted">
                      avec {n.host} · {n.trackCount} titres
                    </p>
                  </div>
                  <IconChevronRight size={20} className="text-muted" />
                </Link>
              </motion.li>
            ))}
          </StaggerList>
        </motion.section>
      )}

      <motion.section {...enter(3)} className="mt-7 px-4">
        <h2 className="text-xl font-extrabold">Comment ça marche</h2>
        <ol className="mt-3 space-y-2">
          {[
            [
              IconPhone,
              "Tes invités scannent le QR",
              "Un prénom, c'est tout : pas d'app ni de compte.",
            ],
            [
              IconSearch,
              "Chacun ajoute ses goûts",
              "En cherchant des artistes, ou en important depuis Spotify ou Apple Music.",
            ],
            [
              IconTv,
              "La Scène sur la TV",
              "Le DJ vocal enchaîne des titres complets du catalogue Deezer.",
            ],
            [
              IconWave,
              "La salle choisit",
              "Les téléphones sentent qui danse ensemble ; le DJ suit.",
            ],
          ].map(([Icon, t, d], i) => {
            const I = Icon as typeof IconTv;
            return (
              <li key={i} className="flex gap-3 rounded-beat bg-raised p-3">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-purple/25 text-accent-text">
                  <I size={22} />
                </span>
                <span>
                  <span className="block font-bold">{t as string}</span>
                  <span className="block text-sm text-muted">{d as string}</span>
                </span>
              </li>
            );
          })}
        </ol>
        <p className="mt-3 text-sm text-muted">
          À la fin : la playlist de la soirée, le récap et le wrap-up en stories pour chaque invité.
        </p>
      </motion.section>
    </AppShell>
  );
}
