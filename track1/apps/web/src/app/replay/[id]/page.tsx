import type { Metadata } from "next";
import { ReplayScreen } from "@/components/replay/ReplayScreen";

export const metadata: Metadata = { title: "My Deezer Night" };

export default async function ReplayPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ReplayScreen id={id} />;
}
