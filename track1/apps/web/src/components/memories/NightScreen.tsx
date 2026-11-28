"use client";

import { motion } from "framer-motion";
import { useEffect, useState } from "react";
import { Podium } from "@/components/replay/Wrapped";
import { memoriesApi, shareLink, type PhotoTarget } from "@/lib/memories";
import { clockTime, nightDate, timeAgo } from "@/lib/timeAgo";
import { BottomSheet } from "./BottomSheet";
import { useMe, useNow, useResource, useToast } from "./hooks";
import { InviteIcon, ShareIcon, StoriesIcon } from "./icons";
import { EASE_OUT, ITEM, StaggerList, TabPanel, TAP } from "./motion";
import {
  BigWordStrip,
  CoverThumb,
  DeezyTile,
  EmptyState,
  EntityHeader,
  HeaderSkeleton,
  LiveCaption,
  LoadError,
  MemoryShell,
  NowPlayingPill,
  PillLink,
  RoundButton,
  Row,
  SectionHead,
  Segmented,
  TextAction,
  TimeChip,
  Toast,
} from "./parts";
import { NightThumbFallback } from "./ProfileScreen";
import { useSpaceEditor } from "./Space";
import { SpaceSection } from "./SpaceSection";
import type { NightDetail, Person, SpaceCard, TrackRef } from "./types";

type Tab = "recent" | "space";
const NO_CARDS: SpaceCard[] = [];
const SHOWN = 4;

function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

/** Les Deezy des participants, superposés ; un appui ouvre la liste complète. */
function GuestStack({ guests, onOpen }: { guests: Person[]; onOpen: () => void }) {
  if (guests.length === 0) return null;
  const shown = guests.slice(0, 6);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Voir les ${guests.length} participants`}
      className="mt-3 flex items-center rounded-full py-1 pl-1 pr-3 transition-colors duration-quick hover:bg-white/[0.06]"
    >
      {shown.map((g, i) => (
        <DeezyTile
          key={g.guestId ?? g.deezyId ?? `${g.name}-${i}`}
          person={g}
          className={`h-8 w-8 rounded-full outline outline-2 outline-bg ${i > 0 ? "-ml-2" : ""}`}
        />
      ))}
      {guests.length > shown.length && (
        <span className="tabular ml-2 text-xs font-semibold text-muted">
          +{guests.length - shown.length}
        </span>
      )}
    </button>
  );
}

function trackChip(track: TrackRef, live: boolean, now: number): string | null {
  if (track.startedAt) return live ? timeAgo(track.startedAt, now) : clockTime(track.startedAt);
  return track.avgUnisson != null ? `Unisson ${track.avgUnisson}` : null;
}

/**
 * Page d'une soirée, sur le même gabarit que le profil : ses participants, le titre du
 * moment, les titres écoutés (RÉCENT) et les photos de tout le monde (SPACE).
 */
export function NightScreen({ id }: { id: string }) {
  const me = useMe();
  const night = useResource<NightDetail>(`night:${id}`, () => memoriesApi.night(id, me.id));
  const toast = useToast();
  const now = useNow();
  const [tab, setTab] = useState<Tab>("recent");
  const [showAll, setShowAll] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [picked, setPicked] = useState<TrackRef | null>(null);
  const [pinning, setPinning] = useState(false);

  const data = night.data;
  const refresh = night.refresh;
  const editor = useSpaceEditor(data?.cards ?? NO_CARDS, me.id, refresh);
  const live = data?.live ?? false;

  // Mon identité arrive après le premier chargement : on relit pour savoir si j'y étais.
  useEffect(() => {
    if (me.id) void refresh();
  }, [me.id, refresh]);

  // Soirée en cours : titres et photos se mettent à jour tout seuls.
  useEffect(() => {
    if (!live) return;
    const timer = window.setInterval(() => void refresh(), 8000);
    return () => window.clearInterval(timer);
  }, [live, refresh]);

  if (!data) {
    return (
      <MemoryShell tone="night" tab="nights">
        {night.error ? (
          <LoadError message={night.error} onRetry={() => void refresh()} />
        ) : (
          <HeaderSkeleton rows={4} />
        )}
      </MemoryShell>
    );
  }

  const member = data.member && Boolean(me.id);
  const target: PhotoTarget | null =
    member && me.id ? { kind: "night", nightId: data.id, deezyId: me.id } : null;
  const tracks = showAll ? data.tracks : data.tracks.slice(0, SHOWN);

  const share = async () => {
    const origin = window.location.origin;
    const result = data.joinCode
      ? await shareLink(
          "Rejoins la soirée Deezy",
          `Code ${data.joinCode}`,
          `${origin}/join/${data.joinCode}`,
        )
      : await shareLink(data.title, "Notre soirée Deezy", `${origin}/night/${data.id}`);
    if (result === "copied") toast.show(data.joinCode ? "Lien d'invitation copié" : "Lien copié");
    else if (result === "failed") toast.show("Partage impossible sur cet appareil");
  };

  const updateCard = (card: SpaceCard) =>
    night.mutate((d) => ({ ...d, cards: d.cards.map((c) => (c.id === card.id ? card : c)) }));

  const addCard = (card: SpaceCard) => {
    night.mutate((d) => ({
      ...d,
      cards: [card, ...d.cards],
      photoCount: d.photoCount + (card.kind === "photo" ? 1 : 0),
    }));
    setTab("space");
  };

  const pin = async () => {
    if (!picked || typeof picked.id !== "number" || !me.id) return;
    setPinning(true);
    try {
      addCard(
        await memoriesApi.addCard({
          deezyId: me.id,
          kind: "track",
          nightId: data.id,
          trackId: picked.id,
        }),
      );
      setPicked(null);
      toast.show("Titre épinglé dans le Space");
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Ajout impossible");
    } finally {
      setPinning(false);
    }
  };

  const saveAll = async () => {
    const ok = await editor.save();
    toast.show(ok ? "Space enregistré" : "Certaines modifications n'ont pas été enregistrées");
    return ok;
  };

  return (
    <>
      <MemoryShell tone="night" editing={editor.editing} tab="nights">
        <EntityHeader
          left={
            <RoundButton
              label={data.joinCode ? "Inviter à la soirée" : "Partager la soirée"}
              onClick={() => void share()}
            >
              {data.joinCode ? <InviteIcon /> : <ShareIcon />}
            </RoundButton>
          }
          right={
            data.replay && data.trackCount > 0 ? (
              <RoundButton label="Voir le Wrapped de la soirée" href={`/night/${data.id}/wrapped`}>
                <StoriesIcon />
              </RoundButton>
            ) : undefined
          }
          avatar={
            data.cover ? (
              <img src={data.cover} alt="" className="h-full w-full object-cover" />
            ) : (
              <NightThumbFallback />
            )
          }
          stickers={data.stickers}
          editing={editor.editing}
          title={data.title}
          subtitle={`${nightDate(data.startedAt)} · ${plural(data.guestCount, "invité", "invités")}`}
        >
          <GuestStack guests={data.guests} onOpen={() => setGuestsOpen(true)} />
        </EntityHeader>

        <NowPlayingPill
          playing={data.nowPlaying}
          empty="La musique démarre dans un instant"
          caption={
            data.joinCode ? (
              <LiveCaption live label={`code ${data.joinCode}`} />
            ) : data.peakUnisson != null ? (
              <>
                Dernier titre de la soirée · pic d&apos;Unisson
                <span className="tabular font-semibold text-text">{data.peakUnisson}</span>
              </>
            ) : (
              "Dernier titre de la soirée"
            )
          }
        />

        <Segmented
          value={tab}
          onChange={setTab}
          options={[
            { id: "recent", label: "Récent" },
            { id: "space", label: "Space" },
          ]}
        />

        <TabPanel key={tab}>
          {tab === "recent" ? (
            data.tracks.length === 0 ? (
              <EmptyState
                title={live ? "La musique arrive" : "Aucun titre enregistré"}
                body={
                  live
                    ? "Les titres joués ce soir s'affichent ici au fur et à mesure."
                    : "Cette soirée s'est terminée avant le premier titre."
                }
                action={
                  data.joinCode && !member ? (
                    <PillLink href={`/join/${data.joinCode}`}>Rejoindre la soirée</PillLink>
                  ) : undefined
                }
              />
            ) : (
              <>
                <SectionHead
                  title="Titres écoutés"
                  action={
                    data.tracks.length > SHOWN ? (
                      <TextAction onClick={() => setShowAll((v) => !v)}>
                        {showAll ? "Réduire" : "Tout voir"}
                      </TextAction>
                    ) : undefined
                  }
                />
                <StaggerList className="mt-2">
                  {tracks.map((track, i) => {
                    const chip = trackChip(track, live, now);
                    const thumb = <CoverThumb covers={[track.coverProxy || track.cover]} />;
                    const chipNode = chip ? <TimeChip>{chip}</TimeChip> : undefined;
                    if (!member) {
                      return (
                        <Row
                          key={track.id ?? i}
                          href={track.deezerUrl}
                          external
                          thumb={thumb}
                          title={track.title}
                          subtitle={track.artist}
                          chip={chipNode}
                        />
                      );
                    }
                    return (
                      <motion.li
                        key={track.id ?? i}
                        variants={ITEM}
                        whileTap={{ scale: 0.98 }}
                        transition={TAP}
                      >
                        <button
                          type="button"
                          onClick={() => setPicked(track)}
                          className="-mx-2 flex w-[calc(100%+1rem)] items-center gap-3.5 rounded-xl px-2 py-2 text-left transition-colors duration-quick active:bg-white/[0.06]"
                        >
                          {thumb}
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-semibold leading-tight">
                              {track.title}
                            </span>
                            <span className="mt-0.5 block truncate text-sm text-muted">
                              {track.artist}
                            </span>
                          </span>
                          {chipNode}
                        </button>
                      </motion.li>
                    );
                  })}
                </StaggerList>
                <BigWordStrip
                  word="unisson"
                  colorClass="text-purple"
                  label="Les trois moments les plus à l'unisson"
                  items={data.topMoments.slice(0, 3).map((m, i) => ({
                    key: `${m.trackId ?? m.title}-${i}`,
                    cover: m.coverProxy || m.cover,
                    title: `${m.title}, ${m.artist}`,
                    badge: `${m.peakUnisson}`,
                  }))}
                />
                {/* Le classement de Tom (podium des plus impliqués), repris tel quel du replay */}
                {(data.replay?.podium?.length ?? 0) > 0 && (
                  <section aria-label="Classement de la soirée" className="mt-9">
                    <SectionHead title="Classement de la soirée" />
                    <p className="mt-1 text-xs text-muted">
                      Synchro avec le groupe et mouvement, à parts égales
                    </p>
                    <motion.div
                      className="mt-4 overflow-hidden rounded-[28px] bg-white/[0.06] px-3 pt-12"
                      initial={{ opacity: 0, y: 28 }}
                      whileInView={{ opacity: 1, y: 0 }}
                      viewport={{ once: true, amount: 0.3 }}
                      transition={{ duration: 0.5, ease: EASE_OUT }}
                    >
                      <div className="origin-bottom scale-[1.3]">
                        <Podium podium={data.replay?.podium ?? []} tone="story" />
                      </div>
                    </motion.div>
                  </section>
                )}
              </>
            )
          ) : (
            <SpaceSection
              editor={{ ...editor, save: saveAll }}
              me={me.id}
              canAdd={member}
              target={target}
              nightId={data.id}
              people={data.guests}
              tracks={data.tracks}
              playing={data.nowPlaying}
              empty={{
                title: "Aucune photo pour l'instant",
                body: member
                  ? "Touche le + pour ajouter la première photo de la soirée."
                  : "Les photos des invités apparaîtront ici.",
              }}
              onUpdate={updateCard}
              onAdded={addCard}
              notify={toast.show}
            />
          )}
        </TabPanel>
      </MemoryShell>

      <BottomSheet
        open={guestsOpen}
        onClose={() => setGuestsOpen(false)}
        label="Participants de la soirée"
        height="68dvh"
      >
        <h2 className="px-5 pt-1 text-2xl font-extrabold leading-none">
          {plural(data.guests.length, "participant", "participants")}
        </h2>
        <ul className="mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {data.guests.map((g, i) => (
            <Row
              key={g.guestId ?? g.deezyId ?? `${g.name}-${i}`}
              href={g.deezyId ? (g.deezyId === me.id ? "/deezy" : `/u/${g.deezyId}`) : null}
              thumb={<DeezyTile person={g} className="h-[52px] w-[52px] shrink-0 rounded-2xl" />}
              title={g.deezyId === me.id ? `${g.name} (toi)` : g.name}
              subtitle={g.sync != null ? `Synchro ${g.sync} %` : undefined}
              chip={g.deezyId ? <TimeChip>Profil</TimeChip> : undefined}
            />
          ))}
        </ul>
      </BottomSheet>

      <BottomSheet
        open={picked !== null}
        onClose={() => setPicked(null)}
        label="Actions sur le titre"
        height="auto"
      >
        {picked && (
          <div className="px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-2">
            <div className="flex items-center gap-4">
              <CoverThumb covers={[picked.coverProxy || picked.cover]} size={64} />
              <div className="min-w-0">
                <p className="truncate text-lg font-extrabold leading-tight">{picked.title}</p>
                <p className="truncate text-sm text-muted">{picked.artist}</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => void pin()}
              disabled={pinning || typeof picked.id !== "number"}
              className="mt-6 h-14 w-full rounded-full bg-white text-base font-bold text-black transition-transform duration-quick enabled:active:scale-[0.98] disabled:opacity-60"
            >
              {pinning ? "Ajout…" : "Épingler dans le Space"}
            </button>
            {picked.deezerUrl && (
              <a
                href={picked.deezerUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-2 grid h-12 w-full place-items-center rounded-full text-sm font-bold text-white transition-colors duration-quick hover:bg-white/[0.06]"
              >
                Écouter sur Deezer
              </a>
            )}
          </div>
        )}
      </BottomSheet>

      <Toast message={toast.message} />
    </>
  );
}
