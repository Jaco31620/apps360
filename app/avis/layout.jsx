import { shareMeta } from "@/lib/appIcons";

/* Avis — retours d'atelier, de formation, de conférence… (habillage apps360
 * sobre ; marque d'une session réglée par le super-admin). Non indexé. */
const TITLE = "Avis — apps360";
const DESC = "Les retours d'un atelier, d'une formation ou d'une conférence, en moins d'une minute, depuis le téléphone. Réponses anonymes.";

export const metadata = {
  title: TITLE,
  description: DESC,
  robots: { index: false, follow: false },
  ...shareMeta("avis", TITLE, DESC),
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
