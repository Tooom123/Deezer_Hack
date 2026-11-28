import type { Metadata } from "next";
import { ProfileScreen } from "@/components/memories/ProfileScreen";

export const metadata: Metadata = { title: "Mon profil" };

export default function MyProfilePage() {
  return <ProfileScreen />;
}
