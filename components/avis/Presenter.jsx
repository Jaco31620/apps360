"use client";
/*
 * Avis — écran organisateur (à projeter, fond clair). Habillage apps360 par
 * défaut, ou la marque réglée par le super-admin (logo en tête).
 * En direct : nombre de réponses, satisfaction moyenne /5 (avec la répartition),
 * recommandation moyenne /10, résultats des questions ajoutées (notes, choix,
 * oui/non). Relecture toutes les 3 s (15 s réponses fermées), rien si l'onglet
 * est caché ; veille après 2 h sans nouvelle réponse ni action (15 s), arrêt
 * après 24 h de veille (un clic relance). ?veille=test : 30 s / 1 min.
 * Organisateur (jeton de l'appareil, obtenu par le code : #p=… ou « 🔑 Organisateur ») :
 * commentaires (jamais affichés par défaut), export CSV, bilan imprimable,
 * questionnaire, ouvrir/fermer, réglages. ?affichage : écran sans réglage ni
 * commentaire. ?super : jeton du super-admin (habillage réglable).
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { getAdminToken, setAdminToken, rememberSession, forgetSession } from "./storage";
import FormEditor, { PhonePreview } from "./FormEditor";
import { Distribution, CustomResults, Comments, Tile } from "./Results";
import {
  MAX_TITLE_LEN, BRANDS, brandOf, normalizeForm, labelOf, faceOf, fmtNum, formatCode, fmtPresenterCode,
  guestLink, viewLink, presenterLink, bilanLink, toCsv, downloadCsv,
} from "@/lib/avis";
import { appToken } from "@/components/admin/session";
import { backdropClose } from "@/lib/backdrop";
import { useWakeLock } from "@/components/jukebox/useWakeLock";

const NAVY = "#14306B";

export default function Presenter({ code }) {
  const router = useRouter();
  const [data, setData] = useState(null);
  const [missing, setMissing] = useState(false);
  const [down, setDown] = useState(false); // service indisponible
  const [origin, setOrigin] = useState("");
  const [viewOnly, setViewOnly] = useState(false);
  const [superMode, setSuperMode] = useState(false);
  const [bigQr, setBigQr] = useState(false);
  // QR agrandi = une étape de l'historique : « Précédent » le ferme (comme un clic)
  // au lieu de quitter la page. L'état de Next est gardé (…history.state).
  const openQr = () => { history.pushState({ ...history.state, avisQr: 1 }, ""); setBigQr(true); };
  const closeQr = () => { if (history.state?.avisQr) history.back(); else setBigQr(false); };
  useEffect(() => {
    // page rechargée pendant le QR agrandi : on retire la marque (sinon « Précédent » le rouvrirait)
    if (history.state?.avisQr) { const { avisQr, ...rest } = history.state; history.replaceState(rest, ""); }
    const onPop = () => setBigQr(!!history.state?.avisQr);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const [settings, setSettings] = useState(false);
  const [editing, setEditing] = useState(false); // false | "edit" | "prepare"
  const [peek, setPeek] = useState(false); // aperçu du formulaire
  const prepShown = useRef(false); // étape de préparation ouverte d'office une seule fois
  const [comments, setComments] = useState(false);
  const [askCode, setAskCode] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const copyLink = async () => {
    try { await navigator.clipboard.writeText(guestLink(window.location.origin, code)); setLinkCopied(true); setTimeout(() => setLinkCopied(false), 2000); }
    catch (e) { prompt("Lien pour répondre :", guestLink(window.location.origin, code)); }
  };
  const [joinErr, setJoinErr] = useState("");
  const token = useRef(null);
  const commentsRef = useRef(false);
  commentsRef.current = comments;
  const superRef = useRef(false);
  const countRef = useRef(null);

  const refresh = useCallback(async () => {
    const tok = token.current;
    try {
      const q = new URLSearchParams();
      if (tok) q.set("adm", "1"); // jamais servi par le cache partagé
      if (tok && commentsRef.current) q.set("full", "1");
      const qs = q.toString();
      const res = await fetch(`/api/avis/${code}${qs ? `?${qs}` : ""}`, { cache: "no-store", headers: tok ? { "x-avis-admin": tok } : {} });
      if (res.status === 404) { setMissing(true); return false; }
      if (!res.ok) { setDown(true); return false; }
      const d = await res.json();
      if (tok !== token.current) return false; // accès changé entre-temps
      setDown(false);
      if (d.token) { token.current = d.token; setAdminToken(code, d.token); }
      const changed = countRef.current != null && countRef.current !== d.stats?.count; // nouvelle réponse
      countRef.current = d.stats?.count ?? null;
      d.session.form = normalizeForm(d.session.form);
      setData(d);
      if (d.admin && !superRef.current) rememberSession(code, d.session.title, d.series);
      // session en préparation : l'organisateur arrive sur la préparation du questionnaire
      if (d.admin && d.session.status === "draft" && !prepShown.current && !new URLSearchParams(window.location.search).has("affichage")) { prepShown.current = true; setEditing("prepare"); }
      return changed;
    } catch (e) { setDown(true); return false; }
  }, [code]);

  const join = useCallback(async (pin) => {
    try {
      const res = await fetch(`/api/avis/${code}/join`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pin }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) return d.error || "Connexion impossible.";
      token.current = d.token;
      setAdminToken(code, d.token);
      kick.current();
      return null;
    } catch (e) { return "Connexion impossible, réessayez."; }
  }, [code]);

  useEffect(() => {
    const sp = new URLSearchParams(window.location.search);
    setOrigin(window.location.origin);
    if (sp.has("affichage")) { setViewOnly(true); return; }
    const superTok = sp.has("super") && appToken("avis");
    if (superTok) { token.current = superTok; superRef.current = true; setSuperMode(true); return; }
    const m = window.location.hash.match(/^#p=([\w-]+)/);
    token.current = getAdminToken(code);
    if (m) {
      history.replaceState(null, "", window.location.pathname + window.location.search);
      join(m[1]).then((e) => { if (e) { setJoinErr(e); setAskCode(true); } });
    }
  }, [code, join]);

  // Boucle de relecture + veille
  const [mode, setMode] = useState("on"); // on | sleep | stopped
  const modeRef = useRef("on");
  useWakeLock(mode === "on");
  const lastAct = useRef(Date.now());
  const kick = useRef(() => {});
  const statusRef = useRef("open");
  statusRef.current = data?.session?.status || "open";
  const activity = useCallback(() => {
    lastAct.current = Date.now();
    if (modeRef.current !== "on") { modeRef.current = "on"; setMode("on"); kick.current(); }
  }, []);

  useEffect(() => {
    let timer = null, alive = true;
    const loop = async () => {
      clearTimeout(timer);
      if (!alive || modeRef.current === "stopped") return;
      if (!document.hidden && await refresh()) activity();
      if (!alive || modeRef.current === "stopped") return;
      const delay = modeRef.current === "sleep" ? 15000 : statusRef.current === "open" ? 3000 : 15000;
      clearTimeout(timer);
      timer = setTimeout(loop, delay);
    };
    kick.current = loop;
    loop();
    const test = new URLSearchParams(window.location.search).get("veille") === "test";
    const sleepAfter = test ? 30000 : 2 * 3600 * 1000, stopAfter = test ? 60000 : 24 * 3600 * 1000;
    let sleptAt = 0;
    const watch = setInterval(() => {
      const now = Date.now();
      if (modeRef.current === "on" && now - lastAct.current > sleepAfter) { sleptAt = now; modeRef.current = "sleep"; setMode("sleep"); }
      else if (modeRef.current === "sleep" && now - sleptAt > stopAfter) { modeRef.current = "stopped"; setMode("stopped"); }
    }, test ? 5000 : 30000);
    const onInput = () => activity();
    const onVisible = () => { if (!document.hidden) { const asleep = modeRef.current !== "on"; activity(); if (!asleep) loop(); } };
    window.addEventListener("pointerdown", onInput);
    window.addEventListener("keydown", onInput);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      alive = false; clearTimeout(timer); clearInterval(watch);
      window.removeEventListener("pointerdown", onInput);
      window.removeEventListener("keydown", onInput);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh, activity]);

  // commentaires affichés : relecture complète tout de suite
  useEffect(() => { if (comments) kick.current(); }, [comments]);

  /* Action organisateur ; renvoie la réponse, ou false (erreur : message
   * affiché, ou renvoyé si quiet). */
  const act = async (action, extra = {}, quiet = false) => {
    try {
      const res = await fetch(`/api/avis/${code}/admin`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-avis-admin": token.current || "" },
        body: JSON.stringify({ action, ...extra }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { if (quiet) return { error: d.error || "Action impossible." }; alert(d.error || "Action impossible."); return false; }
      if (d.token && action !== "duplicate") { token.current = d.token; setAdminToken(code, d.token); }
      activity();
      if (action !== "delete" && action !== "duplicate") await refresh();
      return d;
    } catch (e) { if (quiet) return { error: "Connexion impossible, réessayez." }; alert("Connexion impossible, réessayez."); return false; }
  };

  const duplicate = async () => {
    if (!confirm("Créer une nouvelle session avec le même questionnaire (sans les réponses) ?")) return;
    const d = await act("duplicate");
    if (!d) return;
    if (superMode) { window.location.href = `/avis/${d.code}/presenter?super`; return; }
    setAdminToken(d.code, d.token);
    rememberSession(d.code, data.session.title, data.series);
    window.location.href = `/avis/${d.code}/presenter`; // page neuve (état remis à zéro)
  };

  const exportCsv = async () => {
    try {
      const res = await fetch(`/api/avis/${code}?adm=1&full=1`, { cache: "no-store", headers: { "x-avis-admin": token.current || "" } });
      const d = await res.json();
      if (!res.ok || !d.responses) throw new Error();
      const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
      downloadCsv(`avis-${code}-${day}.csv`, toCsv([{ session: d.session, form: normalizeForm(d.session.form), responses: d.responses }]));
    } catch (e) { alert("Export impossible, réessayez."); }
  };

  const toggleFullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen?.();
    else document.documentElement.requestFullscreen?.();
  };

  if (missing) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center gap-4 bg-[#E8EEF8] text-[#14306B] p-6 text-center">
        <p className="text-xl font-semibold">Cette session n'existe pas (ou a été supprimée).</p>
        <Link href="/avis" className="bg-[#14306B] text-white font-bold px-6 py-3 rounded-full">Retour</Link>
      </div>
    );
  }

  const s = data?.session;
  const f = s?.form;
  const st = data?.stats;
  const brand = brandOf(s?.brand);
  const isAdmin = !!data?.admin && !viewOnly;
  const open = s?.status === "open";
  const draft = s?.status === "draft";
  const joinUrl = guestLink(origin, code);
  const host = origin.replace(/^https?:\/\//, "");
  const btn = "px-3.5 py-2 rounded-full text-sm font-semibold bg-white border border-[#8FAADC] text-[#14306B] hover:bg-[#E8EEF8] transition-colors";
  const tiles = f ? 1 + (f.sat.on ? 1 : 0) + (f.rec.on ? 1 : 0) : 3;
  const grid = { 1: "", 2: "lg:grid-cols-[1fr_1.6fr]", 3: "lg:grid-cols-[1fr_1.6fr_1fr]" }[tiles];

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F4F7FC] text-[#14306B]" style={brand.vars}>
      {/* En-tête : logo (si marque) + titre, comment répondre */}
      <header className="flex flex-wrap items-start gap-6 px-6 sm:px-10 pt-6">
        <div className="min-w-0 flex-1">
          {brand.logo && <img src={brand.logo} alt={brand.label} className="h-10 sm:h-12 w-auto mb-3" />}
          <h1 className="text-3xl sm:text-5xl font-extrabold leading-tight">{s?.title || "…"}</h1>
          {s && !open && <p className="mt-2 text-base font-semibold text-[#4C6CAE]">{draft ? "📝 En préparation : les réponses ne sont pas encore ouvertes" : "🔒 Réponses fermées"}</p>}
        </div>
        {open && (
          <button onClick={openQr} className="hidden sm:flex items-center gap-4 rounded-3xl p-4 shrink-0 text-left bg-white shadow-md border border-[#8FAADC]/50">
            <div className="leading-snug">
              <div className="font-extrabold text-lg">Scannez pour donner votre avis</div>
              <div className="text-[#4C6CAE]">ou rendez-vous sur</div>
              <div className="font-bold">{host}/avis</div>
              <div className="mt-1 text-[#4C6CAE]">avec le code</div>
              <div className="text-3xl font-black tracking-wider">{formatCode(code)}</div>
            </div>
            {origin && <div className="bg-white p-1"><QRCodeSVG value={joinUrl} size={132} fgColor={NAVY} /></div>}
          </button>
        )}
      </header>

      {/* Résultats */}
      <main className="flex-1 px-6 sm:px-10 py-6">
        {down && !data && <p className="text-center text-xl pt-20 text-[#4C6CAE]">Service momentanément indisponible… nouvel essai automatique.</p>}
        {!down && !data && <p className="text-center text-xl pt-20 text-[#4C6CAE]">Chargement…</p>}
        {st && (
          <div className={`grid gap-5 ${grid}`}>
            <Tile label="Réponses">
              <p className="text-7xl sm:text-8xl font-black tabular-nums">{st.count}</p>
              {st.count === 0 && <p className="text-[#4C6CAE] mt-2">{open ? "En attente des premières réponses…" : draft ? "Pas encore ouvert" : "Aucune réponse"}</p>}
            </Tile>
            {f.sat.on && (
              <Tile label="Satisfaction" title={labelOf(f, "sat")}>
                <div className="flex items-center justify-center gap-4">
                  {st.satN > 0 && <span className="text-6xl sm:text-7xl">{faceOf(st.satisfaction).emoji}</span>}
                  <p className="text-7xl sm:text-8xl font-black tabular-nums">{fmtNum(st.satisfaction)}<span className="text-3xl sm:text-4xl font-bold text-[#4C6CAE]"> /5</span></p>
                </div>
                {st.satN > 0 && <Distribution dist={st.dist} count={st.satN} />}
              </Tile>
            )}
            {f.rec.on && (
              <Tile label="Recommandation" title={labelOf(f, "rec")}>
                <p className="text-7xl sm:text-8xl font-black tabular-nums">{fmtNum(st.recommend)}<span className="text-3xl sm:text-4xl font-bold text-[#4C6CAE]"> /10</span></p>
                {isAdmin && st.nps != null && <p className="mt-3 text-sm text-[#4C6CAE]" title="NPS : % de 9-10 moins % de 0-6">NPS {st.nps > 0 ? "+" : ""}{st.nps}</p>}
              </Tile>
            )}
          </div>
        )}
        {st && <CustomResults form={f} stats={st} />}
        {isAdmin && comments && <Comments form={f} responses={data.responses} />}
        {brand.footLogo && <img src={brand.footLogo} alt="apps360" className="h-6 w-auto mt-8 opacity-60" />}
      </main>

      {/* Barre du bas */}
      <footer className="flex flex-wrap items-center gap-2 px-6 sm:px-10 pb-5 text-sm">
        {mode === "sleep" && <span className="text-[#4C6CAE]" title="Aucune nouvelle réponse depuis longtemps : relecture moins fréquente. Un clic relance.">⏸ en veille</span>}
        <div className="flex-1" />
        {superMode && data && !data.admin && <Link href="/avis/super" className={btn}>🛡️ Session expirée</Link>}
        {data && !data.admin && !viewOnly && !superMode && <button onClick={() => setAskCode(true)} className={btn}>🔑 Organisateur</button>}
        {isAdmin && draft && <button onClick={() => setEditing("prepare")} className={`${btn} !bg-[var(--av-accent)] !text-[var(--av-accent-ink)] !border-transparent`}>📝 Préparer le questionnaire</button>}
        {isAdmin && s && <button onClick={() => act(open ? "close" : "open")} className={btn}>{open ? "⏸ Fermer les réponses" : "▶ Ouvrir les réponses"}</button>}
        {isAdmin && f && <button onClick={() => setPeek(true)} className={btn} title="Voir le formulaire comme un participant">👁 Aperçu</button>}
        {isAdmin && <button onClick={() => setComments((v) => !v)} className={btn}>{comments ? "🙈 Masquer les commentaires" : "💬 Afficher les commentaires"}</button>}
        {isAdmin && <button onClick={copyLink} className={btn} title="Lien à coller dans un e-mail, un message, un chat…">{linkCopied ? "✓ Lien copié" : "🔗 Copier le lien pour répondre"}</button>}
        {isAdmin && st?.count > 0 && <button onClick={exportCsv} className={btn} title="Fichier CSV pour Excel">⬇ CSV</button>}
        {isAdmin && st?.count > 0 && <a href={bilanLink("", [code], superMode)} target="_blank" rel="noopener" className={btn} title="Synthèse d'une page, à imprimer ou enregistrer en PDF">📄 Bilan</a>}
        {!viewOnly && open && <button onClick={openQr} className={btn}>QR code</button>}
        <button onClick={toggleFullscreen} className={`${btn} ${viewOnly ? "opacity-40 hover:opacity-100" : ""}`} title="Plein écran">⛶</button>
        {isAdmin && <button onClick={() => setSettings(true)} className={btn} aria-label="Réglages">⚙️</button>}
      </footer>

      {mode === "stopped" && (
        <div onClick={activity} className="fixed inset-0 z-30 flex items-center justify-center bg-[#14306B]/60 text-white cursor-pointer p-6 text-center">
          <div className="bg-[#14306B] rounded-3xl px-10 py-8 shadow-2xl">
            <p className="text-3xl sm:text-4xl font-black">⏸ Affichage en pause</p>
            <p className="text-lg sm:text-2xl text-white/75 mt-3">Cliquez pour relancer les résultats en direct</p>
          </div>
        </div>
      )}

      {bigQr && (
        <div onClick={closeQr} className="fixed inset-0 z-40 flex flex-col items-center justify-center gap-6 bg-[#14306B] text-white cursor-pointer p-6 text-center">
          <p className="text-3xl sm:text-5xl font-extrabold">Scannez pour donner votre avis</p>
          <div className="bg-white p-5 rounded-3xl"><QRCodeSVG value={joinUrl} size={340} fgColor={NAVY} /></div>
          <p className="text-2xl text-white/80">ou rendez-vous sur <b className="text-white">{host}/avis</b> avec le code</p>
          <p className="text-6xl font-black tracking-widest text-[var(--av-accent)]">{formatCode(code)}</p>
          {st && (
            <p className="mt-2 text-3xl sm:text-4xl font-extrabold bg-white/10 rounded-full px-8 py-3">
              <span className="tabular-nums text-[var(--av-accent)]">{st.count}</span> réponse{st.count > 1 ? "s" : ""}
            </p>
          )}
        </div>
      )}

      {askCode && !data?.admin && (
        <CodeDialog error={joinErr} onClose={() => { setAskCode(false); setJoinErr(""); }}
          onSubmit={async (pin) => { const e = await join(pin); setJoinErr(e || ""); if (!e) setAskCode(false); }} />
      )}

      {editing && isAdmin && f && (
        <FormEditor session={s} form={f} series={data.series || ""} answered={st?.count || 0} prepare={editing === "prepare"}
          onClose={() => setEditing(false)}
          onSave={async ({ form, title, series }) => {
            if (title && title !== s.title) { const r = await act("title", { title }, true); if (r?.error) return r.error; }
            if (editing === "prepare" && series !== (data.series || "")) { const r = await act("series", { series }, true); if (r?.error) return r.error; }
            const r = await act("form", { form }, true);
            return r?.error || null;
          }}
          onLaunch={async () => { const r = await act("open"); if (r) openQr(); }} />
      )}

      {peek && f && (
        <div className="fixed inset-0 z-50 bg-black/60 flex flex-col items-center p-4 gap-3" {...backdropClose(() => setPeek(false))}>
          <div className="w-full max-w-[400px] flex items-center justify-between text-white" onClick={(e) => e.stopPropagation()}>
            <span className="font-semibold">👁 Aperçu : rien n'est envoyé</span>
            <button onClick={() => setPeek(false)} className="text-2xl" aria-label="Fermer">✕</button>
          </div>
          <div className="flex-1 min-h-0 w-full max-w-[400px] flex flex-col" onClick={(e) => e.stopPropagation()}><PhonePreview session={s} /></div>
        </div>
      )}

      {settings && isAdmin && s && (
        <Settings session={s} series={data.series || ""} code={code} origin={origin} presenterCode={data.presenterCode} superMode={superMode} act={act}
          onClose={() => setSettings(false)} onEditForm={() => { setSettings(false); setEditing(true); }} onDuplicate={duplicate}
          onLeave={() => { forgetSession(code); token.current = null; router.push("/avis"); }}
          onDeleted={() => { forgetSession(code); router.push(superMode ? "/avis/super" : "/avis"); }} />
      )}
    </div>
  );
}

/* Saisie du code organisateur (masquée : l'écran est souvent projeté). */
function CodeDialog({ error, onClose, onSubmit }) {
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const submit = async (e) => { e.preventDefault(); setBusy(true); await onSubmit(pin); setBusy(false); };
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" {...backdropClose(onClose)}>
      <form onSubmit={submit} onClick={(e) => e.stopPropagation()} className="w-full max-w-sm bg-white text-gray-900 rounded-3xl p-6 space-y-4 shadow-2xl">
        <h2 className="text-xl font-bold text-[#14306B]">Code organisateur</h2>
        <input autoFocus type="password" autoComplete="off" value={pin} onChange={(e) => setPin(e.target.value.toUpperCase().slice(0, 12))} aria-label="Code organisateur"
          className="w-full text-center text-2xl font-bold tracking-widest border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-[#4C6CAE] outline-none" />
        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={onClose} className="flex-1 border-2 border-gray-200 rounded-full py-2 font-semibold">Annuler</button>
          <button disabled={busy || pin.replace(/[^A-Z0-9]/g, "").length !== 8} className="flex-1 bg-[#14306B] disabled:opacity-40 text-white font-bold rounded-full py-2">Valider</button>
        </div>
      </form>
    </div>
  );
}

function Settings({ session, series, code, origin, presenterCode, superMode, act, onClose, onEditForm, onDuplicate, onLeave, onDeleted }) {
  const [title, setTitle] = useState(session.title);
  const [prog, setProg] = useState(series);
  const [copied, setCopied] = useState("");
  const [show, setShow] = useState(false);
  const copy = async (text, which) => {
    try { await navigator.clipboard.writeText(text); setCopied(which); setTimeout(() => setCopied(""), 2000); } catch (e) { /* refusé */ }
  };
  const line = "w-full border-2 border-gray-200 rounded-full py-2 text-sm font-semibold hover:bg-gray-50";
  const h3 = "text-sm font-semibold text-gray-600";
  const field = "w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-[#4C6CAE] outline-none";
  const save = "bg-[#14306B] disabled:opacity-40 text-white text-sm font-bold px-4 py-2 rounded-full";
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex justify-end" {...backdropClose(onClose)}>
      <div className="w-full max-w-sm h-full bg-white text-gray-900 overflow-y-auto p-6 space-y-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-[#14306B]">Réglages</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl" aria-label="Fermer">✕</button>
        </div>

        <section className="space-y-2">
          <label className={h3} htmlFor="avis-title">Titre</label>
          <textarea id="avis-title" rows={2} maxLength={MAX_TITLE_LEN} value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} resize-none`} />
          <button disabled={!title.trim() || title === session.title} onClick={() => act("title", { title })} className={save}>Enregistrer</button>
        </section>

        <section className="space-y-2">
          <h3 className={h3}>📝 Questionnaire</h3>
          <button onClick={onEditForm} className="w-full bg-[#14306B] text-white rounded-full py-2 text-sm font-bold">Modifier les questions</button>
          <p className="text-xs text-gray-400">Type de session, questions, ajout de questions, message de remerciement.</p>
        </section>

        <section className="space-y-2">
          <label className={h3} htmlFor="avis-series">Programme <span className="font-normal text-gray-400">(facultatif)</span></label>
          <input id="avis-series" maxLength={80} value={prog} onChange={(e) => setProg(e.target.value)} placeholder="Ex. : Client X — cycle 2027" className={field} />
          <button disabled={prog.trim() === series} onClick={() => act("series", { series: prog })} className={save}>Enregistrer</button>
          <p className="text-xs text-gray-400">Les sessions d'un même programme ont un bilan commun (page d'accueil Avis, « Mes sessions »).</p>
        </section>

        {superMode && (
          <section className="space-y-2">
            <h3 className={h3}>🛡️ Habillage (administrateur)</h3>
            <select value={session.brand || ""} onChange={(e) => act("brand", { brand: e.target.value })} className={field}>
              {Object.entries(BRANDS).map(([k, b]) => <option key={k} value={k === "apps360" ? "" : k}>{b.label}</option>)}
            </select>
          </section>
        )}

        <section className="space-y-2">
          <h3 className={h3}>📱 Participants</h3>
          <button onClick={() => copy(guestLink(origin, code), "guest")} className={line}>{copied === "guest" ? "✓ Lien copié" : "Copier le lien participants"}</button>
        </section>

        <section className="space-y-2">
          <h3 className={h3}>📺 Écran d'affichage</h3>
          <button onClick={() => copy(viewLink(origin, code), "view")} className={line}>{copied === "view" ? "✓ Lien copié" : "Copier le lien d'affichage"}</button>
          <p className="text-xs text-gray-400">Résultats en direct et QR code, sans réglages ni commentaires : pour une télé ou un 2e écran. Peut être partagé sans risque.</p>
        </section>

        <section className="space-y-2">
          <h3 className={h3}>🔑 Accès organisateur</h3>
          <div className="flex items-center justify-between bg-gray-50 rounded-xl px-3 py-2">
            <span className="font-mono font-bold tracking-widest">{show ? fmtPresenterCode(presenterCode) : "•••• ••••"}</span>
            <button onClick={() => setShow(!show)} className="text-xs underline text-gray-500">{show ? "Masquer" : "Afficher le code"}</button>
          </div>
          <button onClick={() => copy(presenterLink(origin, { code, presenterCode }), "admin")} className={line}>{copied === "admin" ? "✓ Lien copié" : "Copier le lien organisateur"}</button>
          <p className="text-xs text-gray-400">Le code et le lien donnent accès aux réponses : ne les partagez pas avec les participants.</p>
          <button onClick={() => confirm("Créer un nouveau code organisateur ?\nL'ancien code, l'ancien lien et les autres appareils organisateurs n'auront plus accès.") && act("newcode")} className={line}>Nouveau code organisateur</button>
          {!superMode && <button onClick={() => confirm("Quitter le mode organisateur sur cet appareil ?\nIl faudra le code organisateur pour y revenir.") && onLeave()} className={line}>Quitter sur cet appareil</button>}
          <Link href="/avis/confidentialite" target="_blank" className="block text-xs text-gray-400 underline">Vos données</Link>
        </section>

        <section className="space-y-2 pt-4 border-t border-gray-100">
          <button onClick={onDuplicate} className={line}>Dupliquer (même questionnaire, sans les réponses)</button>
          <button onClick={() => confirm("Effacer toutes les réponses ?\nLes participants pourront répondre à nouveau seulement depuis un autre appareil.") && act("reset")}
            className="w-full border-2 border-orange-200 text-orange-600 rounded-full py-2 text-sm font-semibold hover:bg-orange-50">Réinitialiser les réponses</button>
          <button onClick={async () => confirm("Supprimer définitivement cette session et ses réponses ?") && (await act("delete")) && onDeleted()}
            className="w-full border-2 border-red-200 text-red-600 rounded-full py-2 text-sm font-semibold hover:bg-red-50">Supprimer la session</button>
        </section>
      </div>
    </div>
  );
}
