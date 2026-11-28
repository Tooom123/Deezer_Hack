import type { Metadata } from "next";

export const metadata: Metadata = {
  title: { absolute: "Deezer · Shaker Live" },
  description: "Shaker prépare la soirée, Shaker Live la joue.",
};

export default function DeezerAppLayout({ children }: { children: React.ReactNode }) {
  return children;
}
