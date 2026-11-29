import { redirect } from "next/navigation";

/** L'entrée du produit est l'app Deezer : la soirée se lance depuis l'onglet Soirée. */
export default function Root() {
  redirect("/app");
}
