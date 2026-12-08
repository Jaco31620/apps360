import Presenter from "@/components/avis/Presenter";

export const metadata = { title: "Résultats en direct — Avis Perf360" };

export default async function AvisPresenterPage({ params }) {
  const { code } = await params;
  return <Presenter code={code} />;
}
