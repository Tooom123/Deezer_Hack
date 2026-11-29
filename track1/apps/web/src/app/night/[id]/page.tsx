import type { Metadata } from "next";
import { SpaceFrame } from "@/components/deezer/SpaceFrame";
import { NightScreen } from "@/components/memories/NightScreen";

export const metadata: Metadata = { title: "Soirée" };

export default async function NightPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <SpaceFrame>
      <NightScreen id={id} />
    </SpaceFrame>
  );
}
