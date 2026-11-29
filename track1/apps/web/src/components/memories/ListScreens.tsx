"use client";

import Link from "next/link";
import { memoriesApi } from "@/lib/memories";
import { namesLabel, timeAgo } from "@/lib/timeAgo";
import { useMe, useNow, useResource } from "./hooks";
import { StaggerList } from "./motion";
import {
  CoverThumb,
  DeezyTile,
  EmptyState,
  ListSkeleton,
  LoadError,
  MemoryShell,
  PillLink,
  Row,
  ScreenTitle,
  TimeChip,
} from "./parts";
import { NightThumbFallback } from "./ProfileScreen";
import type { ProfileFeed } from "./types";

function useMyFeed() {
  const me = useMe();
  const feed = useResource<ProfileFeed>(me.id ? `feed:${me.id}` : null, () =>
    memoriesApi.feed(me.id ?? "", me.id),
  );
  return { me, feed };
}

function plural(n: number, one: string, many: string): string {
  return `${n} ${n > 1 ? many : one}`;
}

/** Amis : celles et ceux avec qui j'ai partagé une soirée, les plus fréquents d'abord. */
export function FriendsScreen() {
  const { me, feed } = useMyFeed();
  const now = useNow();
  const data = feed.data;
  return (
    <MemoryShell tone="profile" tab="friends">
      <ScreenTitle title="Amis" />
      {!data ? (
        feed.error || me.failed ? (
          <LoadError
            message={feed.error ?? "Deezy ne répond pas. Vérifie ta connexion."}
            onRetry={() => (me.failed ? me.retry() : void feed.refresh())}
          />
        ) : (
          <ListSkeleton rows={5} />
        )
      ) : data.friends.length === 0 ? (
        <EmptyState
          title="Tes amis de soirée arrivent ici"
          body="Dès que tu partages une soirée avec quelqu'un, son Deezy s'ajoute à cette liste."
          action={<PillLink href="/app/party">Rejoindre une soirée</PillLink>}
        />
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">
            {plural(data.friends.length, "personne croisée", "personnes croisées")} en soirée
          </p>
          <StaggerList className="mt-4">
            {data.friends.map((friend) => (
              <Row
                key={friend.deezyId}
                href={`/u/${friend.deezyId}`}
                thumb={
                  <DeezyTile person={friend} className="h-[52px] w-[52px] shrink-0 rounded-2xl" />
                }
                title={friend.name}
                subtitle={`@${friend.handle} · vu ${timeAgo(friend.lastAt, now)}`}
                chip={<TimeChip>{plural(friend.nights, "soirée", "soirées")}</TimeChip>}
              />
            ))}
          </StaggerList>
        </>
      )}
    </MemoryShell>
  );
}

/** Soirées : tout mon historique, la plus récente d'abord. */
export function NightsScreen() {
  const { me, feed } = useMyFeed();
  const now = useNow();
  const data = feed.data;
  return (
    <MemoryShell tone="night" tab="nights">
      <ScreenTitle
        title="Soirées"
        action={
          <Link
            href="/"
            className="mb-0.5 inline-flex h-9 items-center rounded-full bg-white/10 px-4 text-sm font-semibold text-white transition-colors duration-quick hover:bg-white/15"
          >
            Rejoindre
          </Link>
        }
      />
      {!data ? (
        feed.error || me.failed ? (
          <LoadError
            message={feed.error ?? "Deezy ne répond pas. Vérifie ta connexion."}
            onRetry={() => (me.failed ? me.retry() : void feed.refresh())}
          />
        ) : (
          <ListSkeleton rows={5} />
        )
      ) : data.nights.length === 0 ? (
        <EmptyState
          title="Ta première soirée apparaîtra ici"
          body="Rejoins une soirée avec le code affiché sur la Scène : elle s'ajoute toute seule."
          action={<PillLink href="/app/party">Rejoindre une soirée</PillLink>}
        />
      ) : (
        <>
          <p className="mt-2 text-sm text-muted">
            {plural(data.nights.length, "soirée", "soirées")} ensemble
          </p>
          <StaggerList className="mt-4">
            {data.nights.map((night) => {
              const others = night.guests
                .filter((g) => g.deezyId !== data.profile.id)
                .map((g) => g.name);
              const details = [
                others.length ? `avec ${namesLabel(others)}` : "en solo",
                night.trackCount ? plural(night.trackCount, "titre", "titres") : null,
                night.photoCount ? plural(night.photoCount, "photo", "photos") : null,
              ].filter(Boolean);
              return (
                <Row
                  key={night.id}
                  href={`/night/${night.id}`}
                  thumb={
                    <CoverThumb
                      covers={night.covers.length >= 4 ? night.covers : [night.cover]}
                      size={60}
                      fallback={<NightThumbFallback />}
                    />
                  }
                  title={night.title}
                  subtitle={details.join(" · ")}
                  chip={
                    <TimeChip live={night.live}>
                      {night.live ? "En direct" : timeAgo(night.lastAt ?? night.startedAt, now)}
                    </TimeChip>
                  }
                />
              );
            })}
          </StaggerList>
        </>
      )}
    </MemoryShell>
  );
}
