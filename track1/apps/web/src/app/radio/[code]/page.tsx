import type { Metadata } from "next";
import { RadioScreen } from "@/components/radio/RadioScreen";

export const metadata: Metadata = { title: "Radio Deezy" };

export default async function RadioPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RadioScreen code={code.toUpperCase()} />;
}
