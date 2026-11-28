import type { Metadata } from "next";
import { NightsScreen } from "@/components/memories/ListScreens";

export const metadata: Metadata = { title: "Soirées" };

export default function NightsPage() {
  return <NightsScreen />;
}
