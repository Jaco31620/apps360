"use client";
/*
 * Clic-Clac — super-admin (/clic-clac/super), même présentation que le Jukebox :
 * onglets Albums (création, filtres, un seul album déplié) et Réglages (nouveaux albums,
 * stockage, mot de passe). Fiche : nom (✏️), état et dates, accès (une ligne par
 * destinataire), fonctions et réglages repliés, création / supprimer. Une information
 * se modifie là où elle s'affiche, et chaque changement est enregistré aussitôt.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import DateInput from "@/components/DateInput";
import InlineEdit from "@/components/admin/InlineEdit";
import { SearchInput } from "@/components/jukebox/superadmin/shared";
import { QRCodeCanvas } from "qrcode.react";
import Link from "next/link";
import AdminBar from "@/components/admin/AdminBar";
import PasswordInput from "@/components/PasswordInput";
import ChangePasswordForm from "@/components/ChangePasswordForm";
import { ensureApp } from "@/components/admin/session";
import { api, superToken, storage, formatBytes, formatDate } from "./client";
import { normalizeLive, computeExpiry, MAX_NAME } from "@/lib/clicclac/settings";
import OptionsPanel, { activeSummary } from "./OptionsPanel";
import { guestLink, liveLink, organizerLink, organizerMessage } from "@/lib/clicclac/messages";
import ShareActions from "@/components/jukebox/ShareActions";
import AppIcon from "@/components/AppIcon";

// Ordres de grandeur des offres gratuites (stockage)
const STORAGE_FREE = { supabase: 1e9, r2: 10e9 };
const SOON_DAYS = 7; // alerte avant suppression
const small = "text-xs font-bold bg-gray-100 hover:bg-gray-200 px-3 py-1.5 rounded-full disabled:opacity-40";
const RETENTIONS = [7, 15, 30, 60, 90, 180, 365];
const plural = (n, w) => `${n} ${w}${n > 1 ? "s" : ""}`;
const daysLeft = (a) => (a.expires_at ? Math.max(0, Math.ceil((new Date(a.expires_at) - Date.now()) / 864e5)) : null);
const isSoon = (a) => a.expires_at != null && daysLeft(a) <= SOON_DAYS;
const STATUSES = [
  { id: "all", label: "Tous", test: () => true },
  { id: "open", label: "🟢 Ouverts", hint: "Les invités peuvent envoyer des photos.", test: (a) => a.settings.uploadsOpen },
  { id: "closed", label: "📪 Fermés", hint: "Envois fermés : album en lecture seule.", test: (a) => !a.settings.uploadsOpen },
  { id: "soon", label: "⚠️ Bientôt supprimés", hint: `Suppression dans ${SOON_DAYS} jours ou moins.`, test: isSoon },
];
const cell = "text-xs font-bold px-2 py-2 rounded-full bg-gray-100 hover:bg-gray-200 text-gray-800 whitespace-nowrap text-center disabled:opacity-40";
const cellOn = "text-xs font-bold px-2 py-2 rounded-full bg-[#ff5a5f] text-white whitespace-nowrap text-center";

export default function SuperApp() {
  const [token, setToken] = useState(undefined);
  const [pw, setPw] = useState("");
  const [err, setErr] = useState("");
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("albums");
  const [status, setStatus] = useState("all");
  const [filter, setFilter] = useState("");
  const [origin, setOrigin] = useState("");
  const [loadErr, setLoadErr] = useState("");
  const [openId, setOpenId] = useState(null); // album déplié
  const [fresh, setFresh] = useState(null); // album tout juste créé : panneau d'envoi ouvert
  const [pins, setPins] = useState({}); // codes organisateur connus (création, nouveau code) : jamais relisibles ensuite

  const wanted = useRef(null); // ?album=CODE (fiche d'un jukebox) : album à déplier
  useEffect(() => {
    setOrigin(window.location.origin);
    wanted.current = new URLSearchParams(window.location.search).get("album")?.toUpperCase() || null;
    if (!wanted.current) { setToken(superToken()); return; }
    history.replaceState(null, "", window.location.pathname);
    ensureApp("clicclac").finally(() => setToken(superToken())); // connecté au backoffice : pas de mot de passe à retaper
  }, []);
  useEffect(() => {
    if (!wanted.current || !data) return;
    const a = data.albums.find((x) => x.code === wanted.current);
    wanted.current = null;
    if (!a) return;
    setOpenId(a.id);
    setTimeout(() => document.getElementById(`album-${a.code}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 50);
  }, [data]);

  const load = useCallback(async () => {
    if (!token) return;
    try { setData(await api("/super/albums", { token })); setLoadErr(""); }
    catch (e) { if (e.status === 401) { storage.set("cc_super", null); setToken(null); } else setLoadErr(e.message); }
  }, [token]);
  useEffect(() => { load(); }, [load]);
  const flip = (id) => { setFresh(null); setOpenId(openId === id ? null : id); };
  const onPin = (id, pin) => setPins((x) => ({ ...x, [id]: pin }));
  const onCreated = async (r) => {
    setStatus("all"); setFilter("");
    onPin(r.id, r.pin); setFresh(r.id); setOpenId(r.id);
    await load();
  };

  const login = async (e) => {
    e.preventDefault();
    setErr("");
    try { const r = await api("/super/login", { method: "POST", body: { password: pw } }); storage.set("cc_super", r.token); setToken(r.token); setPw(""); }
    catch (e2) { setErr(e2.message); }
  };

  if (token === undefined) return null;
  if (!token) {
    return (
      <Page>
        <form onSubmit={login} className="max-w-sm mx-auto bg-white rounded-3xl shadow-xl p-7 mt-10 space-y-4">
          <h1 className="text-xl font-black">Super-admin Clic-Clac</h1>
          <PasswordInput autoFocus value={pw} onChange={(e) => setPw(e.target.value)} placeholder="Mot de passe"
            className="w-full border-2 border-gray-200 rounded-xl px-4 py-3 focus:border-[#ff5a5f] outline-none" />
          {err && <p className="text-red-600 text-sm">{err}</p>}
          <button className="w-full bg-gray-900 text-white font-bold py-3 rounded-full">Se connecter</button>
        </form>
      </Page>
    );
  }

  return (
    <Page>
      <div className="flex flex-wrap items-end justify-between gap-3 mb-5">
        <div>
          <p className="text-xs font-bold uppercase tracking-wider text-[#ff5a5f]">Super-admin</p>
          <h1 className="text-3xl font-black text-gray-900">Albums Clic-Clac</h1>
        </div>
        <button onClick={() => { setOpenId(null); setPins({}); setData(null); storage.set("cc_super", null); setToken(null); }} className="text-sm text-gray-400 underline">Se déconnecter</button>
      </div>

      {data && (() => {
        const r2 = data.storage === "r2", free = STORAGE_FREE[r2 ? "r2" : "supabase"];
        return (
          <div className="bg-white rounded-2xl border border-orange-100 p-4 mb-5">
            <div className="flex justify-between text-sm"><span className="font-semibold">Stockage utilisé (tous albums) · {r2 ? "Cloudflare R2" : "Supabase"}</span><span>{formatBytes(data.totalBytes)} / {r2 ? "10 Go gratuits" : "~1 Go (offre gratuite)"}</span></div>
            <div className="h-2 bg-gray-100 rounded-full mt-2 overflow-hidden"><div className={`h-full ${data.totalBytes >= free * 0.8 ? "bg-red-600" : "bg-[#ff5a5f]"}`} style={{ width: `${Math.min(100, (data.totalBytes / free) * 100)}%` }} /></div>
            {data.totalBytes >= free * 0.8 && (
              <p className="text-xs font-semibold text-red-600 mt-1">⚠️ {data.totalBytes >= free ? "Offre gratuite dépassée" : "Plus de 80 % de l'offre gratuite utilisés"}{r2 ? " : au-delà de 10 Go, environ 0,015 $ par Go et par mois (pas de blocage)." : "."}</p>
            )}
            <p className="text-xs text-gray-400 mt-1">{r2
              ? "Au-delà de 10 Go : environ 0,015 $ par Go et par mois, sans blocage. Le volume téléchargé (galeries, écran d'affichage, ZIP) est gratuit et illimité."
              : "Le volume téléchargé (consultation des galeries) compte aussi dans l'offre gratuite Supabase (~5 Go/mois, partagés avec les autres applis)."}</p>
          </div>
        );
      })()}

      <div className="flex gap-1 bg-white border border-orange-100 rounded-full p-1 mb-4 w-fit">
        {[["albums", `📸 Albums${data?.albums.length ? ` (${data.albums.length})` : ""}`], ["settings", "⚙️ Réglages"]].map(([id, label]) => (
          <button key={id} onClick={() => setTab(id)} aria-pressed={tab === id}
            className={`px-4 py-2 rounded-full font-bold text-sm whitespace-nowrap ${tab === id ? "bg-[#ff5a5f] text-white" : "text-gray-500 hover:text-gray-900"}`}>{label}</button>
        ))}
      </div>
      {loadErr && <p className="text-red-600 text-sm mb-3">{loadErr} <button onClick={load} className="underline">Réessayer</button></p>}

      {tab === "albums" && data && <Albums {...{ data, status, setStatus, filter, setFilter }}
        create={<CreateForm token={token} defaults={data.defaults} onCreated={onCreated} />}
        row={(a) => <AlbumRow key={a.id} a={a} token={token} origin={origin} reload={load} open={openId === a.id} fresh={fresh === a.id}
          pin={pins[a.id]} onPin={(pin) => onPin(a.id, pin)} onFlip={() => flip(a.id)} />} />}

      {tab === "settings" && data && (
        <div className="space-y-4">
          <Defaults token={token} defaults={data.defaults} reload={load} />
          <div className="grid md:grid-cols-2 gap-4 items-start">
            <div className={box}>
              <h2 className="font-bold text-base text-gray-900 mb-2">Mot de passe</h2>
              <ChangePasswordForm accent="bg-[#ff5a5f]" note="Le même mot de passe sert au super-admin Jukebox."
                onSubmit={(current, next) => api("/super/password", { method: "POST", token, body: { current, next } })} />
            </div>
            <div className={box}>
              <h2 className="font-bold text-base text-gray-900">Stockage</h2>
              <MigrateR2 token={token} />
            </div>
          </div>
        </div>
      )}
    </Page>
  );
}

const box = "bg-white rounded-2xl border border-orange-100 p-5 text-sm";

/* Création, filtres par état et recherche, puis la liste. */
function Albums({ data, status, setStatus, filter, setFilter, create, row }) {
  const q = filter.trim().toLowerCase();
  const test = STATUSES.find((x) => x.id === status).test;
  const shown = data.albums.filter((a) => test(a) && (!q || `${a.name} ${a.code} ${a.admin_email || ""}`.toLowerCase().includes(q)));
  return (
    <>
      {create}
      <div className="mt-4 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap bg-white border border-orange-100 rounded-2xl p-0.5 text-sm">
            {STATUSES.map((st) => (
              <button key={st.id} onClick={() => setStatus(st.id)} title={st.hint} aria-pressed={status === st.id}
                className={`px-3 py-1.5 rounded-xl font-bold whitespace-nowrap ${status === st.id ? "bg-[#ff5a5f] text-white" : "text-gray-500 hover:text-gray-900"}`}>
                {st.label} <span className="font-normal opacity-70">{data.albums.filter(st.test).length}</span>
              </button>
            ))}
          </div>
          {(data.albums.length > 5 || filter) && <SearchInput value={filter} onChange={setFilter} placeholder="Nom, code ou e-mail" className="flex-1 min-w-[200px]" />}
        </div>
        {!data.albums.length && <p className="text-gray-400 text-center py-10">Aucun album.</p>}
        {data.albums.length > 0 && !shown.length && <p className="text-gray-400 text-center py-6">Aucun album ne correspond.</p>}
        {shown.map(row)}
      </div>
    </>
  );
}

function Page({ children }) {
  return (
    <div className="min-h-screen bg-[#fff8f3]" style={{ "--opt": "#ff5a5f", "--opt-soft": "#ffb3b5" }}>
      <AdminBar current="clicclac" />
      <div className="max-w-5xl mx-auto px-4 py-6">
        <Link href="/clic-clac" className="inline-flex items-center gap-2 text-sm font-bold text-gray-500 mb-4">
          <AppIcon app="clicclac" /> Clic-Clac
        </Link>
        {children}
      </div>
    </div>
  );
}

const input = "w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-[#ff5a5f] outline-none";

/* Durée de conservation après l'événement. */
function RetentionSelect({ value, onChange, className = "" }) {
  return (
    <select value={value} onChange={(e) => onChange(Number(e.target.value))} aria-label="Durée de conservation"
      title="L'album et ses photos sont supprimés automatiquement ce délai après l'événement (ou après la création, sans date)."
      className={`border-2 border-gray-200 rounded-xl px-2 py-1.5 font-semibold bg-white ${className}`}>
      {[...new Set([...RETENTIONS, value])].sort((x, y) => x - y).map((n) => <option key={n} value={n}>Suppression : {n} jours après</option>)}
    </select>
  );
}

/* Modifications enregistrées aussitôt, l'une après l'autre (elles portent sur la même ligne en
 * base) ; la liste n'est relue qu'une fois la dernière passée. run(fn) → résultat, ou null si refusé. */
function useInstantSave(reload) {
  const [state, setState] = useState(""); // "" | saving | saved
  const [err, setErr] = useState("");
  const queue = useRef(Promise.resolve());
  const waiting = useRef(0);
  const run = useCallback((fn) => {
    waiting.current++; setState("saving"); setErr("");
    const p = queue.current.then(fn).then((v) => v ?? true, (e) => { setErr(e.message); return null; }).then(async (v) => {
      if (--waiting.current) return v;
      await reload();
      if (!waiting.current) setState(v ? "saved" : "");
      return v;
    });
    queue.current = p;
    return p;
  }, [reload]);
  const note = err ? <p className="font-semibold text-red-600">{err}</p> : <p className="text-xs text-gray-400">{state === "saving" ? "Enregistrement…" : state === "saved" ? "✓ Enregistré" : "Chaque changement est enregistré aussitôt."}</p>;
  return { run, err, note, busy: state === "saving", idle: () => !waiting.current };
}

/* Fonctions et réglages d'un album, repliés : un résumé suffit pendant la vie de l'album. */
function Functions({ a, token, patch, run, note, idle }) {
  const [s, setS] = useState(a.settings);
  const [live, setLive] = useState(null);
  const [open, setOpen] = useState(false);
  const [liveErr, setLiveErr] = useState("");
  const loadLive = useCallback(async () => {
    try { setLive(normalizeLive((await api(`/${a.code}/live`)).cfg)); setLiveErr(""); } catch (e) { setLiveErr(e.message); }
  }, [a.code]);
  useEffect(() => { if (idle()) setS(a.settings); }, [a.settings]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) loadLive(); }, [open, loadLive]);
  const frame = (opt) => run(() => api(`/${a.code}/frame`, { token, ...opt }));
  return (
    <details className="group border border-gray-100 rounded-xl" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="px-3 py-2.5 font-bold text-gray-900 cursor-pointer">🎛️ Fonctions et réglages
        <span className="block pl-4 pt-0.5 text-xs font-normal text-gray-500 group-open:hidden">{activeSummary(s).join(" · ")}</span>
      </summary>
      <div className="px-3 pb-3 space-y-3">
        <OptionsPanel settings={s} live={live}
          onSettings={(p) => { setS((x) => ({ ...x, ...p })); run(() => patch({ settings: p })); }}
          onLive={(p) => { setLive((x) => ({ ...x, ...p })); run(() => patch({ live: p })).then((ok) => ok || loadLive()); }}
          frameFile={{
            upload: (file) => { const form = new FormData(); form.append("file", file); frame({ method: "POST", form }); },
            remove: () => confirm("Retirer le cadre perso de cet album ?") && frame({ method: "DELETE" }),
          }} />
        {liveErr && <p className="text-red-600">Écran d'affichage : {liveErr} <button type="button" onClick={loadLive} className="underline">Réessayer</button></p>}
        {note}
      </div>
    </details>
  );
}

/* Valeurs de départ des nouveaux albums (aussi ceux créés depuis un jukebox). */
function Defaults({ token, defaults, reload }) {
  const [v, setV] = useState(defaults);
  const { run, note, idle } = useInstantSave(reload);
  useEffect(() => { if (idle()) setV(defaults); }, [defaults]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = (d) => run(() => api("/super/albums", { method: "PATCH", token, body: { defaults: d } }));
  const change = (p) => { setV((x) => ({ ...x, settings: { ...x.settings, ...p } })); save({ settings: p }); };
  return (
    <div className={`${box} space-y-3`}>
      <h2 className="font-bold text-base text-gray-900">Nouveaux albums</h2>
      <p className="text-xs text-gray-400">Pour tous les albums créés ensuite, ici ou depuis un jukebox (dans ce cas, l'écran démarre en pêle-mêle). Modifiable ensuite dans la fiche de chacun.</p>
      <RetentionSelect value={v.settings.retentionDays} onChange={(retentionDays) => change({ retentionDays })} />
      <OptionsPanel settings={v.settings} live={v.live} onSettings={change}
        onLive={(p) => { setV((x) => ({ ...x, live: { ...x.live, ...p } })); save({ live: p }); }} />
      {note}
    </div>
  );
}

/* Création d'un album déjà configuré. Fermé au départ ; « Fermer » garde la saisie. */
function CreateForm({ token, defaults, onCreated }) {
  const blank = { name: "", eventDate: "", adminEmail: "" };
  const [open, setOpen] = useState(false);
  const [more, setMore] = useState(true); // dépliée : on choisit avant de créer
  const [v, setV] = useState(blank);
  const [changed, setChanged] = useState({}); // réglages modifiés pour cet album
  const [liveChanged, setLiveChanged] = useState({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const s = { ...defaults.settings, ...changed }, live = { ...defaults.live, ...liveChanged };
  const set = (k) => (e) => setV((x) => ({ ...x, [k]: e.target.value }));
  const submit = async (e) => {
    e.preventDefault();
    if (!v.name.trim()) return;
    setErr(""); setBusy(true);
    try {
      await onCreated(await api("/super/albums", { method: "POST", token, body: { ...v, settings: s, live } }));
      setV(blank); setChanged({}); setLiveChanged({}); setOpen(false);
    } catch (e2) { setErr(e2.message); } finally { setBusy(false); }
  };
  if (!open) return <button type="button" onClick={() => setOpen(true)} className="bg-[#ff5a5f] text-white font-bold px-5 py-2.5 rounded-full">+ Nouvel album</button>;
  const label = "block text-xs font-semibold text-gray-500 mb-1";
  const go = <button disabled={busy || !v.name.trim()} className="block ml-auto bg-[#ff5a5f] disabled:opacity-40 text-white font-bold px-5 py-2 rounded-full">{busy ? "Création…" : "+ Créer l'album"}</button>;
  return (
    <form onSubmit={submit} className="bg-white rounded-2xl border border-orange-100 p-4 space-y-3 text-sm">
      <div className="flex items-center justify-between gap-3">
        <p className="font-bold text-base text-gray-900">Nouvel album</p>
        <button type="button" onClick={() => setOpen(false)} className="text-gray-500 hover:text-gray-900">Fermer ✕</button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label><span className={label}>Nom de l'album</span><input autoFocus maxLength={MAX_NAME} value={v.name} onChange={set("name")} className={input} /></label>
        <label><span className={label}>E-mail de l'organisateur <span className="font-normal">(facultatif : accès et alertes)</span></span><input type="email" value={v.adminEmail} onChange={set("adminEmail")} placeholder="adresse@exemple.fr" className={input} /></label>
      </div>
      <div className="flex flex-wrap items-end gap-3">
        <label><span className={label}>Date de l'événement</span><DateInput value={v.eventDate} onChange={set("eventDate")} className="border-2 border-gray-200 rounded-xl px-3 py-1.5" /></label>
        <label><span className={label}>Suppression automatique</span><RetentionSelect value={s.retentionDays} onChange={(retentionDays) => setChanged((x) => ({ ...x, retentionDays }))} /></label>
        <button type="button" onClick={() => setMore((x) => !x)} aria-expanded={more} className="font-bold text-[#ff5a5f] py-2">⚙️ Configuration {more ? "▲" : "▼"}</button>
        {go}
      </div>
      {err && <p className="font-semibold text-red-600">{err}</p>}
      {more && (
        <div className="pt-3 border-t border-gray-100 space-y-3">
          <OptionsPanel settings={s} live={live} onSettings={(p) => setChanged((x) => ({ ...x, ...p }))} onLive={(p) => setLiveChanged((x) => ({ ...x, ...p }))} />
          {go}
        </div>
      )}
    </form>
  );
}

function AlbumRow({ a, token, origin, reload, open, fresh, pin, onPin, onFlip }) {
  const { run, err, note, busy, idle } = useInstantSave(reload);
  const [renaming, setRenaming] = useState(false);
  useEffect(() => { if (!open) setRenaming(false); }, [open]);
  const s = a.settings, soon = isSoon(a), left = daysLeft(a);
  const patch = (body) => api(`/super/albums/${a.id}`, { method: "PATCH", token, body });
  const save = (body) => run(() => patch(body));
  const newCode = () => confirm(`Générer un nouveau code organisateur pour « ${a.name} » ?\n\nL'ancien code et les liens déjà envoyés ne fonctionneront plus ; les appareils de l'organisateur et les bornes seront déconnectés.`)
    && run(async () => { const r = await patch({ regenPin: true }); onPin(r.pin); });
  const remove = () => confirm(`Supprimer définitivement « ${a.name} » et ses ${plural(a.usage.photos, "photo")} ?`)
    && run(() => api(`/super/albums/${a.id}`, { method: "DELETE", token }));

  return (
    <div id={`album-${a.code}`} className={`bg-white rounded-2xl border scroll-mt-4 ${open ? "border-[#ffb3b5] shadow-md" : "border-orange-100"}`}>
      <div className="flex items-center gap-3 px-4 py-3">
        {open && renaming ? (
          <InlineEdit big label="Nom de l'album" value={a.name} maxLength={MAX_NAME} onSave={(name) => save({ name })} onClose={() => setRenaming(false)} />
        ) : (
          <div onClick={onFlip} className="flex-1 min-w-0 flex items-center gap-3 cursor-pointer">
            <div className="min-w-0">
              <p className="font-bold text-gray-900 truncate">
                <span className={`inline-block align-middle mr-1.5 text-[10px] font-bold uppercase tracking-wide px-1.5 py-0.5 rounded ${s.uploadsOpen ? "bg-green-100 text-green-700" : "bg-red-100 text-red-700"}`}>{s.uploadsOpen ? "Ouvert" : "📪 Fermé"}</span>
                {a.name} <span className="font-mono text-[#ff5a5f] text-sm ml-1">{a.code}</span>
              </p>
              <p className="text-xs text-gray-500">
                {a.event_date && `${formatDate(a.event_date)} · `}{a.usage.photos} / {s.maxPhotos} photos · {formatBytes(a.usage.bytes)}
                {a.usage.pending > 0 && <span className="font-semibold text-amber-700"> · {a.usage.pending} à valider</span>}
                {s.jukebox && <span className="font-semibold text-fuchsia-700"> · 🎵 relié au jukebox {s.jukebox.slice(0, 3)} {s.jukebox.slice(3)}</span>}
                {soon && <span className="font-semibold text-red-600"> · ⚠️ supprimé {left ? `dans ${left} j` : "bientôt"}</span>}
              </p>
            </div>
            {open && <button onClick={(e) => { e.stopPropagation(); setRenaming(true); }} title="Changer le nom" aria-label={`Changer le nom de ${a.name}`}
              className="shrink-0 w-9 h-9 rounded-full bg-gray-100 hover:bg-gray-200">✏️</button>}
          </div>
        )}
        {soon && !open && <button onClick={() => save({ extendDays: 30 })} disabled={busy} className={`${small} shrink-0`}>+30 j</button>}
        {!open && <Link href={`/clic-clac/${a.code}/admin`} className="text-xs sm:text-sm font-bold bg-gray-900 text-white px-3 py-1.5 rounded-full shrink-0">Organiser</Link>}
        <button onClick={onFlip} className="text-gray-400 text-sm shrink-0" aria-expanded={open} aria-label={open ? "Replier" : "Déplier"}>{open ? "▲" : "▼"}</button>
      </div>
      {err && <p className="px-4 pb-3 text-sm font-semibold text-red-600">{err}</p>}

      {open && (
        <div className="border-t border-gray-100 px-4 py-4 space-y-4 text-sm">
          <State a={a} save={save} busy={busy} soon={soon} />
          <Access key={pin || "row"} a={a} token={token} origin={origin} pin={pin} fresh={fresh} busy={busy} onNewCode={newCode} save={save} reload={reload} />
          <Functions a={a} token={token} patch={patch} run={run} note={note} idle={idle} />
          <div className="flex flex-wrap items-center gap-2 pt-3 border-t border-gray-100">
            <p className="text-xs text-gray-500 mr-auto">Créé le {formatDate(a.created_at)}</p>
            <button onClick={remove} disabled={busy} className="text-xs font-bold text-red-600 bg-red-50 px-3 py-1.5 rounded-full disabled:opacity-40">Supprimer</button>
          </div>
        </div>
      )}
    </div>
  );
}

/* État de l'album et ses dates, avec tout ce qui les change : envois, événement, suppression. */
function State({ a, save, busy, soon }) {
  const [editing, setEditing] = useState(null); // "date" | "keep"
  const s = a.settings;
  const flip = (k) => setEditing(editing === k ? null : k);
  // la suppression suit la date et la durée : on prévient si elle est avancée (prolongation perdue comprise)
  const reschedule = (body, date, days) => {
    const next = computeExpiry(date || null, days);
    if (a.expires_at && new Date(next) < new Date(a.expires_at) - 864e5) {
      const past = new Date(next) <= new Date();
      if (!confirm(`La suppression de « ${a.name} » sera avancée au ${formatDate(next)} (au lieu du ${formatDate(a.expires_at)}).${past ? `\n\n⚠️ Cette date est déjà passée : l'album et ses ${plural(a.usage.photos, "photo")} seront supprimés dans les prochaines heures.` : ""}\n\nContinuer ?`)) return null;
    }
    return save(body);
  };
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-gray-600"><b className="text-gray-900">{s.uploadsOpen ? "🟢 Envois ouverts" : "📪 Envois fermés"}</b> · {plural(a.usage.photos, "photo")}{a.usage.pending > 0 && <>, {a.usage.pending} à valider</>}</p>
        {s.uploadsOpen
          ? <button disabled={busy} onClick={() => confirm(`Fermer les envois de « ${a.name} » ?\n\nLes invités et la borne ne pourront plus ajouter de photos ; l'album reste consultable. Vous pourrez les rouvrir.`) && save({ settings: { uploadsOpen: false } })}
            className="text-xs font-bold bg-amber-100 text-amber-800 px-3 py-1.5 rounded-full disabled:opacity-40">📪 Fermer les envois</button>
          : <button disabled={busy} onClick={() => save({ settings: { uploadsOpen: true } })} className="text-xs font-bold bg-green-100 text-green-800 px-3 py-1.5 rounded-full disabled:opacity-40">Rouvrir les envois</button>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {editing === "date"
          ? <InlineEdit type="date" optional label="Date de l'événement" value={a.event_date || ""} onSave={(eventDate) => reschedule({ eventDate }, eventDate, s.retentionDays)} onClose={() => setEditing(null)} />
          : <><span className="text-gray-600">📅 {a.event_date ? `Événement le ${formatDate(a.event_date)}` : "Sans date d'événement"}</span>
            <button onClick={() => flip("date")} className={small}>{a.event_date ? "Changer la date" : "Indiquer la date"}</button></>}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <span className={soon ? "text-red-600 font-semibold" : "text-gray-600"}>⏳ Suppression automatique le {formatDate(a.expires_at)}</span>
        <button onClick={() => save({ extendDays: 30 })} disabled={busy} title="Prolonger de 30 jours" className="text-xs font-bold bg-[#fff0f0] text-[#c8373c] px-2.5 py-1.5 rounded-full disabled:opacity-40">+30 j</button>
        <button onClick={() => flip("keep")} aria-expanded={editing === "keep"} className={small}>Changer le délai {editing === "keep" ? "▴" : "▾"}</button>
        {editing === "keep" && <RetentionSelect className="text-xs" value={s.retentionDays} onChange={(retentionDays) => reschedule({ settings: { retentionDays } }, a.event_date, retentionDays)} />}
      </div>
    </section>
  );
}

/* Accès d'un album : une ligne par destinataire, mêmes actions dans le même ordre.
 * Le lien organisateur (connexion directe, 7 jours) est créé à la demande, puis
 * réutilisé ; un nouveau code l'annule (composant remonté : key). */
function Access({ a, token, origin, pin, fresh, busy, onNewCode, save, reload }) {
  const [mailing, setMailing] = useState(false); // e-mail de l'organisateur en cours de modification
  const [panel, setPanel] = useState(pin ? "organizer" : null); // organizer | qr
  const [link, setLink] = useState(null); // { pass, expiresAt }
  const [err, setErr] = useState("");
  const pending = useRef(null);
  const flip = (k) => setPanel(panel === k ? null : k);
  const getLink = useCallback(() => {
    pending.current ??= api(`/${a.code}/auth`, { method: "POST", token, body: { pass: true, long: true } })
      .then((l) => { setLink(l); setErr(""); return l; })
      .catch((e) => { pending.current = null; setErr(e.message); throw e; });
    return pending.current;
  }, [a.code, token]);
  useEffect(() => { if (panel === "organizer") getLink().catch(() => {}); }, [panel, getLink]);

  const rows = [
    { kind: "organizer", icon: "👤", title: "Organisateur", href: `/clic-clac/${a.code}/admin`,
      copy: async () => organizerLink(origin, a.code, (await getLink()).pass),
      hint: <>{pin ? <>Code organisateur <b className="font-mono tracking-wider text-gray-900">{pin}</b> (affiché une seule fois) · </> : "Lien de connexion directe, 7 jours · "}
        <button onClick={onNewCode} disabled={busy} className="underline">nouveau code</button>
        {" · "}{a.admin_email ? <>✉️ {a.admin_email} </> : "sans e-mail d'alerte "}<button onClick={() => { setPanel(null); setMailing(true); }} className="underline">{a.admin_email ? "changer" : "ajouter"}</button></> },
    { kind: "guest", icon: "📱", title: "Invités", href: guestLink("", a.code), copy: async () => guestLink(origin, a.code), qr: true,
      hint: <>Prennent et voient les photos · code <b className="font-mono tracking-wider">{a.code}</b></> },
    { kind: "live", icon: "📺", title: "Écran d'affichage", href: liveLink("", a.code), copy: async () => liveLink(origin, a.code), tab: true,
      hint: <>Diaporama en direct ; sur une télé, ouvrir <b>apps360.fr/tv</b></> },
  ];
  return (
    <section className="space-y-2">
      <h3 className="font-bold text-gray-900">Accès</h3>
      {fresh && <p className="font-semibold text-green-600">✓ Album créé : envoyez son accès à l'organisateur.</p>}
      <div className="divide-y divide-gray-100 border border-gray-100 rounded-xl">
        {rows.map((r) => (
          <div key={r.kind} className="p-3 space-y-3">
            <div className="flex flex-col md:flex-row md:items-center gap-2">
              <div className="flex-1 min-w-0">
                <p className="font-bold text-gray-900">{r.icon} {r.title}</p>
                <p className="text-xs text-gray-500">{r.hint}</p>
              </div>
              {/* colonnes de même largeur d'une ligne à l'autre */}
              <div className="grid grid-cols-[4fr_5fr_4fr] sm:grid-cols-[5.5rem_8.5rem_6.5rem] gap-1.5 text-center">
                {r.tab
                  ? <a href={r.href} target="_blank" rel="noopener" className={cell}>Ouvrir ↗</a>
                  : <Link href={r.href} className={cell}>Ouvrir</Link>}
                <CopyLink get={r.copy} />
                {r.kind === "organizer" && <button onClick={() => flip("organizer")} aria-expanded={panel === "organizer"} className={panel === "organizer" ? cellOn : cell}>Envoyer {panel === "organizer" ? "▴" : "▾"}</button>}
                {r.qr && <button onClick={() => flip("qr")} aria-expanded={panel === "qr"} className={panel === "qr" ? cellOn : cell}>QR {panel === "qr" ? "▴" : "▾"}</button>}
              </div>
            </div>
            {r.kind === "organizer" && mailing && (
              <InlineEdit type="email" optional label="E-mail de l'organisateur" placeholder="adresse@exemple.fr" value={a.admin_email || ""} onSave={(adminEmail) => save({ adminEmail })} onClose={() => setMailing(false)}>
                <p className="w-full text-xs text-gray-400">Reçoit l'alerte 3 jours avant la suppression, et sert d'adresse d'envoi de l'accès.</p>
              </InlineEdit>
            )}
            {r.kind === "organizer" && err && <p className="text-red-600">{err} <button onClick={() => getLink().catch(() => {})} className="underline">Réessayer</button></p>}
            {r.kind === "organizer" && panel === "organizer" && link && <Send a={a} token={token} origin={origin} link={link} pin={pin} busy={busy} onNewCode={onNewCode} reload={reload} />}
            {r.kind === "organizer" && panel === "organizer" && !link && !err && <p className="text-gray-400">Préparation…</p>}
            {r.qr && panel === "qr" && <Qr code={a.code} url={guestLink(origin, a.code)} />}
          </div>
        ))}
      </div>
    </section>
  );
}

/* Copie ; si le navigateur refuse (Safari, après une attente), le lien s'affiche à copier. */
function CopyLink({ get }) {
  const [done, setDone] = useState(false);
  const [shown, setShown] = useState("");
  const copy = async () => {
    let url = "";
    try {
      url = await get();
      await navigator.clipboard.writeText(url);
      setShown(""); setDone(true); setTimeout(() => setDone(false), 2000);
    } catch (e) { if (url) setShown(url); }
  };
  return (
    <>
      <button type="button" onClick={copy} className={cell}>{done ? "✓ Copié" : "Copier le lien"}</button>
      {shown && <input readOnly autoFocus value={shown} onFocus={(e) => e.target.select()} aria-label="Lien à copier" className={`${input} order-last col-span-full font-mono text-xs`} />}
    </>
  );
}

/* QR code des invités, à télécharger. */
function Qr({ code, url }) {
  const qr = useRef(null);
  const save = () => {
    const l = document.createElement("a");
    l.href = qr.current.toDataURL("image/png");
    l.download = `clic-clac-${code}-qr.png`;
    l.click();
  };
  return (
    <div className="flex items-center gap-4">
      <QRCodeCanvas ref={qr} value={url} size={512} marginSize={2} style={{ width: 112, height: 112 }} />
      <button onClick={save} className={small}>⬇ Télécharger (PNG)</button>
    </div>
  );
}

/* Message prêt à envoyer à l'organisateur (QR code invités joint à l'e-mail d'apps360). */
function Send({ a, token, origin, link, pin, busy, onNewCode, reload }) {
  const [to, setTo] = useState(a.admin_email || "");
  const [message, setMessage] = useState("");
  const [sent, setSent] = useState("");
  const [err, setErr] = useState("");
  const [sending, setSending] = useState(false);
  const qrRef = useRef(null);
  const m = organizerMessage(origin, a, link, pin);
  const send = async (e) => {
    e.preventDefault();
    setSending(true); setSent(""); setErr("");
    try {
      const qr = qrRef.current?.querySelector("canvas")?.toDataURL("image/png").split(",")[1];
      const r = await api(`/super/albums/${a.id}/recap`, { method: "POST", token, body: { to, message, qr, ...(pin ? { pin } : {}) } });
      setSent(`✓ Envoyé à ${r.to}`);
      reload();
    } catch (e2) { setErr(e2.message); } finally { setSending(false); }
  };
  return (
    <div className="bg-gray-50 border rounded-xl p-3 space-y-3">
      <div ref={qrRef} className="hidden"><QRCodeCanvas value={guestLink(origin, a.code)} size={512} marginSize={2} /></div>
      <pre className="whitespace-pre-wrap break-words font-sans text-sm">{m.text}</pre>
      {!pin && <p className="text-xs text-amber-700">Message sans code organisateur (il n'est pas relisible). Si l'organisateur ne l'a plus : <button onClick={onNewCode} disabled={busy} className="underline font-semibold">inclure un nouveau code</button> (l'ancien et les liens déjà envoyés ne fonctionneront plus).</p>}
      <ShareActions subject={m.subject} message={m.text} />
      <form onSubmit={send} className="space-y-2">
        <textarea rows={2} value={message} onChange={(e) => setMessage(e.target.value)} aria-label="Message personnel" placeholder="Message personnel (facultatif, e-mail apps360 seulement)" className={`${input} bg-white resize-none`} />
        <div className="flex flex-wrap items-center gap-2">
          <input type="email" required value={to} onChange={(e) => setTo(e.target.value)} aria-label="Adresse e-mail" placeholder="adresse@exemple.fr" className={`${input} bg-white flex-1 min-w-48`} />
          <button disabled={sending || busy} className="bg-[#ff5a5f] disabled:opacity-40 text-white font-bold px-4 py-2 rounded-full text-sm">{sending ? "Envoi…" : "Envoyer depuis apps360"}</button>
        </div>
        <p className="text-xs text-gray-400">L'e-mail d'apps360 contient aussi le QR code des invités en pièce jointe, les quotas et la date de suppression.</p>
      </form>
      {sent && <p className="font-semibold text-green-600">{sent}</p>}
      {err && <p className="text-red-600">{err}</p>}
    </div>
  );
}

/* Copie des fichiers Supabase → R2 (par lots, relancée jusqu'au bout). */
function MigrateR2({ token }) {
  const [state, setState] = useState(null);
  const run = async () => {
    let offset = 0, copied = 0, skipped = 0, missing = [];
    setState({ running: true, offset: 0, total: null, copied, skipped, missing });
    try {
      for (;;) {
        const r = await api("/super/migrate-r2", { method: "POST", token, body: { offset } });
        offset = r.offset; copied += r.copied; skipped += r.skipped; missing = missing.concat(r.missing);
        setState({ running: !r.done, offset, total: r.total, copied, skipped, missing });
        if (r.done) break;
      }
    } catch (e) {
      setState((s) => ({ ...s, running: false, error: e.message }));
    }
  };
  return (
    <details className="mt-3 text-sm">
      <summary className="cursor-pointer text-gray-500">Copie des photos vers Cloudflare R2</summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-gray-400">Copie dans R2 les fichiers stockés chez Supabase (rien n'est supprimé chez Supabase). Les fichiers déjà copiés sont sautés : on peut relancer sans risque.</p>
        <button disabled={state?.running} onClick={run} className="bg-gray-900 text-white font-semibold px-4 py-2 rounded-full disabled:opacity-50">
          {state?.running ? "Copie en cours…" : "Lancer la copie"}
        </button>
        {state && (
          <p className="text-xs">
            {state.total != null && <>{state.offset} / {state.total} fichiers vérifiés · </>}
            {state.copied} copiés · {state.skipped} déjà présents
            {state.missing.length > 0 && <> · <span className="text-red-500">{state.missing.length} introuvables chez Supabase</span></>}
            {!state.running && !state.error && state.total != null && <> · <b className="text-green-600">terminé ✓</b></>}
            {state.error && <> · <span className="text-red-500">{state.error}</span></>}
          </p>
        )}
      </div>
    </details>
  );
}
