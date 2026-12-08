"use client";
/*
 * Avis — écran organisateur (à projeter, fond clair, charte Perf360).
 * En direct : nombre de réponses, satisfaction moyenne /5 (avec la répartition),
 * recommandation moyenne /10. Relecture toutes les 3 s (15 s envois fermés),
 * rien si l'onglet est caché ; veille après 2 h sans nouvelle réponse ni action
 * (15 s), arrêt après 24 h de veille (un clic relance). ?veille=test : 30 s / 1 min.
 * Organisateur (jeton de l'appareil, obtenu par le code : #p=… ou « 🔑 Organisateur ») :
 * commentaires (jamais affichés par défaut), export CSV, ouvrir/fermer, réglages.
 * ?affichage : écran sans aucun réglage ni commentaire. ?super : jeton du super-admin.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { QRCodeSVG } from "qrcode.react";
import { getAdminToken, setAdminToken, rememberSession, forgetSession } from "./storage";
import { FACES, MAX_TITLE_LEN, faceOf, fmtNum, formatCode, fmtPresenterCode, guestLink, viewLink, presenterLink, toCsv } from "@/lib/avis";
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
      setData(d);
      if (d.admin && !superRef.current) rememberSession(code, d.session.title);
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

  const act = async (action, extra = {}) => {
    try {
      const res = await fetch(`/api/avis/${code}/admin`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "x-avis-admin": token.current || "" },
        body: JSON.stringify({ action, ...extra }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) { alert(d.error || "Action impossible."); return false; }
      if (d.token) { token.current = d.token; setAdminToken(code, d.token); }
      activity();
      if (action !== "delete") await refresh();
      return d;
    } catch (e) { alert("Connexion impossible, réessayez."); return false; }
  };

  const exportCsv = async () => {
    try {
      const res = await fetch(`/api/avis/${code}?adm=1&full=1`, { cache: "no-store", headers: { "x-avis-admin": token.current || "" } });
      const d = await res.json();
      if (!res.ok || !d.responses) throw new Error();
      const blob = new Blob([toCsv(d.session, d.responses)], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      const day = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Paris" });
      a.download = `avis-${code}-${day}.csv`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 2000);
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
  const st = data?.stats;
  const isAdmin = !!data?.admin && !viewOnly;
  const open = s?.status === "open";
  const joinUrl = guestLink(origin, code);
  const host = origin.replace(/^https?:\/\//, "");
  const btn = "px-3.5 py-2 rounded-full text-sm font-semibold bg-white border border-[#8FAADC] text-[#14306B] hover:bg-[#E8EEF8] transition-colors";

  return (
    <div className="min-h-[100dvh] flex flex-col bg-[#F4F7FC] text-[#14306B]">
      {/* En-tête : logo + titre, comment répondre */}
      <header className="flex flex-wrap items-start gap-6 px-6 sm:px-10 pt-6">
        <div className="min-w-0 flex-1">
          <img src="/brand/perf360/perf360-logo.png" alt="Perf360" className="h-10 sm:h-12 w-auto mb-3" />
          <h1 className="text-3xl sm:text-5xl font-extrabold leading-tight">{s?.title || "…"}</h1>
          {s && !open && <p className="mt-2 text-base font-semibold text-[#4C6CAE]">🔒 Réponses fermées</p>}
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
          <div className="grid gap-5 lg:grid-cols-[1fr_1.6fr_1fr]">
            <Tile label="Réponses">
              <p className="text-7xl sm:text-8xl font-black tabular-nums">{st.count}</p>
              {st.count === 0 && <p className="text-[#4C6CAE] mt-2">{open ? "En attente des premières réponses…" : "Aucune réponse"}</p>}
            </Tile>
            <Tile label="Satisfaction">
              <div className="flex items-center justify-center gap-4">
                {st.count > 0 && <span className="text-6xl sm:text-7xl">{faceOf(st.satisfaction).emoji}</span>}
                <p className="text-7xl sm:text-8xl font-black tabular-nums">{fmtNum(st.satisfaction)}<span className="text-3xl sm:text-4xl font-bold text-[#4C6CAE]"> /5</span></p>
              </div>
              {st.count > 0 && <Distribution dist={st.dist} count={st.count} />}
            </Tile>
            <Tile label="Recommandation">
              <p className="text-7xl sm:text-8xl font-black tabular-nums">{fmtNum(st.recommend)}<span className="text-3xl sm:text-4xl font-bold text-[#4C6CAE]"> /10</span></p>
              {isAdmin && st.nps != null && (
                <p className="mt-3 text-sm text-[#4C6CAE]" title="NPS : % de 9-10 moins % de 0-6">NPS {st.nps > 0 ? "+" : ""}{st.nps}</p>
              )}
            </Tile>
          </div>
        )}
        {isAdmin && comments && <Comments responses={data.responses} />}
      </main>

      {/* Barre du bas */}
      <footer className="flex flex-wrap items-center gap-2 px-6 sm:px-10 pb-5 text-sm">
        {mode === "sleep" && <span className="text-[#4C6CAE]" title="Aucune nouvelle réponse depuis longtemps : relecture moins fréquente. Un clic relance.">⏸ en veille</span>}
        <div className="flex-1" />
        {superMode && data && !data.admin && <Link href="/avis/super" className={btn}>🛡️ Session expirée</Link>}
        {data && !data.admin && !viewOnly && !superMode && <button onClick={() => setAskCode(true)} className={btn}>🔑 Organisateur</button>}
        {isAdmin && s && (
          <button onClick={() => act(open ? "close" : "open")} className={btn}>{open ? "⏸ Fermer les réponses" : "▶ Ouvrir les réponses"}</button>
        )}
        {isAdmin && <button onClick={() => setComments((v) => !v)} className={btn}>{comments ? "🙈 Masquer les commentaires" : "💬 Afficher les commentaires"}</button>}
        {isAdmin && st?.count > 0 && <button onClick={exportCsv} className={btn} title="Fichier CSV pour Excel">⬇ Export CSV</button>}
        {isAdmin && <button onClick={copyLink} className={btn} title="Lien à coller dans un e-mail, un message, un chat…">{linkCopied ? "✓ Lien copié" : "🔗 Copier le lien pour répondre"}</button>}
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
          <p className="text-6xl font-black tracking-widest text-[#5CB531]">{formatCode(code)}</p>
          {st && (
            <p className="mt-2 text-3xl sm:text-4xl font-extrabold bg-white/10 rounded-full px-8 py-3">
              <span className="tabular-nums text-[#5CB531]">{st.count}</span> réponse{st.count > 1 ? "s" : ""}
            </p>
          )}
        </div>
      )}

      {askCode && !data?.admin && (
        <CodeDialog error={joinErr} onClose={() => { setAskCode(false); setJoinErr(""); }}
          onSubmit={async (pin) => { const e = await join(pin); setJoinErr(e || ""); if (!e) setAskCode(false); }} />
      )}

      {settings && isAdmin && s && (
        <Settings session={s} code={code} origin={origin} presenterCode={data.presenterCode} superMode={superMode} act={act}
          onClose={() => setSettings(false)}
          onLeave={() => { forgetSession(code); token.current = null; router.push("/avis"); }}
          onDeleted={() => { forgetSession(code); router.push(superMode ? "/avis/super" : "/avis"); }} />
      )}
    </div>
  );
}

function Tile({ label, children }) {
  return (
    <section className="bg-white rounded-3xl shadow-md border border-[#8FAADC]/40 p-6 text-center flex flex-col justify-center">
      <h2 className="text-lg sm:text-xl font-bold uppercase tracking-wider text-[#2E8534] mb-2">{label}</h2>
      {children}
    </section>
  );
}

/* Répartition des notes 1 → 5 (barres horizontales). */
function Distribution({ dist, count }) {
  const max = Math.max(...dist, 1);
  return (
    <div className="mt-5 space-y-1.5 max-w-md mx-auto w-full">
      {[...FACES].reverse().map((f) => {
        const n = dist[f.v - 1];
        return (
          <div key={f.v} className="flex items-center gap-3" title={`${f.label} : ${n}`}>
            <span className="text-2xl w-8">{f.emoji}</span>
            <div className="flex-1 h-5 bg-[#E8EEF8] rounded-full overflow-hidden">
              <div className="h-full rounded-full bg-[#5CB531] transition-all duration-500" style={{ width: `${(n / max) * 100}%` }} />
            </div>
            <span className="w-16 text-right font-bold tabular-nums">{n} <span className="text-xs font-normal text-[#4C6CAE]">({Math.round((n / count) * 100)} %)</span></span>
          </div>
        );
      })}
    </div>
  );
}

/* Commentaires (organisateur seulement) : deux colonnes. */
function Comments({ responses }) {
  if (!responses) return <p className="text-center text-[#4C6CAE] mt-8">Chargement des commentaires…</p>;
  const cols = [
    { key: "liked", title: "👍 Ce que vous avez préféré / allez refaire" },
    { key: "improve", title: "💡 Ce qui pourrait être amélioré" },
  ];
  return (
    <div className="grid gap-5 md:grid-cols-2 mt-6">
      {cols.map((c) => {
        const list = responses.filter((r) => r[c.key]).slice().reverse();
        return (
          <section key={c.key} className="bg-white rounded-3xl shadow-md border border-[#8FAADC]/40 p-5">
            <h2 className="font-extrabold text-lg mb-3">{c.title} <span className="text-sm font-semibold text-[#4C6CAE]">({list.length})</span></h2>
            {list.length === 0 && <p className="text-[#4C6CAE]">Aucun commentaire.</p>}
            <ul className="space-y-2.5">
              {list.map((r, i) => (
                <li key={i} className="bg-[#F4F7FC] rounded-2xl px-4 py-3">
                  <p className="whitespace-pre-line break-words text-gray-800">{r[c.key]}</p>
                  <p className="text-xs mt-1.5 text-[#4C6CAE]">
                    {FACES[r.satisfaction - 1].emoji} {r.satisfaction}/5 · {r.recommend}/10
                    {r.quoteOk && <span className="ml-2 inline-block bg-[#2E8534] text-white font-semibold rounded-full px-2 py-0.5">citation acceptée</span>}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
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

function Settings({ session, code, origin, presenterCode, superMode, act, onClose, onLeave, onDeleted }) {
  const [title, setTitle] = useState(session.title);
  const [copied, setCopied] = useState("");
  const [show, setShow] = useState(false);
  const copy = async (text, which) => {
    try { await navigator.clipboard.writeText(text); setCopied(which); setTimeout(() => setCopied(""), 2000); } catch (e) { /* refusé */ }
  };
  const line = "w-full border-2 border-gray-200 rounded-full py-2 text-sm font-semibold hover:bg-gray-50";
  const h3 = "text-sm font-semibold text-gray-600";
  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex justify-end" {...backdropClose(onClose)}>
      <div className="w-full max-w-sm h-full bg-white text-gray-900 overflow-y-auto p-6 space-y-6" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <h2 className="text-xl font-bold text-[#14306B]">Réglages</h2>
          <button onClick={onClose} className="text-gray-400 hover:text-gray-700 text-xl" aria-label="Fermer">✕</button>
        </div>

        <section className="space-y-2">
          <label className={h3} htmlFor="avis-title">Titre de l'atelier</label>
          <textarea id="avis-title" rows={2} maxLength={MAX_TITLE_LEN} value={title} onChange={(e) => setTitle(e.target.value)}
            className="w-full border-2 border-gray-200 rounded-xl px-3 py-2 focus:border-[#4C6CAE] outline-none resize-none" />
          <button disabled={!title.trim() || title === session.title} onClick={() => act("title", { title })}
            className="bg-[#14306B] disabled:opacity-40 text-white text-sm font-bold px-4 py-2 rounded-full">Enregistrer</button>
        </section>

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
          <button onClick={() => confirm("Effacer toutes les réponses ?\nLes participants pourront répondre à nouveau seulement depuis un autre appareil.") && act("reset")}
            className="w-full border-2 border-orange-200 text-orange-600 rounded-full py-2 text-sm font-semibold hover:bg-orange-50">Réinitialiser les réponses</button>
          <button onClick={async () => confirm("Supprimer définitivement cette session et ses réponses ?") && (await act("delete")) && onDeleted()}
            className="w-full border-2 border-red-200 text-red-600 rounded-full py-2 text-sm font-semibold hover:bg-red-50">Supprimer la session</button>
        </section>
      </div>
    </div>
  );
}
