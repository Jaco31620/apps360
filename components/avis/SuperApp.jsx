"use client";
/*
 * Avis — super-admin (/avis/super), modèle validé de Nuage de mots : ligne
 * repliée (titre, note, programme, habillage, code, réponses, moyennes, « Organiser ↗ » en nouvel
 * onglet) ; dépliée : une ligne par destinataire (Organisateur / Participants /
 * Écran d'affichage : Ouvrir · Copier le lien · Envoyer), réglages repliés
 * (titre, note, programme, habillage), bilan, duplication, suppression. Connexion commune du backoffice (session.js, clé
 * avis_super). Une lecture à l'ouverture, puis seulement sur « Actualiser ».
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { QRCodeCanvas } from "qrcode.react";
import Link from "next/link";
import AdminBar from "@/components/admin/AdminBar";
import { appToken, dropApp, ensureApp, login, logout } from "@/components/admin/session";
import PasswordInput from "@/components/PasswordInput";
import ShareActions from "@/components/jukebox/ShareActions";
import { MAX_TITLE_LEN, BRANDS, WORDS, avisMessage, guestLink, presenterLink, viewLink, bilanLink, fmtPresenterCode, formatCode, fmtNum } from "@/lib/avis";

async function api(body) {
  const res = await fetch("/api/avis/super", {
    method: "POST",
    headers: { "content-type": "application/json", "x-avis-super": appToken("avis") || "" },
    body: JSON.stringify(body),
  });
  const r = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(r.error || "Erreur."), { status: res.status });
  return r;
}

function ago(iso) {
  const d = Date.now() - Date.parse(iso);
  if (d < 90e3) return "à l'instant";
  if (d < 3600e3) return `il y a ${Math.round(d / 60e3)} min`;
  if (d < 48 * 3600e3) return `il y a ${Math.round(d / 3600e3)} h`;
  return `il y a ${Math.round(d / 86400e3)} j`;
}
const fmtDay = (iso) => (iso ? new Date(iso).toLocaleDateString("fr-FR", { day: "numeric", month: "long", year: "numeric" }) : "");
const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
const input = "w-full border-2 border-gray-200 rounded-xl px-3 py-2 text-sm focus:border-[#4C6CAE] outline-none";
const small = "text-xs border border-gray-300 text-gray-600 px-3 py-1 rounded-full hover:bg-gray-50 disabled:opacity-40";
const cell = "text-xs font-semibold px-2 py-1.5 rounded-full border border-gray-300 text-gray-700 hover:bg-gray-50 whitespace-nowrap";
const cellOn = "text-xs font-semibold px-2 py-1.5 rounded-full border border-[#14306B] bg-[#14306B] text-white whitespace-nowrap";
const FILTERS = [["all", "Toutes"], ["open", "Ouvertes"], ["closed", "Fermées"], ["empty", "Sans réponse"]];
const keep = { all: () => true, open: (s) => s.status === "open", closed: (s) => s.status !== "open", empty: (s) => !s.stats.count };

export default function SuperApp() {
  const [authed, setAuthed] = useState(undefined);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [data, setData] = useState(null); // { total, sessions }
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [openCode, setOpenCode] = useState(null);
  const [start, setStart] = useState(null); // accès ouverts d'office après création
  const [rowErr, setRowErr] = useState("");
  const [dirty, setDirty] = useState(false);
  const [creating, setCreating] = useState(false);

  useEffect(() => { ensureApp("avis").then(() => setAuthed(!!appToken("avis"))); }, []);

  const call = useCallback(async (body, onErr) => {
    setErr(""); onErr?.(""); setBusy(true);
    try {
      if (!appToken("avis")) await ensureApp("avis");
      return await api(body);
    } catch (e) {
      if (e.status === 401) { dropApp("avis"); setAuthed(false); setErr("Session expirée : reconnectez-vous."); }
      else (onErr || setErr)(e.message);
      return null;
    } finally { setBusy(false); }
  }, []);

  const load = useCallback(async () => {
    const r = await call({ action: "list" });
    if (r) setData(r);
  }, [call]);
  useEffect(() => { if (authed) load(); }, [authed, load]);

  const submit = async (e) => {
    e.preventDefault();
    setErr(""); setBusy(true);
    try { await login(pw); setPw(""); setAuthed(true); } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };

  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const canLeave = () => !dirty || confirm("Les réglages modifiés ne sont pas enregistrés. Les abandonner ?");
  const show = (code) => { setDirty(false); setRowErr(""); setStart(null); setOpenCode(code); };
  const flip = (s) => { if (canLeave()) show(openCode === s.code ? null : s.code); };
  const replace = (s) => setData((d) => ({ ...d, sessions: d.sessions.map((x) => (x.code === s.code ? s : x)) }));
  const patch = (code, p) => setData((d) => ({ ...d, sessions: d.sessions.map((x) => (x.code === code ? { ...x, ...p } : x)) }));
  const toggle = async (s) => {
    const r = await call({ action: s.status === "open" ? "close" : "open", code: s.code }, setRowErr);
    if (r) replace(r.session);
  };
  const newCode = async (s) => {
    if (!confirm(`Nouveau code organisateur pour « ${s.title} » ?\nL'ancien code et tous les appareils organisateurs perdront l'accès.`)) return;
    const r = await call({ action: "newcode", code: s.code }, setRowErr);
    if (r) patch(s.code, { presenterCode: r.presenterCode });
  };
  const added = (s, after = {}) => {
    setData((d) => ({ total: d.total + 1, sessions: [s, ...d.sessions] }));
    setQ(""); setFilter("all");
    show(s.code);
    setStart({ code: s.code, ...after });
  };
  const duplicate = async (s) => {
    if (!canLeave()) return;
    const r = await call({ action: "duplicate", code: s.code }, setRowErr);
    if (r) added(r.session, { ok: "✓ Copie créée (même questionnaire, sans les réponses)" });
  };
  const remove = async (s) => {
    if (!confirm(`Supprimer définitivement « ${s.title} » (${plural(s.stats.count, "réponse")}) ?`)) return;
    if (await call({ action: "delete", code: s.code }, setRowErr)) {
      setData((d) => ({ total: d.total - 1, sessions: d.sessions.filter((x) => x.code !== s.code) }));
      show(null);
    }
  };

  if (authed === undefined) return null;
  if (!authed) {
    return (
      <Page>
        <form onSubmit={submit} className="max-w-sm mx-auto bg-white rounded-3xl shadow-xl p-7 mt-10 space-y-4">
          <h1 className="text-xl font-black">Super-admin Avis</h1>
          <PasswordInput autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Mot de passe" className={input} />
          {err && <p className="text-red-600 text-sm">{err}</p>}
          <button disabled={busy || !pw} className="w-full bg-gray-900 text-white font-bold py-3 rounded-full disabled:opacity-50">Se connecter</button>
        </form>
      </Page>
    );
  }

  const all = data?.sessions || [];
  const needle = q.trim().toLowerCase();
  const digits = needle.replace(/\s/g, "");
  const matches = (s) => !needle || [s.title, s.note, s.series].some((x) => x.toLowerCase().includes(needle)) || (digits && s.code.includes(digits));
  const shown = all.filter((s) => (s.code === openCode && dirty) || (keep[filter](s) && matches(s)));
  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#2E8534]">Super-admin</p>
          <h1 className="text-3xl font-black text-[#14306B]">Avis</h1>
          {data && <p className="text-sm text-gray-500">{plural(data.total, "session")}{data.total > all.length ? ` (${all.length} affichées)` : ""} · {plural(all.reduce((t, s) => t + s.stats.count, 0), "réponse")}</p>}
        </div>
        <div className="flex items-center gap-3">
          <button onClick={() => setCreating(true)} disabled={creating} className="bg-[#2E8534] text-white font-bold px-4 py-2 rounded-full text-sm disabled:opacity-40">+ Nouvelle session</button>
          <button onClick={load} disabled={busy} className="border-2 border-gray-200 font-bold px-4 py-2 rounded-full text-sm disabled:opacity-40">↻ Actualiser</button>
          <button onClick={() => { logout(); setData(null); setOpenCode(null); setAuthed(false); }} className="text-sm text-gray-400 underline" title="Déconnecte aussi le backoffice et les autres super-admins">Se déconnecter</button>
        </div>
      </div>
      {err && <p className="text-red-600 text-sm mb-3">{err}</p>}
      {creating && <Create call={call} busy={busy} canLeave={canLeave} onCancel={() => setCreating(false)}
        onCreated={(s, after) => { setCreating(false); added(s, after); }} />}
      {all.length > 0 && (
        <div className="space-y-3 mb-4">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Rechercher (titre, code, note, programme)" className={`${input} bg-white`} />
          <div className="flex flex-wrap gap-2">
            {FILTERS.map(([k, label]) => (
              <button key={k} onClick={() => setFilter(k)} aria-pressed={filter === k}
                className={`text-xs font-bold px-3 py-1.5 rounded-full ${filter === k ? "bg-gray-900 text-white" : "bg-white border border-gray-200 text-gray-600"}`}>
                {label} ({all.filter(keep[k]).length})
              </button>
            ))}
            {shown.length > 1 && shown.length <= 60 && (needle || filter !== "all") && (
              <a href={bilanLink("", shown.map((x) => x.code), true)} target="_blank" rel="noopener" className="text-xs font-bold px-3 py-1.5 rounded-full bg-white border border-[#14306B] text-[#14306B]">📄 Bilan des {shown.length} sessions affichées ↗</a>
            )}
          </div>
        </div>
      )}
      {!data && !err && <p className="text-gray-400 text-center py-10">Chargement…</p>}
      {data && shown.length === 0 && <p className="text-gray-400 text-center py-10">Aucune session.</p>}
      <div className="space-y-2">
        {shown.map((s) => (
          <div key={s.code} className="bg-white rounded-2xl border border-[#8FAADC]/50 overflow-hidden">
            <div className="flex items-center gap-3 px-4 py-3">
              <button onClick={() => flip(s)} className="flex-1 min-w-0 flex items-center gap-3 text-left" aria-expanded={openCode === s.code}>
                <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${s.status === "open" ? "bg-green-500" : "bg-gray-300"}`} title={s.status === "open" ? "Réponses ouvertes" : s.status === "draft" ? "En préparation" : "Réponses fermées"} />
                <span className="min-w-0">
                  <span className="block font-bold text-gray-900 truncate">{s.title}</span>
                  {(s.note || s.series) && <span className="block text-xs text-[#4C6CAE] truncate">{s.series && `📁 ${s.series}`}{s.series && s.note && " · "}{s.note && `📝 ${s.note}`}</span>}
                  <span className="block text-xs text-gray-500">
                    <span className="font-mono font-bold text-[#2E8534]">{formatCode(s.code)}</span>
                    {s.brand && <span className="font-semibold text-[#2E8534]"> · {BRANDS[s.brand]?.label || s.brand}</span>}
                    {s.word !== "atelier" && ` · ${WORDS[s.word]?.label}`}
                    {s.status === "draft" ? " · 📝 en préparation" : s.status !== "open" && " · 🔒 fermée"} · {plural(s.stats.count, "réponse")}
                    {s.stats.count > 0 && ` · ${fmtNum(s.stats.satisfaction)}/5 · ${fmtNum(s.stats.recommend)}/10`} · actif {ago(s.activeAt)}
                  </span>
                </span>
              </button>
              <a href={`/avis/${s.code}/presenter?super`} target="_blank" rel="noopener" className="text-xs sm:text-sm font-bold bg-gray-900 text-white px-3 py-1.5 rounded-full shrink-0">Organiser ↗</a>
              <button onClick={() => flip(s)} className="text-gray-400 text-sm shrink-0" aria-label={openCode === s.code ? "Replier" : "Déplier"}>{openCode === s.code ? "▲" : "▼"}</button>
            </div>

            {openCode === s.code && (
              <div className="border-t border-gray-100 px-4 py-4 space-y-5 text-sm">
                {rowErr && <p className="text-red-600">{rowErr}</p>}
                <Access key={start?.code === s.code ? "new" : "row"} s={s} call={call} busy={busy} dirty={dirty} start={start?.code === s.code ? start : null}
                  onToggle={() => toggle(s)} onNewCode={() => newCode(s)} />
                <details className="border-t border-gray-100 pt-4">
                  <summary className="cursor-pointer font-bold text-gray-900">⚙️ Réglages{dirty && <span className="ml-2 text-xs font-semibold text-amber-700">modifiés, non enregistrés</span>}</summary>
                  <div className="pt-3"><Edit s={s} call={call} busy={busy} onDirty={setDirty} onSaved={replace} /></div>
                </details>
                <div className="flex flex-wrap items-center gap-2 border-t border-gray-100 pt-4">
                  <p className="text-xs text-gray-500 mr-auto">Créée le {fmtDay(s.createdAt)} · suppression automatique le {fmtDay(s.purgeAt)} sans nouvelle activité</p>
                  {s.stats.count > 0 && <a href={bilanLink("", [s.code], true)} target="_blank" rel="noopener" className={small}>📄 Bilan ↗</a>}
                  <button onClick={() => duplicate(s)} disabled={busy} className={small}>Dupliquer</button>
                  <button onClick={() => remove(s)} disabled={busy} className="text-xs text-red-500 underline disabled:opacity-40">Supprimer</button>
                </div>
              </div>
            )}
          </div>
        ))}
      </div>
    </Page>
  );
}

function Page({ children }) {
  return (
    <div className="min-h-screen bg-[#E8EEF8]">
      <AdminBar current="avis" />
      <div className="max-w-5xl mx-auto px-4 py-6">
        <Link href="/avis" className="inline-flex items-center gap-2 text-sm font-bold text-gray-500 mb-4">
          <img src="/icon-apps360.svg" alt="" className="w-5 h-5 rounded" /> Avis
        </Link>
        {children}
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <label className="block space-y-1"><span className="text-xs font-semibold text-gray-600">{label}</span>{children}</label>;
}
const Optional = () => <span className="font-normal text-gray-400">(facultatif)</span>;
function Fields({ v, set }) {
  return (
    <>
      <Field label="Titre"><input name="avis-session-title" autoComplete="off" data-1p-ignore data-lpignore="true" maxLength={MAX_TITLE_LEN} value={v.title} onChange={(e) => set({ title: e.target.value })} className={input} /></Field>
      <div className="grid sm:grid-cols-2 gap-3">
        <Field label={<>Programme <Optional /></>}><input value={v.series} maxLength={80} onChange={(e) => set({ series: e.target.value })} placeholder="Regroupe les sessions pour un bilan" className={input} /></Field>
        <Field label="Habillage">
          <select value={v.brand} onChange={(e) => set({ brand: e.target.value })} className={input}>
            {Object.entries(BRANDS).map(([k, b]) => <option key={k} value={k === "apps360" ? "" : k}>{b.label}</option>)}
          </select>
        </Field>
      </div>
      <Field label={<>Note interne <Optional /></>}><input value={v.note} maxLength={300} onChange={(e) => set({ note: e.target.value })} placeholder="Client, lieu, intervenant…" className={input} /></Field>
    </>
  );
}

function Edit({ s, call, busy, onDirty, onSaved }) {
  const pick = (x) => ({ title: x.title, note: x.note, series: x.series, brand: x.brand });
  const [base, setBase] = useState(() => pick(s));
  const [v, setV] = useState(base);
  const [saved, setSaved] = useState(false);
  const [err, setErr] = useState("");
  const dirty = ["title", "note", "series", "brand"].some((k) => v[k] !== base[k]);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  const set = (p) => { setV({ ...v, ...p }); setSaved(false); };
  const submit = async (e) => {
    e.preventDefault();
    const r = await call({ action: "edit", code: s.code, ...v }, setErr);
    if (!r) return;
    onSaved(r.session);
    const fresh = pick(r.session);
    setBase(fresh); setV(fresh); setSaved(true);
  };
  return (
    <form onSubmit={submit} className="space-y-3">
      <Fields v={v} set={set} />
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy || !dirty || !v.title.trim()} className="bg-[#14306B] disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full text-sm">Enregistrer</button>
        {dirty && <button type="button" onClick={() => setV(base)} className={small}>Annuler</button>}
        {saved && !dirty && <span className="font-semibold text-green-600">✓ Enregistré</span>}
        {err && <span className="text-red-600">{err}</span>}
        <span className="text-xs text-gray-400">Questions, commentaires, export et réinitialisation : bouton Organiser.</span>
      </div>
    </form>
  );
}

function Create({ call, busy, canLeave, onCreated, onCancel }) {
  const [v, setV] = useState({ title: "", note: "", series: "", brand: "" });
  const [to, setTo] = useState("");
  const [err, setErr] = useState("");
  const set = (p) => setV({ ...v, ...p });
  const mail = to.trim();
  const submit = async (e) => {
    e.preventDefault();
    if (!canLeave()) return;
    const r = await call({ action: "create", ...v }, setErr);
    if (!r) return;
    if (!mail) return onCreated(r.session, { ok: "✓ Session créée" });
    let error = "";
    const sent = await call({ action: "send", code: r.session.code, kind: "presenter", to: mail }, (m) => { error = m; });
    onCreated(r.session, sent ? { ok: `✓ Session créée, accès envoyé à ${mail}` } : { to: mail, ok: "✓ Session créée", error: `L'e-mail n'est pas parti : ${error || "service indisponible."} Réessayez ci-dessous.` });
  };
  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-[#2E8534]/40 p-4 space-y-3 mb-4">
      <h2 className="font-bold">Nouvelle session</h2>
      <Fields v={v} set={set} />
      <p className="text-xs text-gray-500">La session commence « en préparation » : l'organisateur vérifie le questionnaire (Organiser ↗) puis ouvre les réponses.</p>
      <Field label={<>Envoyer l'accès organisateur à <Optional /></>}>
        <input type="email" value={to} onChange={(e) => setTo(e.target.value)} placeholder="adresse@exemple.fr (non gardée)" className={input} />
      </Field>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button disabled={busy || !v.title.trim()} className="bg-[#2E8534] disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full text-sm">{mail ? "Créer et envoyer" : "Créer"}</button>
        <button type="button" onClick={onCancel} className={small}>Annuler</button>
      </div>
    </form>
  );
}

/* Une ligne par destinataire : Ouvrir · Copier le lien · Envoyer (un seul panneau ouvert). */
function Access({ s, call, busy, dirty, start, onToggle, onNewCode }) {
  const [panel, setPanel] = useState(start ? "presenter" : null);
  const origin = window.location.origin;
  const open = s.status === "open";
  const flip = (k) => setPanel(panel === k ? null : k);
  const rows = [
    { kind: "presenter", icon: "👤", title: "Organisateur", url: presenterLink(origin, s), href: `/avis/${s.code}/presenter?super`, tab: true,
      hint: <>Voit les résultats, les commentaires, exporte · code <b className="font-mono tracking-wider">{fmtPresenterCode(s.presenterCode)}</b> <button onClick={onNewCode} disabled={busy} className="underline">changer</button></> },
    { kind: "guest", icon: "📱", title: "Participants", url: guestLink(origin, s.code), href: guestLink("", s.code), tab: true, qr: true,
      hint: <>Donnent leur avis · code <b className="font-mono tracking-wider">{formatCode(s.code)}</b></> },
    { kind: "view", icon: "📺", title: "Écran d'affichage", url: viewLink(origin, s.code), href: viewLink("", s.code), tab: true,
      hint: "Résultats en direct, sans réglages ni commentaires" },
  ];
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="font-bold text-gray-900 mr-auto">Accès</h3>
        <span className="text-xs text-gray-600">{open ? "🟢 Réponses ouvertes" : s.status === "draft" ? "📝 En préparation" : "🔒 Réponses fermées"}</span>
        <button onClick={onToggle} disabled={busy} className={`${small} font-bold`}>{open ? "Fermer" : "Ouvrir"}</button>
      </div>
      {start?.ok && <p className="font-semibold text-green-600">{start.ok}</p>}
      <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
        {rows.map((r) => (
          <div key={r.kind} className="p-3 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="font-bold text-gray-900">{r.icon} {r.title}</p>
                <p className="text-xs text-gray-500">{r.hint}</p>
              </div>
              <div className="grid grid-cols-3 sm:grid-cols-[5.5rem_8.5rem_6.5rem_4.5rem] gap-1.5 text-center">
                <a href={r.href} target="_blank" rel="noopener" className={cell}>Ouvrir ↗</a>
                <CopyLink url={r.url} />
                <button onClick={() => flip(r.kind)} aria-expanded={panel === r.kind} className={panel === r.kind ? cellOn : cell}>Envoyer {panel === r.kind ? "▴" : "▾"}</button>
                {r.qr && <button onClick={() => flip("qr")} aria-expanded={panel === "qr"} className={panel === "qr" ? cellOn : cell}>QR {panel === "qr" ? "▴" : "▾"}</button>}
              </div>
            </div>
            {r.qr && panel === "qr" && <Qr s={s} url={r.url} />}
            {panel === r.kind && <Send s={s} kind={r.kind} call={call} busy={busy} dirty={dirty} start={r.kind === "presenter" ? start : null} />}
          </div>
        ))}
      </div>
    </section>
  );
}

function CopyLink({ url }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try { await navigator.clipboard.writeText(url); setDone(true); setTimeout(() => setDone(false), 2000); } catch (e) { /* refusé */ }
  };
  return <button type="button" onClick={copy} className={cell}>{done ? "✓ Copié" : "Copier le lien"}</button>;
}

function Qr({ s, url }) {
  const qr = useRef(null);
  const save = () => {
    const a = document.createElement("a");
    a.href = qr.current.toDataURL("image/png");
    a.download = `avis-${s.code}-qr.png`;
    a.click();
  };
  return (
    <div className="flex items-center gap-4">
      <QRCodeCanvas ref={qr} value={url} size={512} marginSize={2} fgColor="#14306B" style={{ width: 112, height: 112 }} />
      <button onClick={save} className={small}>⬇ Télécharger (PNG)</button>
    </div>
  );
}

function Send({ s, kind, call, busy, dirty, start }) {
  const [to, setTo] = useState(start?.to || "");
  const [sent, setSent] = useState("");
  const [err, setErr] = useState(start?.error || "");
  if (dirty) return <p className="text-amber-700">Enregistrez d'abord les réglages modifiés : le message reprendrait l'ancien titre.</p>;
  const m = avisMessage(kind, window.location.origin, s);
  const send = async (e) => {
    e.preventDefault();
    setSent("");
    if (await call({ action: "send", code: s.code, kind, to }, setErr)) setSent(`✓ Envoyé à ${to}`);
  };
  return (
    <div className="bg-gray-50 border rounded-xl p-3 space-y-3">
      <pre className="whitespace-pre-wrap break-words font-sans text-sm">{m.text}</pre>
      {kind === "guest" && s.status !== "open" && <p className="text-xs text-amber-700">{s.status === "draft" ? "Session en préparation" : "Les réponses sont fermées"} : les participants ne pourront pas répondre pour l'instant.</p>}
      <ShareActions subject={m.subject} message={m.text} />
      <form onSubmit={send} className="flex flex-wrap items-center gap-2">
        <input type="email" required value={to} onChange={(e) => setTo(e.target.value)} aria-label="Adresse e-mail" placeholder="adresse@exemple.fr (non gardée)" className={`${input} bg-white flex-1 min-w-48`} />
        <button disabled={busy} className="bg-[#14306B] disabled:opacity-40 text-white font-bold px-4 py-2 rounded-full text-sm">Envoyer depuis apps360</button>
      </form>
      {sent && <p className="font-semibold text-green-600">{sent}</p>}
      {err && <p className="text-red-600">{err}</p>}
    </div>
  );
}
