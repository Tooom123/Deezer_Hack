"use client";

import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { memoriesApi, shareLink, type PhotoTarget } from "@/lib/memories";
import { namesLabel, timeAgo } from "@/lib/timeAgo";
import { DeezySettings } from "./DeezySettings";
import { useMe, useNow, useResource, useToast } from "./hooks";
import { BackIcon, GearIcon, NightsIcon, ShareIcon } from "./icons";
import { StaggerList, TabPanel } from "./motion";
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
import { useSpaceEditor } from "./Space";
import { SpaceSection } from "./SpaceSection";
import { StickerSheet } from "./StickerSheet";
import type { NightBrief, ProfileFeed, SpaceCard } from "./types";

type Tab = "recent" | "space";
const NO_CARDS: SpaceCard[] = [];
const SHOWN = 3;

function nightSubtitle(night: NightBrief, profileId: string): string {
  const others = night.guests.filter((g) => g.deezyId !== profileId).map((g) => g.name);
  const hidden = Math.max(0, night.guestCount - night.guests.length);
  if (others.length === 0) return "en solo";
  const label = namesLabel(others);
  return `avec ${hidden > 0 && !label.includes("+") ? `${label} +${hidden}` : label}`;
}

export function NightThumbFallback() {
  return (
    <span className="grid h-full w-full place-items-center bg-purple-900 text-purple-200">
      <NightsIcon size={24} />
    </span>
  );
}

/**
 * Profil d'un invité : son Deezy et ses stickers, ce qu'il écoute, ses soirées récentes
 * (RÉCENT) et ses photos, titres et mots (SPACE). Sans `deezyId`, c'est mon profil.
 */
export function ProfileScreen({
  deezyId,
  title,
  subtitle,
  recentExtra,
}: {
  deezyId?: string;
  /** dans l'app Deezer : le nom et la formule du compte remplacent ceux du Space */
  title?: string;
  subtitle?: string;
  /** suite de l'onglet Récent (soirées organisées, playlists du compte Deezer) */
  recentExtra?: ReactNode;
}) {
  const me = useMe();
  const profileId = deezyId ?? me.id;
  const own = !deezyId || deezyId === me.id;
  const feed = useResource<ProfileFeed>(profileId ? `feed:${profileId}` : null, () =>
    memoriesApi.feed(profileId ?? "", me.id),
  );
  const toast = useToast();
  const now = useNow();
  const [tab, setTab] = useState<Tab>("recent");
  const [showAll, setShowAll] = useState(false);
  const [settings, setSettings] = useState(false);
  const [stickerSlot, setStickerSlot] = useState<number | null>(null);

  const data = feed.data;
  const refresh = feed.refresh;
  const editor = useSpaceEditor(data?.cards ?? NO_CARDS, own ? me.id : null, refresh);

  // Le profil d'un ami se recharge quand mon identité est connue (mes réactions s'y affichent).
  useEffect(() => {
    if (deezyId && me.id) void refresh();
  }, [deezyId, me.id, refresh]);

  if (!data) {
    return (
      <MemoryShell tone="profile" tab={own ? "profile" : "friends"}>
        {feed.error || (own && me.failed) ? (
          <LoadError
            message={feed.error ?? "Deezy ne répond pas. Vérifie ta connexion."}
            onRetry={() => (me.failed ? me.retry() : void refresh())}
          />
        ) : (
          <HeaderSkeleton />
        )}
      </MemoryShell>
    );
  }

  const { profile, nights } = data;
  const live = nights.find((n) => n.live);
  const target: PhotoTarget | null =
    !own || !me.id
      ? null
      : live
        ? { kind: "night", nightId: live.id, deezyId: me.id }
        : { kind: "profile", deezyId: me.id };
  const people = [
    { deezyId: profile.id, name: profile.name, ...personLook(profile.dna) },
    ...data.friends,
  ];

  const share = async () => {
    const url = `${window.location.origin}/u/${profile.id}`;
    const result = await shareLink(`${profile.name} sur Deezy`, "Mes soirées Deezy", url);
    if (result === "copied") toast.show("Lien du profil copié");
    else if (result === "failed") toast.show("Partage impossible sur cet appareil");
  };

  const saveAll = async () => {
    const ok = await editor.save();
    toast.show(ok ? "Space enregistré" : "Certaines modifications n'ont pas été enregistrées");
  };

  const pickAvatarSticker = (value: string) => {
    if (stickerSlot === null) return;
    const next = [...profile.stickers];
    next[stickerSlot] = value;
    setStickerSlot(null);
    feed.mutate((d) => ({ ...d, profile: { ...d.profile, stickers: next } }));
    memoriesApi.setStickers(profile.id, next).catch(() => {
      toast.show("Sticker non enregistré");
      void refresh();
    });
  };

  const updateCard = (card: SpaceCard) =>
    feed.mutate((d) => ({
      ...d,
      cards: d.cards.map((c) => (c.id === card.id ? card : c)),
      updates: d.updates.map((c) => (c.id === card.id ? card : c)),
    }));

  const visible = showAll ? nights : nights.slice(0, SHOWN);

  return (
    <>
      <MemoryShell tone="profile" editing={false} tab={own ? "profile" : "friends"}>
        <EntityHeader
          left={
            own ? (
              <RoundButton label="Partager mon profil" onClick={() => void share()}>
                <ShareIcon />
              </RoundButton>
            ) : (
              <RoundButton label="Retour aux amis" href="/deezy/friends">
                <BackIcon />
              </RoundButton>
            )
          }
          right={
            own ? (
              <RoundButton label="Réglages de mon Deezy" onClick={() => setSettings(true)}>
                <GearIcon />
              </RoundButton>
            ) : (
              <RoundButton label="Partager ce profil" onClick={() => void share()}>
                <ShareIcon />
              </RoundButton>
            )
          }
          avatar={<DeezyTile person={profile} className="h-full w-full" />}
          stickers={profile.stickers}
          editing={false}
          onSticker={own && editor.editing ? setStickerSlot : undefined}
          title={title ?? profile.name}
          subtitle={subtitle ?? `@${profile.handle}`}
        />

        <NowPlayingPill
          playing={data.nowPlaying}
          empty="La musique démarre à ta première soirée"
          caption={
            data.nowPlaying?.nightId ? (
              <Link
                href={`/night/${data.nowPlaying.nightId}`}
                className="flex items-center gap-1.5 rounded-full px-2 py-0.5 transition-colors duration-quick hover:bg-white/[0.06]"
              >
                <LiveCaption
                  live={data.nowPlaying.live}
                  label={data.nowPlaying.nightTitle ?? "Soirée Deezy"}
                />
              </Link>
            ) : undefined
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
            nights.length === 0 ? (
              (recentExtra ?? (
                <EmptyState
                  title={own ? "Ta première soirée apparaîtra ici" : "Pas encore de soirée"}
                  body={
                    own
                      ? "Rejoins une soirée avec le code affiché sur la Scène : elle s'ajoute toute seule."
                      : `${profile.name} n'a pas encore fait de soirée Deezy.`
                  }
                  action={
                    own ? <PillLink href="/app/party">Rejoindre une soirée</PillLink> : undefined
                  }
                />
              ))
            ) : (
              <>
                <SectionHead
                  title="Soirées récentes"
                  action={
                    nights.length > SHOWN ? (
                      <TextAction onClick={() => setShowAll((v) => !v)}>
                        {showAll ? "Réduire" : "Tout voir"}
                      </TextAction>
                    ) : undefined
                  }
                />
                <StaggerList className="mt-2">
                  {visible.map((night) => (
                    <Row
                      key={night.id}
                      href={`/night/${night.id}`}
                      thumb={
                        <CoverThumb
                          covers={night.covers.length >= 4 ? night.covers : [night.cover]}
                          fallback={<NightThumbFallback />}
                        />
                      }
                      title={night.title}
                      subtitle={nightSubtitle(night, profile.id)}
                      chip={
                        <TimeChip live={night.live}>
                          {night.live ? "En direct" : timeAgo(night.lastAt ?? night.startedAt, now)}
                        </TimeChip>
                      }
                    />
                  ))}
                </StaggerList>
                <BigWordStrip
                  word="favoris"
                  colorClass="text-acid"
                  label="Titres favoris en soirée"
                  items={data.favorites.map((t) => ({
                    key: t.id ?? t.title,
                    cover: t.coverProxy || t.cover,
                    title: `${t.title}, ${t.artist}`,
                  }))}
                />
                {recentExtra}
              </>
            )
          ) : (
            <SpaceSection
              editor={{ ...editor, save: async () => (await saveAll(), true) }}
              me={me.id}
              canAdd={own}
              target={target}
              nightId={live?.id ?? null}
              people={people}
              tracks={data.favorites}
              playing={live ? data.nowPlaying : null}
              empty={{
                title: own ? "Ton Space est vide" : "Rien dans ce Space",
                body: own
                  ? "Touche le + pour ajouter une première photo de soirée."
                  : `${profile.name} n'a encore rien ajouté.`,
              }}
              onUpdate={updateCard}
              onAdded={(card) => {
                feed.mutate((d) => ({
                  ...d,
                  cards: [card, ...d.cards],
                  updates: [card, ...d.updates],
                }));
                setTab("space");
              }}
              notify={toast.show}
            />
          )}
        </TabPanel>
      </MemoryShell>

      {own && (
        <DeezySettings
          open={settings}
          onClose={() => setSettings(false)}
          profile={profile}
          onSaved={refresh}
          notify={toast.show}
        />
      )}
      <StickerSheet
        open={stickerSlot !== null}
        onClose={() => setStickerSlot(null)}
        title="Choisir un sticker pour mon profil"
        people={people}
        tracks={data.favorites}
        onPick={pickAvatarSticker}
      />
      <Toast message={toast.message} />
    </>
  );
}

function personLook(dna: ProfileFeed["profile"]["dna"]) {
  return { primary: dna.primary ?? "#A238FF", shape: dna.shape ?? "bulle", dna };
}
