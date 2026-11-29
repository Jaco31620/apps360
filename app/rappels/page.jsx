import RappelsApp from "@/components/rappels/RappelsApp";

export const metadata = {
  title: "Rappels — apps360",
  description: "Planning de traitement et rappels à l'heure, même app fermée.",
  appleWebApp: { capable: true, statusBarStyle: "default", title: "Rappels" },
};

export default function RappelsPage() {
  return <RappelsApp />;
}
