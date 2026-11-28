"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import dynamic from "next/dynamic";
import { Signature } from "@/components/ui/primitives";
import { brand, deezyColors } from "@/design/tokens";
import { choreograph } from "@/lib/choreo";
import type { DeezyDNA } from "@/protocol/messages";

type Shape = "bulle" | "haricot" | "goutte";

const DeezySolo3D = dynamic(() => import("@/components/deezy3d/DeezySolo3D"), {
  ssr: false,
  loading: () => null,
});

interface DeezyProfile {
  id: string;
  name: string;
  dna: DeezyDNA;
  xp: number;
  level: number;
  accessories: string[];
  parties: number;
  catalog: Record<string, { label: string; how: string }>;
}

const SHAPES: { id: Shape; label: string }[] = [
  { id: "bulle", label: "Bulle" },
  { id: "haricot", label: "Haricot" },
  { id: "goutte", label: "Goutte" },
];

const STORAGE_KEY = "deezy.profile.id";

export function MyDeezyScreen() {
  const [profile, setProfile] = useState<DeezyProfile | null>(null);
  const [name, setName] = useState("Mon Deezy");
  const [shape, setShape] = useState<Shape>("bulle");
  const [primary, setPrimary] = useState<string>(brand.purple);
  const [saving, setSaving] = useState(false);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const createOrLoad = useCallback(async (existingId?: string | null) => {
    if (existingId) {
      const res = await fetch(`/api/deezy/${encodeURIComponent(existingId)}`);
      if (res.ok) {
        const p = (await res.json()) as DeezyProfile;
        setProfile(p);
        setName(p.name);
        setShape((p.dna.shape as Shape) ?? "bulle");
        setPrimary(p.dna.primary ?? brand.purple);
        return;
      }
    }
    const res = await fetch("/api/deezy", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Invité Deezy", shape: "bulle", primary: brand.purple }),
    });
    if (res.ok) {
      const p = (await res.json()) as DeezyProfile;
      window.localStorage.setItem(STORAGE_KEY, p.id);
      setProfile(p);
      setName(p.name);
      setShape((p.dna.shape as Shape) ?? "bulle");
      setPrimary(p.dna.primary ?? brand.purple);
    }
  }, []);

  useEffect(() => {
    const id = typeof window !== "undefined" ? window.localStorage.getItem(STORAGE_KEY) : null;
    void createOrLoad(id);
  }, [createOrLoad]);

  const save = async (nextName: string, nextShape: Shape, nextPrimary: string) => {
    setSaving(true);
    try {
      const res = await fetch("/api/deezy", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: profile?.id,
          name: nextName.trim() || "Mon Deezy",
          shape: nextShape,
          primary: nextPrimary,
        }),
      });
      if (res.ok) {
        const p = (await res.json()) as DeezyProfile;
        window.localStorage.setItem(STORAGE_KEY, p.id);
        setProfile(p);
        setSavedMsg("Sauvegardé");
        window.setTimeout(() => setSavedMsg(null), 1800);
      }
    } finally {
      setSaving(false);
    }
  };

  const idlePose = useCallback(() => {
    const t = Date.now() / 500;
    return choreograph({
      beats: t,
      bar: Math.floor(t / 4),
      u: 62,
      sync: 0.7,
      energy: 0.48,
      dropped: false,
      salt: 0,
    }).pose;
  }, []);

  const nextLevelXp = profile ? profile.level * 150 : 150;
  const xpPct = profile
    ? Math.min(100, Math.round(((profile.xp % nextLevelXp) / nextLevelXp) * 100))
    : 0;

  return (
    <main className="theme-day min-h-dvh overflow-x-hidden bg-[#FAF9F7] px-4 py-10 text-[#121016] sm:px-8">
      <div className="mx-auto max-w-4xl space-y-8">
        <header className="flex flex-wrap items-end justify-between gap-4 border-b border-black/10 pb-5">
          <div>
            <p
              className="text-xs font-extrabold tracking-[0.16em] uppercase"
              style={{ color: brand.purple }}
            >
              Compagnon musical persistant
            </p>
            <h1 className="font-display mt-1 text-4xl font-black sm:text-5xl">Mon Deezy</h1>
          </div>
          <Link
            href="/"
            className="rounded-full border border-black/15 px-5 py-2.5 text-sm font-bold text-[#121016] transition hover:bg-black/5"
          >
            Rejoindre une soirée
          </Link>
        </header>

        <div className="grid gap-8 md:grid-cols-[320px_1fr]">
          {/* Aperçu 3D + Niveau/XP */}
          <section className="flex flex-col items-center rounded-3xl border border-black/10 bg-[#121016] p-6 text-white shadow-lg">
            <div className="h-64 w-full">
              <DeezySolo3D
                dna={profile ? { ...profile.dna, shape, primary } : undefined}
                pose={idlePose}
                className="h-full w-full"
                title={name}
              />
            </div>

            <div className="mt-4 w-full space-y-2 text-center">
              <h2 className="font-display text-2xl font-black">{name}</h2>
              <div className="flex items-center justify-center gap-3 text-xs font-semibold text-white/75">
                <span
                  className="rounded-full px-3 py-0.5 font-mono font-bold"
                  style={{ background: brand.purple, color: "#FFFFFF" }}
                >
                  Niveau {profile?.level ?? 1}
                </span>
                <span>{profile?.xp ?? 0} XP</span>
                <span>
                  · {profile?.parties ?? 0} soirée{(profile?.parties ?? 0) > 1 ? "s" : ""}
                </span>
              </div>

              <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-white/15">
                <div
                  className="h-full rounded-full transition-all"
                  style={{ width: `${xpPct}%`, background: brand.acid }}
                />
              </div>
            </div>
          </section>

          {/* Personnalisation + ADN + Accessoires */}
          <div className="space-y-6">
            <section className="space-y-4 rounded-3xl border border-black/10 bg-white p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl font-black">Personnalisation</h2>
                {savedMsg && (
                  <span className="text-xs font-bold" style={{ color: brand.purple }}>
                    {savedMsg}
                  </span>
                )}
              </div>

              <div className="space-y-1.5">
                <label htmlFor="deezy-name" className="text-xs font-bold uppercase text-[#6B6578]">
                  Prénom
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    id="deezy-name"
                    type="text"
                    value={name}
                    maxLength={24}
                    onChange={(e) => setName(e.target.value)}
                    className="min-w-0 flex-1 rounded-full border border-black/15 bg-[#FAF9F7] px-4 py-2 text-sm font-semibold focus:border-[#A238FF] focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void save(name, shape, primary)}
                    className="rounded-full px-5 py-2 text-xs font-bold text-white uppercase"
                    style={{ background: brand.purple }}
                  >
                    Enregistrer
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase text-[#6B6578]">Silhouette</p>
                <div className="flex gap-2">
                  {SHAPES.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => {
                        setShape(s.id);
                        void save(name, s.id, primary);
                      }}
                      className={`rounded-full px-4 py-2 text-xs font-bold transition ${
                        shape === s.id
                          ? "text-white"
                          : "border border-black/15 bg-[#FAF9F7] text-[#121016]"
                      }`}
                      style={shape === s.id ? { background: brand.purple } : undefined}
                    >
                      {s.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <p className="text-xs font-bold uppercase text-[#6B6578]">Couleur</p>
                <div className="flex flex-wrap gap-2">
                  {deezyColors.map((c) => (
                    <button
                      key={c}
                      type="button"
                      aria-label={`Choisir la couleur ${c}`}
                      onClick={() => {
                        setPrimary(c);
                        void save(name, shape, c);
                      }}
                      className="h-9 w-9 rounded-full border-2 transition hover:scale-110"
                      style={{
                        background: c,
                        borderColor: primary === c ? "#121016" : "transparent",
                      }}
                    />
                  ))}
                </div>
              </div>
            </section>

            {/* Accessoires débloqués */}
            <section className="rounded-3xl border border-black/10 bg-white p-6">
              <h2 className="font-display text-xl font-black">Accessoires</h2>
              <div className="mt-4 grid gap-3 sm:grid-cols-2">
                {Object.entries(profile?.catalog ?? {}).map(([id, info]) => {
                  const unlocked = (profile?.accessories ?? []).includes(id);
                  return (
                    <div
                      key={id}
                      className={`rounded-2xl border p-3.5 ${
                        unlocked
                          ? "border-[#A238FF]/40 bg-[#A238FF]/5"
                          : "border-black/10 bg-[#FAF9F7] opacity-70"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-bold">{info.label}</span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase"
                          style={{
                            background: unlocked ? brand.purple : "rgba(0,0,0,0.08)",
                            color: unlocked ? "#FFFFFF" : "#6B6578",
                          }}
                        >
                          {unlocked ? "Débloqué" : "Verrouillé"}
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-[#6B6578]">{info.how}</p>
                    </div>
                  );
                })}
              </div>
            </section>
          </div>
        </div>

        <footer className="pb-6 text-center">
          <Signature light />
        </footer>
      </div>
    </main>
  );
}
