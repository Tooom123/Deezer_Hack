import type { Metadata } from "next";
import { NightScreen } from "@/components/memories/NightScreen";

export const metadata: Metadata = { title: "Soirée" };

export default async function NightPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NightScreen id={id} />;
}
