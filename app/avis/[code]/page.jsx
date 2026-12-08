import SuperBanner from "@/components/admin/SuperBanner";
import Participant from "@/components/avis/Participant";

export default async function AvisParticipantPage({ params }) {
  const { code } = await params;
  return (
    <>
      <SuperBanner app="avis" />
      <Participant code={code} />
    </>
  );
}
