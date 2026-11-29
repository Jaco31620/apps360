/* Rappels — hors accueil (lien direct), non indexée. Icônes et manifeste propres à l'app. */
import { shareMeta } from "@/lib/appIcons";

export const metadata = {
  ...shareMeta("rappels", "Rappels", "Vos prises à l'heure, même app fermée."),
  icons: { icon: "/icon-rappels.svg", apple: "/icons/rappels-180.png" },
  manifest: "/manifest-rappels.json",
  robots: { index: false, follow: false },
};

export const viewport = { themeColor: "#0B4F6C", viewportFit: "cover" };

export default function RappelsLayout({ children }) {
  return children;
}
