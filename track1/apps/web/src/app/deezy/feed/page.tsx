import type { Metadata } from "next";
import { FeedScreen } from "@/components/memories/FeedScreen";

export const metadata: Metadata = { title: "Accueil" };

export default function FeedPage() {
  return <FeedScreen />;
}
