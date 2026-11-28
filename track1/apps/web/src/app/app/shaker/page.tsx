"use client";

import Link from "next/link";
import { AppShell, Avatar, NewBadge, ShakerWord } from "@/components/deezer/AppShell";
import { GROUPS, PLATFORM_COLOR, store, useDemoStore } from "@/components/deezer/data";
import { IconChevronLeft, IconChevronRight, IconPlus } from "@/components/deezer/icons";

export default function ShakerHome() {
  const account = useDemoStore(store.account);
  const isGuest = account?.plan === "free";
  const groups = isGuest ? [] : GROUPS;

  return (
    <AppShell>
      <header className="flex items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href="/app/explore" aria-label="Retour" className="-ml-1 p-1">
          <IconChevronLeft size={26} />
        </Link>
      </header>

      <div className="px-4 pt-3">
        <ShakerWord live className="text-[2.6rem] leading-none" />
        <p className="mt-3 max-w-[32ch] text-base text-muted">
          Shaker mélange les goûts de ton groupe, quelle que soit leur app. Shaker Live en fait une
          soirée : la salle choisit l&apos;ordre en bougeant.
        </p>
      </div>

      <div className="mt-5 flex flex-wrap gap-2 px-4">
        {(Object.keys(PLATFORM_COLOR) as (keyof typeof PLATFORM_COLOR)[]).map((p) => (
          <span key={p} className="flex items-center gap-1.5 rounded-chip bg-raised px-3 py-1.5 text-xs font-semibold">
            <span className="h-2 w-2 rounded-full" style={{ background: PLATFORM_COLOR[p] }} />
            {p}
          </span>
        ))}
      </div>

      <h2 className="mt-8 px-4 text-xl font-extrabold">Tes groupes</h2>
      <ul className="mt-3 space-y-2 px-4">
        {groups.map((g, i) => (
          <li key={g.id}>
            <Link href={`/app/shaker/${g.id}`} className="flex items-center gap-3 rounded-beat bg-raised p-3">
              <div className="flex -space-x-3">
                {g.members.slice(0, 3).map((m) => (
                  <Avatar key={m.name} member={m} size={40} ring />
                ))}
              </div>
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-2 truncate font-bold">
                  {g.name} {i === 0 && <NewBadge />}
                </p>
                <p className="text-sm text-muted">
                  {g.members.length} membres · {g.compat} % compatibles
                </p>
              </div>
              <IconChevronRight size={20} className="text-muted" />
            </Link>
          </li>
        ))}
        {groups.length === 0 && (
          <li className="rounded-beat bg-raised p-4 text-sm text-muted">
            Pas encore de groupe. Crée le premier et invite ceux de ta dernière soirée.
          </li>
        )}
      </ul>

      <div className="px-4">
        <Link
          href="/app/shaker/new"
          className="mt-4 flex h-12 items-center justify-center gap-2 rounded-chip bg-white font-bold text-black"
        >
          <IconPlus size={20} /> Créer un groupe
        </Link>
      </div>
    </AppShell>
  );
}
