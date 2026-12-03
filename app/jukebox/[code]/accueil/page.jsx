import SoireeHub from "@/components/jukebox/SoireeHub";

export const metadata = { title: "Bienvenue — Jukebox et photos", robots: { index: false } };
export const viewport = { themeColor: "#030712", width: "device-width", initialScale: 1 };

/* Page d'accueil du QR unique de l'écran quand des photos Clic-Clac sont affichées : proposer un titre ou envoyer une photo. */
export default async function JukeboxAccueilPage({ params }) {
  const { code } = await params;
  return <SoireeHub code={code} />;
}
