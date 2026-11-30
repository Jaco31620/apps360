import Ecran from "@/components/jukebox/Ecran";

export const metadata = { title: "Soirée à distance — Jukebox", robots: { index: false } };

/* La soirée en direct pour ceux qui n'ont pas pu venir (musique synchronisée, photos, liens),
 * si l'organisateur l'a ouverte (Réglages › 📺 Affichage › 📡 Écoute à distance). */
export default async function JukeboxDistancePage({ params }) {
  const { code } = await params;
  return <Ecran code={code} remote />;
}
