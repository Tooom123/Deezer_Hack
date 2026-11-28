import type { Metadata } from "next";
import { StageScreen } from "@/components/stage/StageScreen";

export const metadata: Metadata = { title: "Scène" };

export default async function StagePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <StageScreen code={code.toUpperCase()} />;
}
