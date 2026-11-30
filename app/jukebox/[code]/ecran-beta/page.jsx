import { redirect } from "next/navigation";

/* Ancienne adresse de la beta (écran commun avec Clic-Clac, 27/11/2026) → écran de la soirée. */
export default async function JukeboxEcranBetaPage({ params, searchParams }) {
  const { code } = await params;
  const q = new URLSearchParams(Object.entries((await searchParams) || {}).filter(([, v]) => typeof v === "string")).toString();
  redirect(`/jukebox/${code}/ecran${q ? `?${q}` : ""}`);
}
