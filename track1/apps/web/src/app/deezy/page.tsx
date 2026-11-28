import type { Metadata } from "next";
import { MyDeezyScreen } from "@/components/deezy/MyDeezyScreen";

export const metadata: Metadata = { title: "Mon Deezy" };

export default function MyDeezyPage() {
  return <MyDeezyScreen />;
}
