/* Rappels — informations de confidentialité. */
import Link from "next/link";
import AppIcon from "@/components/AppIcon";
import ContactLink from "@/components/ContactLink";

export const metadata = { title: "Confidentialité — Rappels", robots: { index: false, follow: false } };

const H = ({ children }) => <h2 className="text-lg font-extrabold text-gray-900 mt-7 mb-2">{children}</h2>;

export default function RappelsPrivacy() {
  return (
    <div className="min-h-screen bg-[#ECF7FA] px-4 py-8">
      <div className="max-w-2xl mx-auto bg-white rounded-3xl shadow p-6 sm:p-8 text-gray-700 leading-relaxed">
        <Link href="/rappels" className="inline-flex items-center gap-2 text-sm font-bold text-gray-500 mb-4"><AppIcon app="rappels" /> Rappels</Link>
        <h1 className="text-3xl font-extrabold text-gray-900">Vos données</h1>
        <p className="mt-2">Ni publicité, ni pistage, ni revente. Pas de compte, pas d'adresse e-mail.</p>
        <H>Sur votre téléphone</H>
        <p>Le traitement réglé et les prises marquées faites sont gardés dans votre navigateur.</p>
        <H>Sur le serveur</H>
        <p>Pour vous prévenir app fermée, le serveur garde le traitement (noms des produits, doses, heures), la liste des rappels à envoyer, les prises marquées faites et l'adresse technique de notification de chaque appareil prévenu, avec son type (par exemple « Android · Chrome ») et sa date d'inscription, pour pouvoir le retirer depuis un autre appareil. Rien ne relie ces données à votre identité. Tout est supprimé quand vous arrêtez le traitement, et au plus tard 30 jours après sa fin.</p>
        <H>Lien privé</H>
        <p>« Partager / autre appareil » donne un lien qui contient la clé du traitement (elle n'est jamais envoyée au serveur en clair). L'envoi par mail ou par message passe par votre propre messagerie : apps360 ne voit pas l'adresse. Toute personne qui a ce lien peut voir et modifier le traitement : ne le partagez qu'avec un proche de confiance.</p>
        <H>Notifications</H>
        <p>Elles transitent, chiffrées, par le service de notification de votre téléphone (Google sur Android, Apple sur iPhone).</p>
        <H>Rappels, pas avis médical</H>
        <p>L'app calcule des heures à partir de vos réglages. Suivez l'ordonnance et l'avis de votre médecin ou pharmacien.</p>
        <H>Contact</H>
        <p>Pour toute question : <a className="underline" href="mailto:contact@apps360.fr">contact@apps360.fr</a> ou <ContactLink>notre formulaire</ContactLink>.</p>
      </div>
    </div>
  );
}
