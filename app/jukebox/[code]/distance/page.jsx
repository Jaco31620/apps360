import { redirect } from "next/navigation";

/* Ancienne adresse « 📡 Soirée à distance » (27/11/2026) : l'écran de la soirée fait tout
 * (lien unique « 📡 Diffuser », « 🔊 Écouter ici » si l'écoute à distance est ouverte). */
export default async function JukeboxDistancePage({ params }) {
  const { code } = await params;
  redirect(`/jukebox/${code}/ecran`);
}
