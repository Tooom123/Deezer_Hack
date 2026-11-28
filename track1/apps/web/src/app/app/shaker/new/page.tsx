"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AppShell, Avatar, ShakerWord } from "@/components/deezer/AppShell";
import { GROUPS, PLATFORM_COLOR, store, useDemoStore } from "@/components/deezer/data";
import { IconCheck, IconChevronLeft, IconShare } from "@/components/deezer/icons";

/** Création d'un groupe : c'est ici que l'invité d'hier devient l'hôte de demain. */
export default function ShakerNewGroup() {
  const account = useDemoStore(store.account);
  const nights = useDemoStore(store.nights) ?? [];
  const [name, setName] = useState("");
  const [invited, setInvited] = useState<string[]>([]);
  const [shared, setShared] = useState(false);

  useEffect(() => {
    if (account && !name) setName(`Soirée chez ${account.name}`);
  }, [account, name]);

  const last = nights[0];
  // Ceux de la dernière soirée (groupe d'origine), sans soi-même.
  const suggestions = GROUPS[0]!.members.filter((m) => m.name !== account?.name);

  async function share() {
    const url = `${window.location.origin}/app/shaker`;
    try {
      if (navigator.share) await navigator.share({ title: name, text: "Rejoins mon groupe Shaker", url });
      else await navigator.clipboard.writeText(url);
    } catch {
      /* partage annulé */
    }
    setShared(true);
  }

  return (
    <AppShell>
      <header className="flex items-center gap-3 px-4 pt-[max(1rem,env(safe-area-inset-top))]">
        <Link href="/app/shaker" aria-label="Retour" className="-ml-1 p-1">
          <IconChevronLeft size={26} />
        </Link>
        <ShakerWord className="text-xl" />
      </header>

      <div className="px-4 pt-6">
        <h1 className="text-3xl font-extrabold leading-tight">Crée ton groupe</h1>
        <p className="mt-2 text-muted">
          Jusqu&apos;à 15 amis. Chacun importe ses goûts depuis son app, sans installer Deezer.
        </p>

        <label className="mt-6 block text-sm font-semibold text-muted" htmlFor="gname">
          Nom du groupe
        </label>
        <input
          id="gname"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="mt-2 h-12 w-full rounded-field bg-surface px-4 text-base font-semibold outline-none focus-visible:ring-2 focus-visible:ring-accent-text"
        />
      </div>

      {last && (
        <section className="mt-8 px-4">
          <h2 className="text-lg font-extrabold">Ils étaient avec toi chez {last.host}</h2>
          <ul className="mt-3 space-y-2">
            {suggestions.map((m) => {
              const on = invited.includes(m.name);
              return (
                <li key={m.name} className="flex items-center gap-3 rounded-beat bg-raised p-3">
                  <Avatar member={m} size={40} />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">{m.name}</p>
                    <p className="flex items-center gap-1.5 text-xs text-muted">
                      <span className="h-2 w-2 rounded-full" style={{ background: PLATFORM_COLOR[m.platform] }} />
                      {m.platform}
                    </p>
                  </div>
                  <button
                    onClick={() => setInvited((v) => (on ? v.filter((x) => x !== m.name) : [...v, m.name]))}
                    className={`h-9 rounded-chip px-4 text-sm font-bold ${on ? "bg-surface text-text" : "bg-purple text-white"}`}
                  >
                    {on ? (
                      <span className="flex items-center gap-1">
                        <IconCheck size={16} /> Invité
                      </span>
                    ) : (
                      "Inviter"
                    )}
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <div className="mt-8 space-y-3 px-4">
        <button
          onClick={share}
          className="flex h-12 w-full items-center justify-center gap-2 rounded-chip bg-white font-bold text-black"
        >
          <IconShare size={20} /> {shared ? "Lien partagé" : "Partager le lien d'invitation"}
        </button>
        {(shared || invited.length > 0) && (
          <p className="rise-in text-center text-sm text-muted">
            {invited.length > 0 ? `${invited.length} invitation${invited.length > 1 ? "s" : ""} envoyée${invited.length > 1 ? "s" : ""}. ` : ""}
            Le mix se crée dès que tes amis ont importé leurs goûts.
          </p>
        )}
      </div>
    </AppShell>
  );
}
