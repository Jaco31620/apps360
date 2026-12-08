/* Avis — informations de confidentialité. */
import Link from "next/link";
import { KEEP_MONTHS } from "@/lib/avis";

export const metadata = { title: "Vos données — Avis Perf360" };

const H = ({ children }) => <h2 className="text-lg font-extrabold text-[#14306B] mt-7 mb-2">{children}</h2>;

export default function AvisPrivacy() {
  return (
    <div className="min-h-screen bg-[#E8EEF8] px-4 py-8">
      <div className="max-w-2xl mx-auto bg-white rounded-3xl shadow p-6 sm:p-8 text-gray-700 leading-relaxed">
        <Link href="/avis" className="inline-block mb-4"><img src="/brand/perf360/perf360-logo.png" alt="Perf360" className="h-9 w-auto" /></Link>
        <h1 className="text-3xl font-extrabold text-[#14306B]">Vos données</h1>
        <p className="mt-2">Ni publicité, ni pistage, ni revente.</p>
        <H>Participants</H>
        <p>Vos réponses sont anonymes : ni nom, ni adresse e-mail, ni adresse IP ne sont enregistrés avec elles. Un identifiant tiré au hasard, gardé par votre navigateur, permet seulement de n'accepter qu'une réponse par appareil ; il n'est jamais montré ni exporté.</p>
        <p className="mt-2">Vos commentaires ne sont lus que par l'organisateur de l'atelier. Ils ne sont cités (sans votre nom) que si vous avez coché la case prévue ; elle n'est jamais cochée d'avance. Les commentaires ne sont jamais affichés sur l'écran projeté sans action de l'organisateur.</p>
        <H>Organisateurs</H>
        <p>Pas de compte : l'accès aux réponses passe par un code organisateur. L'administrateur du service peut voir les sessions et leurs réponses pour vous aider à retrouver un accès perdu.</p>
        <H>Limites d'usage</H>
        <p>L'adresse IP sert uniquement à limiter les abus (compteurs effacés automatiquement après leur période d'usage) ; elle n'est jamais enregistrée avec une réponse.</p>
        <H>Durée</H>
        <p>Une session et ses réponses sont supprimées automatiquement {KEEP_MONTHS} mois après sa dernière activité. L'organisateur peut les supprimer à tout moment.</p>
        <H>Contact</H>
        <p>Pour toute question ou pour faire supprimer une réponse : <a className="underline" href="mailto:contact@perf360.fr">contact@perf360.fr</a>. Perf360 est une marque de COMDEV ; le service est hébergé par apps360.</p>
      </div>
    </div>
  );
}
