"use client";

import { useCallback, useState } from "react";
import { memoriesApi, type PhotoTarget } from "@/lib/memories";
import { useMe, useResource, useToast } from "./hooks";
import { MomentViewer } from "./MomentViewer";
import { EmptyState, HeaderSkeleton, LoadError, MemoryShell, PillLink, Toast } from "./parts";
import { PhotoComposer } from "./Space";
import type { ProfileFeed, SpaceCard } from "./types";

/**
 * Accueil : le fil des derniers moments de mes soirées, un par un, avec la roue de
 * réactions. On peut répondre par une photo ou un mot, rangés dans la même soirée.
 */
export function FeedScreen() {
  const me = useMe();
  const feed = useResource<ProfileFeed>(me.id ? `feed:${me.id}` : null, () =>
    memoriesApi.feed(me.id ?? "", me.id),
  );
  const toast = useToast();
  const [reply, setReply] = useState<{ file: File; target: PhotoTarget } | null>(null);
  const data = feed.data;
  const mutate = feed.mutate;

  const updateCard = useCallback(
    (card: SpaceCard) =>
      mutate((d) => ({
        ...d,
        updates: d.updates.map((c) => (c.id === card.id ? card : c)),
        cards: d.cards.map((c) => (c.id === card.id ? card : c)),
      })),
    [mutate],
  );

  const addCard = (card: SpaceCard) =>
    mutate((d) => ({ ...d, updates: [card, ...d.updates], cards: [card, ...d.cards] }));

  const targetFor = (card: SpaceCard): PhotoTarget | null => {
    if (!me.id) return null;
    return card.nightId
      ? { kind: "night", nightId: card.nightId, deezyId: me.id }
      : { kind: "profile", deezyId: me.id };
  };

  const addWord = async (text: string, card: SpaceCard) => {
    if (!me.id) return;
    try {
      addCard(
        await memoriesApi.addCard({ deezyId: me.id, kind: "quote", nightId: card.nightId, text }),
      );
      toast.show("Mot ajouté au Space");
    } catch (err) {
      toast.show(err instanceof Error ? err.message : "Ajout impossible");
    }
  };

  return (
    <>
      <MemoryShell tone="feed" tab="feed">
        {!data ? (
          feed.error || me.failed ? (
            <LoadError
              message={feed.error ?? "Deezy ne répond pas. Vérifie ta connexion."}
              onRetry={() => (me.failed ? me.retry() : void feed.refresh())}
            />
          ) : (
            <HeaderSkeleton rows={0} />
          )
        ) : data.updates.length === 0 ? (
          <EmptyState
            title="Rien de neuf pour l'instant"
            body="Les photos et les mots de tes soirées arrivent ici, dès la première."
            action={<PillLink href="/app/party">Rejoindre une soirée</PillLink>}
          />
        ) : (
          <MomentViewer
            cards={data.updates}
            me={me.id}
            onUpdate={updateCard}
            people={data.friends}
            tracks={data.favorites}
            onPhoto={(file, card) => {
              const target = targetFor(card);
              if (target) setReply({ file, target });
            }}
            onText={(text, card) => void addWord(text, card)}
          />
        )}
      </MemoryShell>

      {reply && (
        <PhotoComposer
          file={reply.file}
          upload={(photo, caption) => memoriesApi.uploadPhoto(reply.target, photo, caption)}
          onCancel={() => setReply(null)}
          onDone={(card) => {
            setReply(null);
            addCard(card);
            toast.show("Photo ajoutée au Space");
          }}
        />
      )}
      <Toast message={toast.message} />
    </>
  );
}
