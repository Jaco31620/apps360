/*
 * Super-admin — liste des soirées : statut (en cours / prête / passée) avec
 * filtres, ligne compacte dépliable. Dépliée : nom (✏️), état et fermeture (prolonger,
 * délai, fermer, rouvrir), accès (une ligne par destinataire, un seul panneau d'envoi),
 * réglages, albums photo, appareils et journal repliés, création / supprimer.
 * Une information se modifie là où elle s'affiche.
 * Même présentation que le super-admin Nuage, dans un ordre propre au Jukebox
 * (on vient ici surtout surveiller, dépanner et prolonger).
 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { formatCode, getSuperToken } from "../storage";
import { fmtRegieCode } from "../Access";
import ShareActions from "../ShareActions";
import { MAX_NAME_LEN } from "@/lib/jukebox";
import OptionsPanel, { activeSummary } from "./OptionsPanel";
import { inviteText, guestText, guestLink, organiserLink } from "@/lib/jukeboxMessages";
import { fmtDate, SearchInput, ValiditySelect } from "./shared";
import { Journal } from "./Journal";

const LIVE_MS = 3 * 60e3; // lecteur actif il y a moins de 3 min : soirée en cours

export const soireeStatus = (s) => (s.endsAt && s.endsAt <= Date.now() ? "ended" : s.player && Date.now() - s.player.at < LIVE_MS ? "live" : s.played === 0 ? "ready" : "past");
const fmtWhen = (ms) => new Date(ms).toLocaleString("fr-FR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const STATUSES = [
  { id: "all", label: "Tous" },
  { id: "live", label: "🟢 En cours", hint: "La musique joue (lecteur actif il y a moins de 3 min)." },
  { id: "ready", label: "🟡 Prêts", hint: "Aucun titre joué pour l'instant." },
  { id: "past", label: "⚪ Passés", hint: "Des titres ont été joués, plus de lecteur actif." },
  { id: "stale", label: "💤 Inactifs", hint: "Sans activité depuis le délai choisi dans les Réglages, ou terminés : à supprimer s'ils ne servent plus." },
  { id: "ended", label: "🔒 Fermés", hint: "Fermé automatiquement (délai après création dépassé) : plus accessible. Rouvrez-le en allongeant le délai, ou supprimez-le." },
];
const DOT = { live: "bg-green-500 animate-pulse", ready: "bg-amber-400", past: "bg-gray-300", ended: "bg-red-400" };
const STATE = { live: "🟢 En cours", ready: "🟡 Prêt", past: "⚪ Passé", ended: "🔒 Fermé" };

function ago(ms) {
  const d = Date.now() - ms;
  if (d < 90e3) return "à l'instant";
  if (d < 3600e3) return `il y a ${Math.round(d / 60e3)} min`;
  if (d < 48 * 3600e3) return `il y a ${Math.round(d / 3600e3)} h`;
  return `il y a ${Math.round(d / 86400e3)} j`;
}
const DAY = 864e5;
const inactiveDays = (s) => Math.floor((Date.now() - s.lastActivity) / DAY);
const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;

/* created : { code, to?, sent?, error? } soirée qui vient d'être créée. */
export function Soirees({ sessions, activations = [], staleDays = 7, origin, action, filter, setFilter, onShowCode, created }) {
  const [status, setStatus] = useState("all");
  const [open, setOpen] = useState(null); // code de la soirée dépliée
  const [panel, setPanel] = useState(null); // "orga" | "guests" : panneau d'envoi de la soirée dépliée
  const [errors, setErrors] = useState({}); // par soirée (gardées ici : une suppression refusée fait réapparaître la ligne)
  useEffect(() => {
    if (!created) return;
    setStatus("all"); setFilter(""); setOpen(created.code); setPanel("orga");
  }, [created, setFilter]);

  const q = filter.trim().toLowerCase();
  const emailOf = Object.fromEntries((activations || []).map((a) => [a.id, a.email || ""]));
  const matches = (s) => !q || s.name.toLowerCase().includes(q) || s.code.includes(q.replace(/\s/g, "")) || (s.organizer || "").toLowerCase().includes(q) || (emailOf[s.activationId] || "").toLowerCase().includes(q);
  const counts = { all: sessions.length };
  const isStale = (s) => soireeStatus(s) !== "live" && (soireeStatus(s) === "ended" || inactiveDays(s) >= staleDays);
  for (const s of sessions) counts[soireeStatus(s)] = (counts[soireeStatus(s)] || 0) + 1;
  counts.stale = sessions.filter(isStale).length;
  const shown = sessions.filter((s) => matches(s) && (status === "all" || (status === "stale" ? isStale(s) : soireeStatus(s) === status)));

  return (
    <div className="mt-4 space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex flex-wrap bg-white border border-purple-100 rounded-2xl p-0.5 text-sm">
          {STATUSES.map((st) => (
            <button key={st.id} onClick={() => setStatus(st.id)} title={st.hint}
              className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap ${status === st.id ? "bg-fuchsia-600 text-white" : "text-gray-500 hover:text-gray-900"}`}>
              {st.label} <span className="font-normal opacity-70">{counts[st.id] || 0}</span>
            </button>
          ))}
        </div>
        {(sessions.length > 5 || filter) && (
          <SearchInput value={filter} onChange={setFilter} placeholder="Nom, code, organisateur ou e-mail" className="flex-1 min-w-[200px]" />
        )}
      </div>

      {sessions.length === 0 && <p className="text-gray-400 text-center py-10">Aucun jukebox.</p>}
      {sessions.length > 0 && shown.length === 0 && <p className="text-gray-400 text-center py-6">Aucun jukebox ne correspond.</p>}

      {shown.map((s) => (
        <Soiree key={s.code} s={s} isOpen={open === s.code} panel={open === s.code ? panel : null} setPanel={setPanel}
          onToggle={() => { setOpen(open === s.code ? null : s.code); setPanel(null); }}
          onInvite={() => { setOpen(s.code); setPanel("orga"); }}
          stale={isStale(s)} quickDelete={status === "stale" || status === "ended"} email={emailOf[s.activationId] || ""}
          origin={origin} created={created?.code === s.code ? created : null} onShowCode={onShowCode}
          error={errors[s.code]}
          act={(body, confirmText) => {
            const say = (m) => setErrors((e) => ({ ...e, [s.code]: m }));
            say("");
            return action({ ...body, code: s.code }, confirmText, say);
          }} />
      ))}
    </div>
  );
}

const cell = "text-xs font-bold px-2 py-2 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-800 whitespace-nowrap text-center";
const cellOn = "text-xs font-bold px-2 py-2 rounded-full bg-fuchsia-600 text-white whitespace-nowrap text-center";
const small = "text-xs font-bold bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-full";

function Soiree({ s, isOpen, panel, setPanel, onToggle, onInvite, stale, quickDelete, email, origin, created, onShowCode, error, act }) {
  const box = useRef(null);
  useEffect(() => { if (created) box.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }); }, [created]);
  const [renaming, setRenaming] = useState(false);
  useEffect(() => { if (!isOpen) setRenaming(false); }, [isOpen]);
  const st = soireeStatus(s);
  const used = (s.devices || []).length > 0;
  const idle = inactiveDays(s);
  const del = () => act({ action: "delete" }, `Supprimer définitivement « ${s.name} » ?${idle >= 1 ? `\n\nInactif depuis ${plural(idle, "jour")}.` : ""}`);

  return (
    <div ref={box} className={`bg-white rounded-2xl border ${isOpen ? "border-fuchsia-300 shadow-md" : "border-purple-100"}`}>
      {/* ligne compacte */}
      <div className="flex items-center gap-3 px-4 py-3">
        {isOpen && renaming ? <Rename s={s} act={act} onClose={() => setRenaming(false)} /> : <div onClick={onToggle} className="flex-1 min-w-0 flex items-center gap-3 cursor-pointer">
          <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${DOT[st]}`} title={STATUSES.find((x) => x.id === st)?.hint} />
          <div className="min-w-0">
            <p className="font-bold text-gray-900 truncate">
              <span className={`inline-block align-middle mr-1.5 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${st === "ended" ? "bg-red-100 text-red-700" : "bg-green-100 text-green-700"}`}>{st === "ended" ? "🔒 Fermé" : "Ouvert"}</span>
              {s.name} <span className="font-mono text-fuchsia-600 text-sm ml-1">{formatCode(s.code)}</span>
              {s.status !== "open" && st !== "ended" && <span className="ml-1.5 align-middle text-[10px] font-bold bg-amber-100 text-amber-800 px-1.5 py-0.5 rounded" title="L'organisateur a bloqué les propositions des invités">🚫 ajouts bloqués</span>}
            </p>
            <p className="text-xs text-gray-500">
              {s.organizer ? `👤 ${s.organizer} · ` : ""}
              {st === "live" ? `🔊 en cours sur ${s.player.kind === "tv" ? "la télé" : "l'ordinateur"}` : (stale ? <span className="text-amber-700">💤 inactif depuis {idle} j</span> : `activité ${ago(s.lastActivity)}`)}
              {" · "}{plural(s.played, "titre")}
              {" · "}{used ? <span className="text-green-700">lien ouvert</span>
                : <button onClick={(e) => { e.stopPropagation(); onInvite(); }} title="Envoyer l'accès à l'organisateur" className="text-amber-700 underline underline-offset-2">⚠️ lien jamais ouvert</button>}
            </p>
          </div>
          {isOpen && <button onClick={(e) => { e.stopPropagation(); setRenaming(true); }} title="Changer le nom" aria-label={`Changer le nom de ${s.name}`}
            className="shrink-0 w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200">✏️</button>}
        </div>}
        {quickDelete && stale && <button onClick={del} title="Supprimer le jukebox" aria-label={`Supprimer ${s.name}`} className="text-xs font-bold text-red-600 bg-red-50 px-2.5 py-1.5 rounded-full shrink-0">🗑️ <span className="hidden sm:inline">Supprimer</span></button>}
        {!isOpen && <Link href={`/jukebox/${s.code}/organiser`} className="text-xs sm:text-sm font-bold bg-gray-900 text-white px-3 py-1.5 rounded-full shrink-0">Organiser</Link>}
        <button onClick={onToggle} className="text-gray-400 text-sm shrink-0" aria-expanded={isOpen} aria-label={isOpen ? "Replier" : "Déplier"}>{isOpen ? "▲" : "▼"}</button>
      </div>

      {error && <p className="px-4 pb-3 text-sm font-semibold text-red-600">{error}</p>}

      {isOpen && (
        <div className="border-t border-gray-100 px-4 py-4 space-y-4 text-sm">
          <State s={s} st={st} act={act} />
          {created?.sent && <p className="font-semibold text-green-600">✓ Jukebox créé, accès envoyé à {created.to}</p>}
          <Access s={s} st={st} panel={panel} setPanel={setPanel} email={email} origin={origin} created={created} act={act} />
          <Functions s={s} st={st} act={act} />
          <Photos s={s} act={act} />
          <Details s={s} />
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
            <p className="text-xs text-gray-500 mr-auto">
              Créé le {fmtDate(Date.parse(s.createdAt))}{s.organizer && <> par <b>{s.organizer}</b> <button onClick={() => onShowCode(s.organizer)} className="text-fuchsia-600 underline">voir son code</button></>}
            </p>
            <button onClick={del} className="text-xs font-bold text-red-600 bg-red-50 px-3 py-1.5 rounded-full">Supprimer</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* État et suivi ; date de fin, avec tout ce qui la change : prolonger, délai, fermer, rouvrir. */
function State({ s, st, act }) {
  const [editing, setEditing] = useState(false);
  const reopen = () => (s.closedReason === "auto"
    ? act({ action: "prolong", days: 1 }, `« ${s.name} » est fermé par son délai.\n\nLe rouvrir jusqu'à demain 8 h ? (Ensuite : boutons +1 j / +7 j pour prolonger.)`)
    : act({ action: "close", closed: false }));
  return (
    <section className="space-y-2">
      <p className="text-gray-600">
        <b className="text-gray-900">{STATE[st]}</b> · {plural(s.played, "titre")} joué{s.played > 1 ? "s" : ""}, {s.queued} en attente · dernière activité {ago(s.lastActivity)}
        {s.player && <> · 🔊 son {st === "live" ? "en ce moment" : ago(s.player.at)} sur {s.player.kind === "tv" ? "la télé" : "l'ordinateur"}</>}
      </p>
      <div className="flex flex-wrap items-center gap-2">
        <span className={st === "ended" ? "text-red-600 font-semibold" : "text-gray-600"}>
          {!s.endsAt ? "⏳ Sans date de fin" : st === "ended" ? `🔒 Fermé le ${fmtWhen(s.endsAt)}${s.closedReason === "manual" ? " (à la main)" : ""}` : `⏳ Ouvert jusqu'au ${fmtWhen(s.endsAt)}`}
        </span>
        {s.endsAt && [1, 7].map((n) => (
          <button key={n} onClick={() => act({ action: "prolong", days: n })} title={`Prolonger de ${plural(n, "jour")}${st === "ended" ? " (rouvre le jukebox)" : ""}`}
            className="text-xs font-bold bg-fuchsia-50 text-fuchsia-700 px-2.5 py-1.5 rounded-full">+{n} j</button>
        ))}
        {st === "ended" && <button onClick={reopen} className="text-xs font-bold bg-green-100 text-green-800 px-3 py-1.5 rounded-full">🔓 Rouvrir</button>}
        <button onClick={() => setEditing((v) => !v)} aria-expanded={editing} className={small}>Changer le délai {editing ? "▴" : "▾"}</button>
        {st !== "ended" && <button onClick={() => act({ action: "close", closed: true }, `Fermer « ${s.name} » maintenant ?\n\nInvités, organisateur et écran d'affichage n'y auront plus accès. Vous pourrez le rouvrir.`)}
          className="text-xs font-bold bg-amber-100 text-amber-800 px-3 py-1.5 rounded-full">🔒 Fermer maintenant</button>}
      </div>
      {editing && <ValiditySelect value={s.validDays} className="text-xs" onChange={(days) => act({ action: "validity", days }, st === "live" ? "Le jukebox est en cours : changer son délai de fermeture maintenant ?" : null)} />}
    </section>
  );
}

/* Fonctions et réglages, repliés : un résumé de ce qui est actif suffit pendant la vie du jukebox.
 * Dépliés : valeur de chacun, et droit de l'organisateur à le changer. */
function Functions({ s, st, act }) {
  const change = (features, what) => {
    const verb = what.features ? `appliquer « ${what.label} »` : `changer « ${what.label} »`;
    act({ action: "features", features: what.features ? features : { [what.id]: features[what.id] } }, st === "live" ? `Le jukebox est en cours : ${verb} maintenant ?` : null);
  };
  return (
    <details className="group border border-gray-100 rounded-xl">
      <summary className="px-3 py-2.5 font-bold text-gray-900 cursor-pointer">🎛️ Fonctions et réglages
        <span className="block pl-4 pt-0.5 text-xs font-normal text-gray-500 group-open:hidden">{activeSummary(s.features, s.options).join(" · ")}</span>
      </summary>
      <div className="px-3 pb-3"><OptionsPanel features={s.features} options={s.options} onFeatures={change} onOptions={(options) => act({ action: "options", options })} /></div>
    </details>
  );
}

/* Une ligne par destinataire, actions en colonnes, un seul panneau ouvert. */
function Access({ s, st, panel, setPanel, email, origin, created, act }) {
  const base = `${origin}/jukebox/${s.code}`;
  // soirée ancienne sans code : créé à la demande
  const regie = async () => s.regieCode || (await act({ action: "regie" }))?.regieCode || null;
  const flip = async (kind) => {
    if (panel === kind) return setPanel(null);
    if (kind === "orga" && !(await regie())) return;
    setPanel(kind);
  };
  const newCode = async () => {
    if (!s.regieCode) return act({ action: "regie" });
    if (!confirm(`Nouveau code organisateur pour « ${s.name} » ? L'ancien et les liens déjà envoyés ne fonctionneront plus.`)) return;
    await act({ action: "regie", reset: true, logoutAll: confirm("Déconnecter aussi tous les appareils déjà autorisés ?\n\nOK : déconnecter · Annuler : les garder connectés") });
  };
  const send = (kind) => <button onClick={() => flip(kind)} aria-expanded={panel === kind} className={panel === kind ? cellOn : cell}>Envoyer {panel === kind ? "▴" : "▾"}</button>;
  const open = (path) => <Link href={path} target="_blank" className={cell}>Ouvrir ↗</Link>;
  const rows = [
    { kind: "orga", icon: "👤", title: "Organisateur",
      hint: <>Code <b className="font-mono tracking-wider">{s.regieCode ? fmtRegieCode(s.regieCode) : "—"}</b> <button onClick={newCode} className="underline">{s.regieCode ? "changer" : "créer"}</button>{(s.devices || []).length === 0 && <span className="text-amber-700"> · ⚠️ lien jamais ouvert</span>}</>,
      cells: <><Link href={`/jukebox/${s.code}/organiser`} className={cell}>Ouvrir</Link><Copy label="Copier le lien" text={async () => { const c = await regie(); return c && organiserLink(origin, s.code, c); }} />{send("orga")}</> },
    { kind: "guests", icon: "📱", title: "Invités",
      hint: <>{s.photos?.album ? "Proposent titres et photos" : "Proposent leurs titres"} · code <b className="font-mono tracking-wider">{formatCode(s.code)}</b></>,
      cells: <>{open(guestLink("", s.code, !!s.photos?.album))}<Copy label="Copier le lien" text={() => guestLink(origin, s.code, !!s.photos?.album)} />{send("guests")}<Link href={`/jukebox/${s.code}/affiche`} target="_blank" className={cell} title="Affiche à imprimer, avec le QR code">Affiche ↗</Link></> },
    { kind: "screen", icon: "📡", title: "Diffuser",
      hint: <>Écran du jukebox : télé, vidéoprojecteur ou à distance (muet ; « 🔊 Écouter ici » si l'écoute à distance est ouverte{s.distance ? " — ouverte" : ""})</>,
      cells: <>{open(`/jukebox/${s.code}/ecran`)}<Copy label="Copier le lien" text={() => `${base}/ecran`} /></> },
  ];
  return (
    <section className="space-y-2">
      <h3 className="font-bold text-gray-900">Accès</h3>
      <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
        {rows.map((r) => (
          <div key={r.kind} className="p-3 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="font-bold text-gray-900">{r.icon} {r.title}</p>
                <p className="text-xs text-gray-500">{r.hint}</p>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-[5.5rem_9.5rem_6.5rem_5.5rem] gap-1.5">{r.cells}</div>
            </div>
            {panel === r.kind && (
              <Send s={s} kind={r.kind} closed={st === "ended"} origin={origin} act={act} created={created}
                to={created?.to || email} />
            )}
          </div>
        ))}
      </div>
    </section>
  );
}

function Copy({ label, text }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      const t = await text();
      if (!t) return;
      await navigator.clipboard.writeText(t);
      setDone(true); setTimeout(() => setDone(false), 2000);
    } catch (e) { /* refusé */ }
  };
  return <button type="button" onClick={copy} className={cell}>{done ? "✓ Copié" : label}</button>;
}

/* Message prêt à transmettre ; organisateur : envoi par apps360 en plus. */
function Send({ s, kind, closed, origin, act, created, to: first }) {
  const [to, setTo] = useState(first || "");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState("");
  const orga = kind === "orga";
  const message = orga ? inviteText({ origin, code: s.code, name: s.name, regieCode: s.regieCode }) : guestText({ origin, code: s.code, name: s.name, photos: !!s.photos?.album });
  const submit = async (e) => {
    e.preventDefault();
    setSent(""); setBusy(true);
    const d = await act({ action: "sendAccess", to: to.trim(), origin });
    if (d) setSent(`✓ Envoyé à ${d.to}`);
    setBusy(false);
  };
  return (
    <div className="bg-fuchsia-50 border border-fuchsia-200 rounded-2xl p-3 space-y-3">
      {closed && <p className="text-xs text-amber-700">Le jukebox est fermé : le lien ne fonctionnera qu'une fois rouvert.</p>}
      <pre className="whitespace-pre-wrap break-words bg-white rounded-xl px-3 py-2 text-xs text-gray-700 font-sans">{message}</pre>
      <ShareActions subject={orga ? `Jukebox « ${s.name} » · organisateur` : `Jukebox « ${s.name} »`} message={message} />
      {orga && (
        <form onSubmit={submit} className="flex flex-wrap items-center gap-2">
          <input type="email" required value={to} onChange={(e) => setTo(e.target.value)} aria-label="Adresse e-mail de l'organisateur" placeholder="adresse@exemple.fr (non gardée)"
            className="flex-1 min-w-48 bg-white border-2 border-gray-200 rounded-xl px-3 py-1.5 focus:border-fuchsia-500 outline-none" />
          <button disabled={busy || !s.regieCode} className="bg-fuchsia-600 disabled:opacity-40 text-white font-bold px-4 py-2 rounded-full">{busy ? "Envoi…" : "Envoyer depuis apps360"}</button>
        </form>
      )}
      {sent && <p className="font-semibold text-green-600">{sent}</p>}
      {orga && created?.error && !sent && <p className="text-red-600 font-semibold">Jukebox créé, mais e-mail non envoyé : {created.error}</p>}
    </div>
  );
}

/* Nom modifié là où il s'affiche (✏️ en tête de la fiche). Entrée : enregistrer, Échap : annuler. */
function Rename({ s, act, onClose }) {
  const [name, setName] = useState(s.name);
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    const next = name.trim();
    if (!next || busy) return;
    if (next === s.name) return onClose();
    setBusy(true);
    const ok = await act({ action: "rename", name: next });
    if (ok) onClose(); // refusé : le champ reste ouvert, l'erreur s'affiche dessous
    else setBusy(false);
  };
  return (
    <form onSubmit={submit} onKeyDown={(e) => e.key === "Escape" && onClose()} className="flex-1 min-w-0 flex flex-wrap items-center gap-2 text-sm">
      <input autoFocus maxLength={MAX_NAME_LEN} value={name} onChange={(e) => setName(e.target.value)} aria-label="Nom du jukebox"
        className="flex-1 min-w-48 border-2 border-gray-200 rounded-xl px-3 py-1.5 text-base font-bold focus:border-fuchsia-500 outline-none" />
      <button disabled={!name.trim() || busy} className="bg-gray-900 disabled:opacity-30 text-white font-bold px-4 py-2 rounded-full">{busy ? "…" : "Enregistrer"}</button>
      <button type="button" onClick={onClose} className="font-bold text-gray-500 hover:text-gray-900 px-2 py-2">Annuler</button>
      {s.themeTitle && <p className="w-full text-xs text-amber-700">Sur l'écran et l'affiche, c'est le titre « {s.themeTitle} » qui s'affiche. Il se change dans la page Organiser, onglet Réglages › Thème du jukebox{s.features?.theme ? "" : " (fonction « Thème » à rendre modifiable d'abord)"}.</p>}
    </form>
  );
}

/* Albums photo, repliés ; la liste des albums n'est demandée qu'à l'ouverture. */
function Photos({ s, act }) {
  const [open, setOpen] = useState(false);
  const n = s.photos?.albums?.length || 0;
  return (
    <details onToggle={(e) => e.target === e.currentTarget && setOpen(e.currentTarget.open)} className="border border-gray-100 rounded-xl">
      <summary className="px-3 py-2.5 font-bold text-gray-900 cursor-pointer">📷 Albums photo <span className="font-normal text-xs text-gray-500">({n ? plural(n, "album") : "aucun"})</span></summary>
      {open && <div className="px-3 pb-3"><PhotoAlbums s={s} act={act} /></div>}
    </details>
  );
}

/* 📸 Écran commun avec Clic-Clac : albums autorisés pour la soirée (en haut, liste courte et stable)
 * et celui affiché au départ ; « + Créer un album pour ce jukebox » et « Ajouter un album existant » (replié) en dessous :
 * recherche, sinon les 10 derniers créés ; la page est recalée après chaque ajout (pas de saut).
 * Un album ajouté reste à sa place dans les résultats (« ✓ Ajouté ») : on peut en ajouter plusieurs
 * d'affilée. L'organisateur choisit ensuite l'album affiché parmi ceux-ci (page Organiser › 📺 Affichage). */
function PhotoAlbums({ s, act }) {
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const ph = s.photos || { albums: [], start: null, album: null };
  const chosen = ph.albums.map((x) => x.album);
  const [adding, setAdding] = useState(false);
  // la liste de la soirée (au-dessus) s'allonge à chaque ajout : la page est recalée pour que
  // la zone d'ajout reste sous le doigt (plusieurs ajouts d'affilée sans saut)
  const addRef = useRef(null);
  const addTop = useRef(null);
  const keep = () => { addTop.current = addRef.current?.getBoundingClientRect().top ?? null; };
  useLayoutEffect(() => {
    if (addTop.current == null || !addRef.current) return;
    const d = addRef.current.getBoundingClientRect().top - addTop.current;
    addTop.current = null;
    if (d) window.scrollBy(0, d);
  }, [chosen.length]);
  const loadList = () => fetch("/api/jukebox/super?albums=1", { cache: "no-store", headers: { "x-jukebox-super": getSuperToken() || "" } })
    .then((r) => r.json().then((d) => (r.ok ? setList(d.albums || []) : setErr(d.error || "Liste indisponible."))))
    .catch(() => setErr("Liste indisponible."));
  useEffect(() => { loadList(); }, []);
  // album créé avec le nom du jukebox et les réglages par défaut de Clic-Clac, relié aussitôt
  const [creating, setCreating] = useState(false);
  const [made, setMade] = useState(null); // album tout juste créé
  const create = async () => {
    if (creating) return;
    setCreating(true); setMade(null);
    const r = await act({ action: "albumCreate" }, chosen.length ? `Créer un autre album pour « ${s.name} » ?` : null);
    if (r?.album) { setMade(r.album); setAdding(false); loadList(); }
    setCreating(false);
  };
  // start : code, ou "" = aucun album au départ (l'organisateur affiche les photos quand il veut)
  const save = (albums, start, confirmText) => act({ action: "photoAlbums", albums, start: start === "" ? "" : albums.includes(start) ? start : albums[0] || null }, confirmText);
  const keepStart = ph.startOff ? "" : ph.start;
  const add = (a) => keep() || save([...chosen, a.code], keepStart ?? a.code,
    a.jukebox && a.jukebox !== s.code ? `« ${a.name} » est relié au jukebox ${formatCode(a.jukebox)} : l'ajouter ici le retire de ce jukebox. Continuer ?` : null);
  const remove = (c) => keep() || save(chosen.filter((x) => x !== c), keepStart === c ? null : keepStart);
  const known = new Map((list || []).map((a) => [a.code, a]));
  const flat = (t) => String(t || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
  const results = (list || []).filter((a) => !q || flat(`${a.name} ${a.code}`).includes(flat(q))).slice(0, 10); // ordre fixe : les plus récents d'abord
  const dateFr = (d) => new Date(`${d}T12:00:00`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", year: "numeric" });
  const sub = (a) => [a.code, a.eventDate && dateFr(a.eventDate), a.jukebox && a.jukebox !== s.code && `relié au jukebox ${formatCode(a.jukebox)}`].filter(Boolean).join(" · ");
  return (
    <div className="space-y-3">
      <div>
        <p className="text-xs font-semibold text-gray-500 mb-1">📸 Albums Clic-Clac sur l'écran</p>
        {chosen.length ? (
          <ul className="space-y-1">
            {ph.albums.map((x) => {
              const a = known.get(x.album) || { code: x.album, name: x.name };
              const isStart = ph.start === x.album;
              return (
                <li key={x.album} className="flex flex-wrap items-center justify-end gap-2 rounded-xl bg-fuchsia-50 px-3 py-1.5">
                  <span className="flex-1 min-w-0 basis-full sm:basis-0"><span className="block font-semibold text-gray-900 truncate">{a.name || a.code}</span><span className="block text-xs text-gray-500">{sub(a)}{ph.album === x.album ? " · affiché maintenant" : ""}</span></span>
                  {isStart ? <span className="shrink-0 text-xs font-bold text-fuchsia-700 px-2">★ Au départ</span>
                    : <button onClick={() => save(chosen, x.album)} className={`${small} shrink-0`}>Afficher au départ</button>}
                  <a href={`/clic-clac/super?album=${x.album}`} target="_blank" rel="noopener" title="Nom, date, quotas et accès, dans Clic-Clac" className={`${small} shrink-0`}>Régler ↗</a>
                  <button onClick={() => remove(x.album)} aria-label={`Retirer ${a.name || a.code}`} className="shrink-0 text-gray-400 hover:text-red-600 px-1.5">✕</button>
                </li>
              );
            })}
          </ul>
        ) : <p className="text-sm text-gray-500">Aucun album : écran Jukebox habituel.</p>}
        {chosen.length > 0 && (
          <div className="flex items-center gap-2 rounded-xl px-3 py-1.5 border border-dashed border-gray-200 mt-1">
            <span className="flex-1 min-w-0 text-sm text-gray-600">Aucun album au départ <span className="text-xs text-gray-400">(écran habituel ; l'organisateur affiche les photos quand il veut)</span></span>
            {ph.startOff ? <span className="shrink-0 text-xs font-bold text-fuchsia-700 px-2">★ Au départ</span>
              : <button onClick={() => save(chosen, "")} className={`${small} shrink-0`}>Choisir</button>}
          </div>
        )}
        {chosen.length > 0 && <p className="text-xs text-gray-400 mt-1">Chaque modification remet l'album du départ à l'écran. Ensuite, l'organisateur change l'album affiché depuis la page Organiser.</p>}
      </div>
      <div ref={addRef}>
        <div className="flex flex-wrap items-center gap-2">
          <button onClick={create} disabled={creating} className="text-xs font-bold bg-fuchsia-600 hover:bg-fuchsia-700 disabled:opacity-40 text-white px-3 py-1.5 rounded-full">{creating ? "Création…" : "+ Créer un album pour ce jukebox"}</button>
          <button onClick={() => setAdding((v) => !v)} aria-expanded={adding} className={small}>Ajouter un album existant {adding ? "▴" : "▾"}</button>
        </div>
        {made && <p role="status" className="mt-2 text-sm text-green-700">✓ Album « {made.name} » créé et relié. Pensez à indiquer la date de la fête : « Régler ↗ ».</p>}
        {adding && <div className="mt-2">
        {err && <p className="text-sm text-red-600">{err}</p>}
        {!list && !err && <p className="text-sm text-gray-400">Chargement des albums…</p>}
        {list && (
          <>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Chercher un album (nom ou code)" className="w-full border-2 border-gray-200 rounded-xl px-3 py-1.5 mb-1.5 text-sm focus:border-fuchsia-500 outline-none" />
            {!q && <p className="text-xs text-gray-400 mb-1">Les 10 derniers albums créés :</p>}
            <ul className="divide-y divide-gray-100">
              {results.map((a) => (
                <li key={a.code} className="flex items-center gap-2 py-1.5">
                  <span className="flex-1 min-w-0"><span className="block font-semibold text-gray-900 truncate">{a.name || a.code}</span><span className="block text-xs text-gray-500">{sub(a)}</span></span>
                  {chosen.includes(a.code) ? <span className="shrink-0 text-xs font-bold text-green-700 px-2">✓ Ajouté</span>
                    : <button onClick={() => add(a)} className={`${small} shrink-0`}>+ Ajouter</button>}
                </li>
              ))}
              {!results.length && <li className="py-2 text-sm text-gray-500">Aucun album ne correspond.</li>}
            </ul>
          </>
        )}
      </div>}
      </div>
    </div>
  );
}

function Details({ s }) {
  const [journal, setJournal] = useState(false); // chargé seulement à la demande
  const devices = s.devices || [];
  return (
    <details className="border border-gray-100 rounded-xl">
      <summary className="px-3 py-2.5 font-bold text-gray-900 cursor-pointer">📋 Appareils et journal <span className="font-normal text-xs text-gray-400">({plural(devices.length, "appareil")})</span></summary>
      <div className="px-3 pb-3 space-y-3">
        {devices.length > 0 ? (
          <ul className="space-y-1">
            {devices.map((d, i) => (
              <li key={i} className="text-gray-600">
                {/télé/i.test(d.label) ? "📺" : "📱"} {d.label} <span className="text-xs text-gray-400">· ajouté le {fmtDate(Date.parse(d.createdAt))}, vu {ago(Date.parse(d.lastSeen))}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-gray-500">Aucun appareil connecté avec le lien organisateur.</p>}
        <button onClick={() => setJournal((v) => !v)} aria-expanded={journal} className={small}>📜 {journal ? "Masquer" : "Afficher"} le journal</button>
        {journal && <Journal code={s.code} />}
      </div>
    </details>
  );
}
