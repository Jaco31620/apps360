/* Avis — retours d'atelier, de formation, de conférence… (habillage apps360
 * sobre ; marque d'une session réglée par le super-admin). Non indexé. */
const IMG = "/brand/apps360-partage-1200x630.png";
const TITLE = "Votre avis — apps360";
const DESC = "Donnez votre avis en moins d'une minute, depuis votre téléphone. Réponses anonymes.";

export const metadata = {
  title: TITLE,
  description: DESC,
  robots: { index: false, follow: false },
  openGraph: { type: "website", siteName: "apps360", locale: "fr_FR", title: TITLE, description: DESC, images: [{ url: IMG, width: 1200, height: 630, alt: "apps360" }] },
  twitter: { card: "summary_large_image", title: TITLE, description: DESC, images: [IMG] },
  icons: {
    icon: [
      { url: "/icon-avis-favicon.svg", type: "image/svg+xml" },
      { url: "/icons/avis-favicon-32.png", sizes: "32x32", type: "image/png" },
    ],
    apple: "/icons/avis-180.png",
  },
  manifest: "/manifest-avis.json",
};

export const viewport = { themeColor: "#14306B" };

export default function AvisLayout({ children }) {
  return <div className="font-outfit">{children}</div>;
}
