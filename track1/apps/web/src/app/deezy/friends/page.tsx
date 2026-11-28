import type { Metadata } from "next";
import { FriendsScreen } from "@/components/memories/ListScreens";

export const metadata: Metadata = { title: "Amis" };

export default function FriendsPage() {
  return <FriendsScreen />;
}
