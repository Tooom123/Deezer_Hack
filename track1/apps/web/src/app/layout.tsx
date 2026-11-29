import type { Metadata, Viewport } from "next";
import { displayFace, textFace } from "@/design/fonts";
import { brand } from "@/design/tokens";
import { SiteBeat } from "@/components/ui/SiteBeat";
import { MotionProvider } from "@/components/ui/motion";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Deezy — imaginé pour Deezer", template: "%s · Deezy" },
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
      <body>
        <SiteBeat />
        <MotionProvider>{children}</MotionProvider>
      </body>
    </html>
  );
}
