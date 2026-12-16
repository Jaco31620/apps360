/*
 * Formulaire de contact — gestes de secours pendant une soirée (« Ça ne marche pas »).
 * À garder d'accord avec les apps et leurs aides. Clé : icône de lib/apps.js.
 */
export const RESCUE = {
  jukebox: {
    help: { href: "/jukebox/aide", label: "Tout le mode d'emploi" },
    items: [
      { q: "Plus de musique", a: "Rechargez la page de l'appareil qui joue le son, gardez-la au premier plan et vérifiez qu'il ne s'est pas mis en veille. Puis appuyez sur lecture." },
      { q: "La télé affiche le jukebox, mais sans son", a: "Appuyez sur OK avec la télécommande de la télé, puis vérifiez le volume de la télé et celui de la page Organiser." },
      { q: "L'écran envoyé à quelqu'un n'a pas de son", a: "Le lien de l'écran est muet : le son reste sur l'appareil qui joue la musique. Pour que cet écran joue la musique : page Organiser, 📡 Écrans ouverts, « 🔊 Le son ici ». Pour qu'il écoute en plus de la salle : onglet 📡 Diffuser, « 🔊 Écoute à distance » sur Oui (si votre jukebox la propose), puis « 🔊 Écouter ici » sur son écran." },
      { q: "La télé ne suit plus ou s'est fermée", a: "Sur la télé, ouvrez apps360.fr/tv et choisissez votre jukebox sous « Reprendre ». Sinon, reconnectez-la depuis la page Organiser : 📺 Connecter une télé." },
      { q: "J'ai perdu les commandes", a: "Ouvrez apps360.fr/jukebox, « Mes jukebox ». Sur un autre appareil, rouvrez le lien reçu : il vous connecte directement (ou tapez le code organisateur s'il est demandé)." },
      { q: "La télé est lente ou la musique coupe avec les photos", a: "Rechargez la page de la télé. Si la télécommande Clic-Clac propose le choix de l'affichage, préférez le pêle-mêle, plus léger que la photo seule. Vous pouvez aussi cacher la vidéo du titre (page Organiser, 📡 Diffuser › 📸 Photos sur l'écran)." },
      { q: "Un invité ne peut pas ajouter de titre", a: "Sur la page Organiser, vérifiez que les ajouts des invités sont ouverts. Il a peut-être aussi atteint son nombre de titres en attente, ou le titre n'est pas dans le catalogue du jukebox." },
    ],
  },
  avis: {
    items: [
      { q: "Les participants ne peuvent pas répondre", a: "Sur l'écran organisateur, vérifiez que les réponses sont ouvertes : une session « en préparation » s'ouvre avec « C'est prêt », une session fermée avec « ▶ Ouvrir les réponses ». Leur page se met à jour toute seule." },
      { q: "« Vous avez déjà répondu »", a: "Une seule réponse par téléphone : c'est voulu, pour des résultats fiables. Si les réponses ont été réinitialisées, ce téléphone ne peut plus répondre à cette session." },
      { q: "J'ai perdu l'écran organisateur", a: "Sur apps360.fr/avis, « Mes sessions ». Sur un autre appareil, ouvrez le lien organisateur (⚙️ › Copier le lien organisateur) ou « 🔑 Organisateur » avec le code organisateur." },
      { q: "L'écran projeté ne bouge plus", a: "Après une longue période sans réponse, l'écran se met en pause : cliquez dessus pour relancer. Sinon, rechargez la page." },
    ],
  },
  clicclac: {
    items: [
      { q: "Une photo n'apparaît pas", a: "Si le réseau est lent, elle reste sur le téléphone et part toute seule : gardez la page ouverte. Sinon, elle attend peut-être la validation de l'organisateur." },
      { q: "Je ne peux plus ajouter de photo", a: "Vous avez peut-être utilisé toutes vos photos (le nombre restant est affiché sous les boutons), ou l'organisateur a fermé les envois." },
      { q: "Le mode cabine ou la borne ne montre pas d'image", a: "Autorisez la caméra pour apps360.fr dans le navigateur, puis rechargez la page. Vérifiez aussi qu'aucune autre application n'utilise la caméra. Sur téléphone, vous pouvez sinon utiliser « 📸 Prendre une photo »." },
      { q: "L'écran d'affichage ne bouge plus", a: "Rechargez la page sur cet écran. Sur une télé, ouvrez apps360.fr/tv et choisissez votre album sous « Reprendre »." },
      { q: "J'ai perdu mes accès d'organisateur", a: "Sur apps360.fr/clic-clac, « Espace organisateur » en bas de page : code de l'album et code organisateur. Le lien reçu par e-mail fonctionne 7 jours." },
    ],
  },
};
