/* Avis — retours d'atelier (marque Perf360) : hors page d'accueil, non indexé. */
const IMG = "/brand/perf360/perf360-partage-1200x630.png?v=2";
const TITLE = "Votre avis — Perf360";
const DESC = "Donnez votre avis sur l'atelier en moins d'une minute, depuis votre téléphone. Réponses anonymes.";

export const metadata = {
  title: TITLE,
  description: DESC,
  robots: { index: false, follow: false },
  openGraph: { type: "website", siteName: "Perf360", locale: "fr_FR", title: TITLE, description: DESC, images: [{ url: IMG, width: 1200, height: 630, alt: "Perf360" }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESC, images: [IMG] },
  icons: {
    icon: [
      { url: "/brand/perf360/perf360-favicon.svg", type: "image/svg+xml" },
      { url: "/brand/perf360/perf360-favicon-48.png", sizes: "48x48", type: "image/png" },
    ],
    apple: "/brand/perf360/perf360-icone-carree-180.png",
  },
};

export const viewport = { themeColor: "#14306B" };

export default function AvisLayout({ children }) {
  return <div className="font-outfit">{children}</div>;
}
