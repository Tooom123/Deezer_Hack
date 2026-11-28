import type { Metadata } from "next";
import { ProfileScreen } from "@/components/memories/ProfileScreen";

export const metadata: Metadata = { title: "Profil" };

export default async function FriendProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <ProfileScreen deezyId={id} />;
}
