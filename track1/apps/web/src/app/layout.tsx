import type { Metadata, Viewport } from "next";
import { displayFace, textFace } from "@/design/fonts";
import { brand } from "@/design/tokens";
import { SiteBeat } from "@/components/ui/SiteBeat";
import { MotionProvider } from "@/components/ui/motion";
import "./globals.css";
import { existsSync } from "node:fs";
import { join } from "node:path";

/**
 * Police Deezer (Deezer Sans, non distribuée) : prise si elle est installée sur la machine, ou
 * si son fichier est déposé dans public/fonts/ (DeezerSans.woff2 / .otf / .ttf). Sinon, la
 * police de remplacement (design/fonts.ts) prend le relais, sans requête en erreur.
 */
function deezerFontFace(): string {
  const files = ["DeezerSans.woff2", "DeezerSans.woff", "DeezerSans.otf", "DeezerSans.ttf"];
  const urls = files
    .filter((f) => existsSync(join(process.cwd(), "public", "fonts", f)))
    .map((f) => `url("/fonts/${f}")`);
  const src = ['local("Deezer Sans")', 'local("DeezerSans")', ...urls].join(", ");
  return `@font-face{font-family:"Deezer Sans";src:${src};font-weight:100 900;font-display:swap;}`;
}

export const metadata: Metadata = {
  title: { default: "Deezy", template: "%s · Deezy" },
  description:
    "Vous faites la fête, Deezy fait le reste : le DJ qui met la musique de tout le monde, anime la soirée et en garde le souvenir.",
  manifest: "/manifest.webmanifest",
  applicationName: "Deezy",
  appleWebApp: { capable: true, title: "Deezy", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon.svg", apple: "/icon.svg" },
};

export const viewport: Viewport = {
  themeColor: brand.black,
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="fr" className={`${displayFace.variable} ${textFace.variable}`}>
      <head>
        <style dangerouslySetInnerHTML={{ __html: deezerFontFace() }} />
      </head>
      <body>
        <SiteBeat />
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
