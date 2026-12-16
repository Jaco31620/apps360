/*
 * Jukebox — messages prêts à envoyer (copier, partager, WhatsApp, SMS,
 * e-mail) : invitation de l'organisateur (super-admin, page Organiser), code
 * d'activation, message pour les invités. Tous renvoient au mode d'emploi.
 */
const spaced = (c) => (c ? `${String(c).slice(0, 3)} ${String(c).slice(3)}` : "…");
const hostOf = (origin) => String(origin || "").replace(/^https?:\/\//, "");
export const helpUrl = (origin) => `${origin}/jukebox/aide`;

/* Accès direct de l'organisateur : le code est dans le lien, après « # » (jamais envoyé au
 * serveur à l'ouverture, retiré de l'adresse par useJoinPass). Valable tant que le code
 * organisateur n'a pas changé, sur plusieurs appareils. */
export const organiserLink = (origin, code, regieCode) => `${origin}/jukebox/${code}/organiser${regieCode ? `#c=${regieCode}` : ""}`;

/* Organisateur d'une soirée déjà créée : un seul lien (page Organiser) + le code
 * organisateur, pour un autre appareil ; tout le reste (lien invités, écran, télé) se
 * trouve sur la page, via la barre du haut et l'onglet 📣 Inviter. */
export function inviteText({ origin, code, name, regieCode }) {
  return [
    `🎶 Jukebox « ${name} » : il est prêt !`,
    "",
    `👉 ${organiserLink(origin, code, regieCode)}`,
    `🔑 Code organisateur, si un autre appareil le demande : ${spaced(regieCode)}`,
    "",
    "Tout le reste est sur la page : commandes de la musique, écran (📡 Diffuser), télé.",
    `❓ Mode d'emploi : ${helpUrl(origin)}`,
    "",
    "⚠️ Gardez ce message pour vous : ce lien donne les commandes du jukebox. Le lien à envoyer aux invités est sur la page, onglet 📣 Inviter.",
  ].join("\n");
}

/* Code d'activation : l'organisateur crée lui-même ses soirées. */
export function activationText({ origin, code, label, partiesText, expiresText, validText }) {
  return [
    `Bonjour ${label},`,
    "",
    `Voici votre code d'activation Jukebox : ${code}`,
    `Il vous permet de créer ${partiesText}${expiresText ? `, jusqu'au ${expiresText}` : ""}.`,
    ...(validText ? [`Chaque jukebox reste ouvert ${validText} à partir de sa création.`] : []),
    "",
    `1. Créez votre jukebox : ${origin}/jukebox?activation=${code}`,
    "2. Pilotez-le depuis votre téléphone ou un ordinateur (page Organiser).",
    `3. Pour la musique sur la télé : ouvrez ${hostOf(origin)}/tv dans son navigateur et connectez-la depuis la page Organiser.`,
    "",
    `❓ Mode d'emploi : ${helpUrl(origin)}`,
  ].join("\n");
}

/* Invités (groupe WhatsApp de la soirée…). */
/* Lien des invités. photos : un album est affiché sur l'écran → page d'accueil « proposer un titre
 * ou envoyer une photo » (sans album, elle renvoie d'elle-même vers la page des titres). */
export const guestLink = (origin, code, photos) => `${origin}/jukebox/${code}${photos ? "/accueil" : ""}`;

export function guestText({ origin, code, name, photos }) {
  if (photos)
    return [
      `🎶📸 « ${name} » : choisissez la musique et envoyez vos photos !`,
      `Participez ici 👉 ${guestLink(origin, code, true)}`,
      `(ou code ${spaced(code)} sur ${hostOf(origin)}/jukebox)`,
    ].join("\n");
  return [
    `🎶 « ${name} » : c'est vous qui choisissez la musique !`,
    `Proposez vos titres ici 👉 ${origin}/jukebox/${code}`,
    `(ou code ${spaced(code)} sur ${hostOf(origin)}/jukebox)`,
  ].join("\n");
}

/* 📡 Diffuser : lien de l'écran de la soirée. Écoute à distance ouverte → message pour les
 * absents (ils écoutent sur leur appareil) ; sinon, lien d'un écran de plus (muet). */
export function diffuseText({ origin, code, name, distance, photos }) {
  const url = `${origin}/jukebox/${code}/ecran`;
  return distance
    ? [
      photos ? `📡 « ${name} » en direct : la musique, les photos, et vous pouvez proposer un titre ou envoyer une photo !`
        : `📡 « ${name} » en direct : écoutez la musique avec nous, et proposez un titre !`,
      `👉 ${url}`,
      "Cliquez sur « 🔊 Écouter ici » pour avoir le son.",
    ].join("\n")
    : [`📺 Écran du jukebox « ${name} » (sans le son) :`, `👉 ${url}`].join("\n");
}
