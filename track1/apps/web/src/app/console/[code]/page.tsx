import type { Metadata } from "next";
import { ConsoleScreen } from "@/components/console/ConsoleScreen";

export const metadata: Metadata = { title: "Console" };

export default async function ConsolePage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <ConsoleScreen code={code.toUpperCase()} />;
}
