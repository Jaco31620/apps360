/* Mentions légales d'apps360.fr (éditeur : lib/legal.js). Lien en pied de page. */
import { Fragment } from "react";
import Link from "next/link";
import BrandShell from "@/components/BrandShell";
import { EDITOR, HOST, editorLines } from "@/lib/legal";

export const metadata = { title: "Mentions légales — apps360", robots: { index: false, follow: true } };

const H = ({ children }) => <h2 className="font-outfit text-lg font-extrabold text-brand-navy mt-7 mb-2">{children}</h2>;
const A = ({ href, children }) => <Link href={href} className="underline">{children}</Link>;

const PRIVACY = [
  ["/ami-invisible/confidentialite", "Ami Invisible"],
  ["/clic-clac/confidentialite", "Clic-Clac"],
  ["/nuage/confidentialite", "Nuage de mots"],
  ["/avis/confidentialite", "Avis"],
  ["/timer/confidentialite", "Timer"],
  ["/contact/confidentialite", "Formulaire de contact"],
];

export default function MentionsLegales() {
  return (
    <BrandShell>
      <main className="max-w-2xl mx-auto px-4 py-10">
        <div className="bg-white rounded-3xl border border-gray-100 shadow-sm p-6 sm:p-8 text-gray-700 leading-relaxed">
          <h1 className="font-outfit text-3xl font-extrabold text-brand-navy">Mentions légales</h1>

          <H>Éditeur</H>
          <p>Le site apps360.fr et ses applis sont édités par :</p>
          <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            {editorLines().map(([k, v]) => (<Fragment key={k}><dt className="text-gray-500">{k}</dt><dd className="font-semibold text-gray-800">{v}</dd></Fragment>))}
            <dt className="text-gray-500">Contact</dt>
            <dd><a href="mailto:contact@apps360.fr" className="font-semibold text-gray-800 underline">contact@apps360.fr</a> ou le <A href="/contact?app=apps360">formulaire de contact</A></dd>
          </dl>
          <p className="mt-3">Directeur de la publication : {EDITOR.director}.</p>
          <p className="mt-1">Apps360 est une marque de {EDITOR.name}.</p>

          <H>Hébergement</H>
          <p>Les pages de ce site sont hébergées sur les serveurs de {HOST}.</p>

          <H>Vos données</H>
          <p>Ni publicité, ni pistage, ni revente : chaque appli ne collecte que le minimum nécessaire à son fonctionnement et efface ce qui ne sert plus. Le détail (ce qui est enregistré, qui le voit, combien de temps) est donné par appli :</p>
          <ul className="list-disc pl-5 mt-2 space-y-0.5">
            {PRIVACY.map(([href, label]) => <li key={href}><A href={href}>{label}</A></li>)}
          </ul>
          <p className="mt-3">Le compte apps360 (connexion par lien envoyé par e-mail, sans mot de passe) ne garde que votre adresse e-mail et ce que vous enregistrez dans les applis.</p>
          <p className="mt-2">Nos prestataires techniques hébergent ou acheminent les données pour notre compte, sans les utiliser pour eux-mêmes : Vercel (site), Supabase (base de données), Resend (envoi des e-mails) et Cloudflare (stockage des photos Clic-Clac).</p>
          <p className="mt-2">Vous pouvez accéder à vos données, les faire corriger ou effacer, et vous opposer à leur utilisation : écrivez à <a href="mailto:contact@apps360.fr" className="underline">contact@apps360.fr</a>. En cas de désaccord, vous pouvez adresser une réclamation à la CNIL (<a href="https://www.cnil.fr" className="underline" target="_blank" rel="noopener noreferrer">cnil.fr</a>).</p>

          <H>Cookies</H>
          <p>Aucun cookie publicitaire ni de mesure d'audience. Le site garde seulement dans votre navigateur ce qui est nécessaire à son fonctionnement : votre connexion, vos réglages et, dans certaines applis, un identifiant aléatoire qui permet de retrouver vos contributions. Aucun consentement n'est donc demandé.</p>

          <H>Propriété</H>
          <p>Les applis, leurs textes, leurs icônes, le logo et la marque Apps360 appartiennent à {EDITOR.name} : toute reproduction sans autorisation est interdite. Les photos, mots et réponses envoyés par les utilisateurs restent à leurs auteurs. Les titres et clips proposés par le Jukebox sont lus depuis YouTube et restent la propriété de leurs ayants droit.</p>
        </div>
      </main>
    </BrandShell>
  );
}
