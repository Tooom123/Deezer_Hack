import type { Metadata } from "next";
import { NightWrapped } from "@/components/memories/NightWrapped";

export const metadata: Metadata = { title: "Wrapped de la soirée" };

export default async function NightWrappedPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <NightWrapped id={id} />;
}
