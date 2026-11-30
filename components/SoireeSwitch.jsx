/*
 * Soirée Jukebox + Clic-Clac (album relié par le super-admin) : passer d'une app à l'autre
 * en un geste, pour les invités (🎵 Titres · 📸 Photos) et pour l'organisateur (pages
 * Organiser ↔ Espace organisateur). Affichée seulement quand les deux apps sont reliées.
 * newTab : depuis la page Organiser du Jukebox, qui peut jouer la musique (ne pas la quitter).
 */
const PATHS = {
  guest: { jukebox: (c) => `/jukebox/${c}`, clicclac: (c) => `/clic-clac/${c}` },
  organiser: { jukebox: (c) => `/jukebox/${c}/organiser`, clicclac: (c) => `/clic-clac/${c}/admin` },
};
const LABELS = {
  guest: { jukebox: "🎵 Titres", clicclac: "📸 Photos" },
  organiser: { jukebox: "🎵 Jukebox", clicclac: "📸 Clic-Clac" },
};

export default function SoireeSwitch({ jukebox, album, current, organiser = false, newTab = false, dark = false, className = "" }) {
  if (!jukebox || !album) return null;
  const role = organiser ? "organiser" : "guest";
  const codes = { jukebox, clicclac: album };
  return (
    <nav aria-label="Applications de la soirée" className={`flex rounded-full p-1 text-sm font-bold ${dark ? "bg-white/10" : "bg-black/5"} ${className}`}>
      {["jukebox", "clicclac"].map((k) => {
        const on = k === current;
        const cls = `flex-1 text-center rounded-full px-2.5 py-1.5 whitespace-nowrap ${on
          ? k === "jukebox" ? "bg-fuchsia-600 text-white" : "bg-[#ff5a5f] text-white"
          : dark ? "text-white/70 hover:bg-white/10" : "text-gray-700 hover:bg-black/5"}`;
        return on
          ? <span key={k} aria-current="page" className={cls}>{LABELS[role][k]}</span>
          : <a key={k} href={PATHS[role][k](codes[k])} {...(newTab ? { target: "_blank", rel: "noopener" } : {})} className={cls}>{LABELS[role][k]}{newTab ? " ↗" : ""}</a>;
      })}
    </nav>
  );
}
