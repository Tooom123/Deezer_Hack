"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { InDeezerApp } from "@/components/memories/parts";
import { AppShell } from "./AppShell";
import { hasDeezerAccount } from "./data";

/**
 * Le Space (profil d'un ami, souvenirs, récap d'une soirée) vit dans l'app Deezer : même navigation,
 * sans sa propre barre d'onglets, et mon profil y est celui du compte (`/app/profile`). Sur le
 * téléphone d'un invité qui n'a pas encore Deezer, il reste seul à l'écran : c'est la page qui lui
 * donne envie de garder sa soirée.
 */
export function SpaceFrame({ children }: { children: ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const [inApp, setInApp] = useState<boolean | null>(null);
  useEffect(() => setInApp(hasDeezerAccount()), []);
  const ownProfile = inApp === true && path === "/deezy";
  useEffect(() => {
    if (ownProfile) router.replace("/app/profile");
  }, [ownProfile, router]);
  if (inApp === null || ownProfile) return null;
  if (!inApp) return children;
  return (
    <AppShell>
      <InDeezerApp.Provider value>{children}</InDeezerApp.Provider>
    </AppShell>
  );
}
