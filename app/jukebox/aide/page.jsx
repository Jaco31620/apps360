/*
 * Jukebox — mode d'emploi public (/jukebox/aide), lié depuis l'accueil, la
 * page Organiser et les messages envoyés aux organisateurs.
 * Ancres : #principe #tele #pc #pc-tele #telephone #invites #piloter #blind #photos #distance #faq.
 */
import ContactLink from "@/components/ContactLink";
import Link from "next/link";
import AppIcon from "@/components/AppIcon";

export const metadata = {
  title: "Mode d'emploi — Jukebox apps360",
  description: "Installer un jukebox : télé, ordinateur, téléphone, invités, blind test.",
};

const SETUPS = [
  { id: "tele", icon: "📺", title: "Télé + téléphone", tag: "le plus simple", text: "La télé joue la musique et affiche les clips, vous pilotez depuis votre téléphone." },
  { id: "pc", icon: "💻", title: "Ordinateur + sono", tag: "son de qualité", text: "L'ordinateur, branché sur la sono, joue la musique." },
  { id: "pc-tele", icon: "🔀", title: "Ordinateur + télé", tag: "les deux", text: "Le son sur l'un, l'image sur l'autre ; vous changez en un clic." },
  { id: "telephone", icon: "📱", title: "Téléphone + enceinte", tag: "petite soirée", text: "Votre téléphone joue la musique, sur une enceinte Bluetooth." },
];

function Section({ id, icon, title, children }) {
  return (
    <section id={id} className="bg-white rounded-3xl p-6 sm:p-7 shadow-xl scroll-mt-6">
      <h2 className="text-xl font-black text-gray-900 mb-3">{icon} {title}</h2>
      <div className="space-y-3 text-gray-700 leading-relaxed">{children}</div>
    </section>
  );
}

function Steps({ children }) {
  return <ol className="space-y-2.5">{children}</ol>;
}
function Step({ n, children }) {
  return (
    <li className="flex gap-3">
      <span className="shrink-0 w-7 h-7 rounded-full bg-fuchsia-600 text-white text-sm font-bold flex items-center justify-center">{n}</span>
      <span className="pt-0.5">{children}</span>
    </li>
  );
}
const Tip = ({ children }) => <p className="text-sm bg-fuchsia-50 text-fuchsia-900 rounded-2xl px-4 py-3">💡 {children}</p>;
const B = ({ children }) => <b className="text-gray-900">{children}</b>;

function Faq({ q, children }) {
  return (
    <details className="group border-b border-gray-100 last:border-0 py-3">
      <summary className="cursor-pointer font-semibold text-gray-900 list-none flex justify-between gap-3">
        {q}<span className="text-gray-400 group-open:rotate-180 transition-transform">▾</span>
      </summary>
      <div className="mt-2 text-gray-700 text-sm leading-relaxed space-y-2">{children}</div>
    </details>
  );
}

export default function JukeboxHelp() {
  return (
    <div className="min-h-screen bg-gradient-to-br from-fuchsia-600 via-purple-700 to-indigo-900 px-4 py-8">
      <div className="max-w-2xl mx-auto space-y-5">
        <div className="flex justify-between items-center text-white text-sm">
          <Link href="/jukebox" className="font-bold opacity-90 hover:opacity-100">← Jukebox</Link>
        </div>

        <header className="text-center text-white pb-2">
          <AppIcon app="jukebox" className="w-16 h-16 mb-3 shadow-xl" />
          <h1 className="text-4xl font-black tracking-tight">Mode d'emploi</h1>
          <p className="mt-3 text-white/85 text-lg">Les invités proposent leurs titres depuis leur téléphone, la musique s'enchaîne toute seule.</p>
        </header>

        <Section id="principe" icon="✨" title="Le principe">
          <p>Chaque jukebox a un <B>code à 6 chiffres</B> et un <B>QR code</B> affiché à l'écran. Les invités le scannent, tapent leur prénom et cherchent leurs titres : ils s'ajoutent à la file et passent chacun leur tour.</p>
          <p>Vous, l'organisateur, gardez la main avec la page <B>🎛️ Organiser</B>, sur votre téléphone comme sur un ordinateur (pause, titre suivant, volume, ordre de la file, ajouts ouverts ou bloqués…).</p>
          <p className="font-semibold text-gray-900 pt-1">Choisissez votre installation :</p>
          <div className="grid gap-2 sm:grid-cols-2">
            {SETUPS.map((s) => (
              <a key={s.id} href={`#${s.id}`} className="block rounded-2xl border-2 border-gray-100 hover:border-fuchsia-300 p-3 transition-colors">
                <span className="text-2xl">{s.icon}</span>
                <span className="block font-bold text-gray-900 mt-1">{s.title}</span>
                <span className="block text-[11px] font-bold uppercase tracking-wider text-fuchsia-600">{s.tag}</span>
                <span className="block text-xs text-gray-500 mt-1">{s.text}</span>
              </a>
            ))}
          </div>
        </Section>

        <Section id="tele" icon="📺" title="Télé + téléphone">
          <p>Une télé connectée (avec un navigateur internet) suffit : elle joue la musique et affiche les clips.</p>
          <Steps>
            <Step n="1">Sur la télé, ouvrez le navigateur internet et allez sur <B>apps360.fr/tv</B>. Un QR code s'affiche.</Step>
            <Step n="2">Sur votre téléphone, ouvrez la page <B>Organiser</B> du jukebox (le lien reçu, ou « Mes jukebox » sur apps360.fr/jukebox), puis onglet <B>📡 Diffuser</B> → <B>📺 Connecter une télé</B>.</Step>
            <Step n="3">Choisissez <B>🔊 Affichage + son</B> et scannez le QR code de la télé. Trop loin ? Zoomez avec les boutons ×2, ×3… ou en écartant deux doigts.</Step>
            <Step n="4">La télé ouvre le jukebox et lance la musique. Si rien ne démarre, appuyez sur <B>OK</B> avec la télécommande de la télé (certaines télés exigent un appui avant de jouer du son).</Step>
          </Steps>
          <Tip>Le son de la télé n'est pas assez fort ? Reliez-la à une enceinte ou une barre de son (câble, optique ou Bluetooth de la télé).</Tip>
        </Section>

        <Section id="pc" icon="💻" title="Ordinateur + sono">
          <Steps>
            <Step n="1">Branchez l'ordinateur sur la sono (prise casque, ou enceinte Bluetooth).</Step>
            <Step n="2">Sur l'ordinateur, ouvrez la page <B>Organiser</B> du jukebox (le lien reçu) et cliquez <B>▶ Lancer la musique ici</B>.</Step>
            <Step n="3">Pour que les invités voient les clips et le QR code : onglet <B>📡 Diffuser</B> → <B>Ouvrir ici</B> sur un 2e écran ou un vidéoprojecteur (ou envoyez le lien à l'appareil qui affiche).</Step>
          </Steps>
          <Tip>Gardez l'ordinateur branché sur secteur et la page Organiser ouverte toute la soirée.</Tip>
        </Section>

        <Section id="pc-tele" icon="🔀" title="Ordinateur + télé">
          <p>Un seul appareil joue le son à la fois : jamais de son en double.</p>
          <ul className="space-y-2 list-disc pl-5">
            <li><B>Son sur la télé</B> : connectez la télé en <B>🔊 Affichage + son</B> (voir plus haut). La page Organiser affiche « Le son est joué par la télé » et ses boutons pilotent la télé.</li>
            <li><B>Son sur l'ordinateur</B> : sur la page Organiser de l'ordinateur, <B>🔊 Jouer la musique ici</B>. La télé continue d'afficher les clips, en muet.</li>
            <li><B>Revenir sur la télé</B> : dans la page Organiser, <B>📡 Écrans ouverts</B> → <B>🔊 Le son ici</B> sur la télé.</li>
            <li><B>Son sur n'importe quel écran</B> : ouvrez le lien de l'écran (onglet <B>📡 Diffuser</B>) sur cet écran — ordinateur, télé, même chez quelqu'un d'autre. Il apparaît dans la page Organiser sous <B>📡 Écrans ouverts</B> : touchez <B>🔊 Le son ici</B>, votre téléphone devient la télécommande. Touchez le nom pour le renommer.</li>
          </ul>
          <Tip>La télé ne reçoit aucun accès organisateur : elle joue la musique, c'est tout. Rallumée (ou rouverte par « Reprendre » sur apps360.fr/tv), elle reprend le son si personne d'autre ne l'a pris entre-temps.</Tip>
        </Section>

        <Section id="telephone" icon="📱" title="Téléphone + enceinte">
          <Steps>
            <Step n="1">Reliez votre téléphone à l'enceinte (Bluetooth ou câble).</Step>
            <Step n="2">Ouvrez la page <B>Organiser</B> du jukebox et touchez <B>🔊 Jouer la musique sur ce téléphone</B>.</Step>
          </Steps>
          <Tip>Restez sur le Jukebox (Organiser ou Participer) : si vous passez à une autre application, le téléphone met la musique en pause ; elle repart à votre retour. Gardez-le branché sur secteur.</Tip>
        </Section>

        <Section id="invites" icon="🎤" title="Inviter les gens">
          <ul className="space-y-2 list-disc pl-5">
            <li>Le <B>QR code</B> et le code du jukebox sont affichés sur l'écran (télé, vidéoprojecteur).</li>
            <li>Vous pouvez aussi <B>imprimer une affiche</B> avec le QR code, ou <B>envoyer le lien</B> dans le groupe de la soirée (page Organiser, onglet 📣 Inviter).</li>
            <li>Les invités tapent leur prénom, cherchent un titre et l'ajoutent, avec une dédicace s'ils le souhaitent (⚙️ Réglages pour les couper). Ils peuvent avoir quelques titres en attente à la fois (réglable).</li>
            <li>Un titre est déjà dans la file ? Il n'est pas ajouté deux fois.</li>
          </ul>
        </Section>

        <Section id="piloter" icon="🎛️" title="Piloter le jukebox">
          <ul className="space-y-2 list-disc pl-5">
            <li><B>Lecture</B> : pause, titre suivant, volume, « jouer maintenant », réordonner la file, retirer un titre (✕) ou <B>Tout retirer</B> pour repartir d'une file vide.</li>
            <li><B>Ajouts des invités</B> : l'interrupteur en haut ouvre ou bloque les propositions (pratique pour un discours ou le gâteau).</li>
            <li><B>🚩 Signaler un problème</B> Touchez le titre (ou « Signaler un problème » sous le titre en cours) : pas la bonne chanson, mauvaise version, temps mort au début ou à la fin… Rien ne change pendant la soirée, l'administrateur corrige pour les suivantes. En dépannage, la même fenêtre permet de choisir tout de suite une autre vidéo.</li>
            <li><B>Un deuxième téléphone</B> pour piloter : page Organiser, <B>📣 Inviter</B> → <B>🔑 Co-organisateurs</B> → <B>📱 Ajouter un téléphone (QR code)</B>, ou tapez le <B>code organisateur</B> sur ce téléphone.</li>
          </ul>
          <Tip>Votre lien organisateur et le code organisateur donnent accès aux commandes : ne les donnez pas aux invités. Partis chez la mauvaise personne ? <B>🔑 Co-organisateurs</B> → <B>Changer le code organisateur</B>.</Tip>
        </Section>

        <Section id="blind" icon="🕵️" title="Blind test">
          <p>Si la fonction est activée pour votre jukebox, l'onglet <B>🕵️ Blind</B> lance un blind test : des titres sont piochés au hasard, la télé masque le titre et le clip jusqu'à la réponse.</p>
          <ul className="space-y-2 list-disc pl-5">
            <li><B>Réponses sur téléphone</B> : les invités tapent artiste et titre, les points s'affichent en direct (plus on répond vite, plus on gagne).</li>
            <li><B>À voix haute</B> : chacun crie sa réponse, l'écran dévoile la solution.</li>
            <li>Vous voyez le titre sur la page Organiser : vous pouvez aider ou <B>accepter une réponse</B> approchante.</li>
          </ul>
        </Section>

        <Section id="photos" icon="📸" title="Avec les photos Clic-Clac">
          <p>Un jukebox peut être relié à un ou plusieurs <B>albums photo Clic-Clac</B> (sur demande, c'est apps360 qui les relie). La télé montre alors les photos sur tout l'écran, et le Jukebox se réduit à un bandeau en bas : titre en cours, petite vidéo, QR code.</p>
          <ul className="space-y-2 list-disc pl-5">
            <li><B>Un seul QR code</B> pour les invités (écran, affiche, message) quand les photos sont affichées : il ouvre une page avec deux boutons, <B>🎵 Proposer un titre</B> et <B>📸 Envoyer une photo</B>. Ensuite, les boutons <B>🎵 Titres · 📸 Photos</B> en haut des pages permettent de passer de l'un à l'autre.</li>
            <li><B>Vous, organisateur</B> : les boutons <B>🎵 Jukebox · 📸 Clic-Clac</B> en haut de la page Organiser ouvrent l'espace organisateur de l'album (dans un nouvel onglet, la musique continue), sans code à saisir : vos accès d'une app ouvrent l'autre.</li>
            <li><B>Plusieurs albums</B> peuvent être reliés au jukebox (par exemple la cérémonie, puis la soirée) : un seul s'affiche à la fois.</li>
            <li><B>Afficher ou couper les photos</B> : page Organiser, onglet <B>📡 Diffuser</B> → <B>📸 Photos sur l'écran</B> (Oui / Non), puis l'album affiché s'il y en a plusieurs.</li>
            <li><B>Vidéo du titre</B> : au même endroit, petite dans un coin ou cachée. La musique continue dans les deux cas.</li>
            <li>Le diaporama (pêle-mêle, photo seule, vitesse, prénoms…) se règle avec la <B>télécommande Clic-Clac</B> : <B>🎛️ Régler le diaporama</B>, au même endroit.</li>
            <li>Pendant un <B>blind test</B>, l'écran Jukebox habituel revient, sans photos.</li>
          </ul>
        </Section>

        <Section id="distance" icon="📡" title="Écoute à distance">
          <p>Si la fonction est activée pour votre jukebox. Pour ceux qui n'ont pas pu venir : le lien de l'écran du jukebox leur fait suivre la fête en direct, sur leur ordinateur ou leur téléphone. Ils entendent la même musique au même moment, voient les photos et peuvent proposer un titre ou envoyer une photo.</p>
          <Steps>
            <Step n="1">Page Organiser, onglet <B>📡 Diffuser</B> : <B>🔊 Écoute à distance</B> sur <B>Oui</B>.</Step>
            <Step n="2"><B>Copier</B>, <B>WhatsApp</B>, <B>SMS</B>… : envoyez le message aux absents.</Step>
            <Step n="3">Sur leur écran, ils cliquent <B>🔊 Écouter ici</B>.</Step>
          </Steps>
          <Tip>C'est le même lien que celui de votre télé ou de votre vidéoprojecteur : sans « Écouter ici », il reste muet. Chacun écoute sur son appareil : une publicité YouTube peut le décaler de quelques secondes, il se recale ensuite. Repassez l'option sur « Non » pour couper le son à distance.</Tip>
        </Section>

        <Section id="faq" icon="❓" title="Questions fréquentes">
          <div>
            <Faq q="Comment obtenir un jukebox ?">
              <p>Le Jukebox est proposé sur demande : sur <B>apps360.fr/jukebox</B>, <B>Créer un jukebox</B> puis <B>Pas encore de code d'activation ?</B> Vous recevez votre code par e-mail.</p>
            </Faq>
            <Faq q="Paroles, clip ou karaoké : quelle version diffuser ?">
              <p>Si votre jukebox en propose plusieurs, dans la page Organiser (⚙️ Réglages, <B>Vidéos jouées</B>) : <B>Paroles</B> (par défaut) passe la vidéo qui affiche les paroles quand elle existe, pour que tout le monde chante ; <B>Clip</B> passe le clip officiel, plus visuel sur une grande télé ; <B>Karaoké</B> passe la version instrumentale avec les paroles.</p>
              <p>Le blind test utilise toujours la version paroles (sinon le clip) : une fois le titre trouvé, on chante.</p>
            </Faq>
            <Faq q="Un titre n'est pas proposé">
              <p>Certains jukebox fonctionnent comme un vrai jukebox : on choisit parmi les titres de leur catalogue. Les petites fautes sont corrigées : si rien d'exact n'est trouvé, la page propose des titres proches. Sinon, essayez seulement l'artiste ou seulement le titre, ou parcourez le catalogue.</p>
            </Faq>
            <Faq q="Jusqu'à quand mon jukebox est-il ouvert ?">
              <p>La date de fermeture s'affiche quand vous créez le jukebox, et dans l'onglet <B>📣 Inviter</B> de la page Organiser. Il se ferme à <B>8 h le lendemain</B> du dernier jour prévu, et un bandeau vous prévient la veille. Besoin de plus de temps ? Touchez <B>demander une prolongation</B>.</p>
              <p>Après la fête, les invités retrouvent les titres joués sur <B>« Les titres déjà passés »</B> (YouTube, Deezer, Spotify).</p>
            </Faq>
            <Faq q="La télé affiche le jukebox mais il n'y a pas de son">
              <p>Appuyez sur <B>OK</B> avec la télécommande de la télé : beaucoup de navigateurs de télé bloquent le son tant qu'on n'a pas appuyé sur une touche. Vérifiez aussi le volume de la télé et celui de la page Organiser.</p>
            </Faq>
            <Faq q="Je n'arrive pas à scanner le QR code de la télé">
              <p>Zoomez (boutons ×2, ×3 ou deux doigts), ou tapez le <B>code télé</B> écrit sous le QR code dans le champ prévu.</p>
            </Faq>
            <Faq q="J'ai perdu la page Organiser">
              <p>Sur le même téléphone ou ordinateur, ouvrez <B>apps360.fr/jukebox</B> : vos jukebox sont dans « Mes jukebox ». Sinon, rouvrez le <B>lien reçu</B> : il vous connecte directement (ou tapez le <B>code organisateur</B> s'il est demandé).</p>
            </Faq>
            <Faq q="La musique s'est arrêtée toute seule">
              <p>Vérifiez que l'écran de l'appareil qui joue le son ne s'est pas mis en veille et que la page est toujours ouverte (pas une autre application par-dessus). Une pause involontaire est relancée automatiquement ; sinon, appuyez sur lecture.</p>
            </Faq>
            <Faq q="Un invité ne trouve pas son titre">
              <p>Essayez avec l'artiste et le titre, sans fautes. Vous pouvez aussi l'ajouter vous-même depuis la page Organiser (sans limite).</p>
            </Faq>
            <Faq q="Que deviennent les données du jukebox ?">
              <p>Le jukebox et ses titres sont supprimés quand il ne sert plus (sur simple demande, ou après une longue période sans activité). Aucun compte n'est demandé aux invités : seulement un prénom.</p>
            </Faq>
          </div>
        </Section>

        <p className="text-center text-white/70 text-sm pb-4">
          <Link href="/jukebox" className="underline">Retour au Jukebox</Link>{" · "}<ContactLink app="jukebox" />
        </p>
      </div>
    </div>
  );
}
