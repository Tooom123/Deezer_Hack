import type { Metadata, Viewport } from "next";
import { displayFace, textFace } from "@/design/fonts";
import { brand } from "@/design/tokens";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Deezy — imaginé pour Deezer", template: "%s · Deezy" },
  description:
    "Le DJ de soirée qui écoute la salle : il mesure quand vous dansez ensemble et choisit la suite avec les goûts de tous.",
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
      <body>{children}</body>
    </html>
  );
}
