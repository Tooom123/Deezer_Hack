import type { Metadata } from "next";
import { RemoteScreen } from "@/components/remote/RemoteScreen";

export const metadata: Metadata = { title: "Télécommande" };

export default async function JoinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  return <RemoteScreen code={code.toUpperCase()} />;
}
