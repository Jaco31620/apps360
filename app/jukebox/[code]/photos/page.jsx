import { redirect } from "next/navigation";

/* Ancienne page de la beta « 📸 Photos sur l'écran » : le réglage est dans la page Organiser (⚙️ Réglages › 📺 Affichage). */
export default async function JukeboxPhotosPage({ params }) {
  const { code } = await params;
  redirect(`/jukebox/${code}/organiser`);
}
