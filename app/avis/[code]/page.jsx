import { shareMeta } from "@/lib/appIcons";
import SuperBanner from "@/components/admin/SuperBanner";
import Participant from "@/components/avis/Participant";
import { loadSession } from "@/lib/avisServer";

/* Aperçu du lien partagé : titre de la session ; icônes et image de la marque
 * si le super-admin en a réglé une (sinon celles d'apps360, layout). */
export async function generateMetadata({ params }) {
  const { code } = await params;
  try {
    const s = await loadSession(code);
    if (!s) return {};
    const title = `Votre avis — ${s.title}`;
    if (s.brand !== "perf360") return { title, ...shareMeta("avis-session", title, "Donnez votre avis en moins d'une minute, depuis votre téléphone. Réponses anonymes.") };
    const img = "/brand/perf360/perf360-partage-1200x630.png?v=2";
    return {
      title,
      openGraph: { type: "website", siteName: "Perf360", locale: "fr_FR", title, images: [{ url: img, width: 1200, height: 630, alt: "Perf360" }] },
      twitter: { card: "summary_large_image", title, images: [img] },
      icons: {
        icon: [{ url: "/brand/perf360/perf360-favicon.svg", type: "image/svg+xml" }, { url: "/brand/perf360/perf360-favicon-48.png", sizes: "48x48", type: "image/png" }],
        apple: "/brand/perf360/perf360-icone-carree-180.png",
      },
    };
  } catch (e) {
    return {};
  }
}

export default async function AvisParticipantPage({ params }) {
  const { code } = await params;
  return (
    <>
      <SuperBanner app="avis" />
      <Participant code={code} />
    </>
  );
}
