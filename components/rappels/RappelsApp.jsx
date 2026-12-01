"use client";
/*
 * Rappels (/rappels) : réglage d'un traitement, aperçu du planning, activation des
 * notifications (envoyées par le serveur, même app fermée), suivi des prises et
 * export agenda (.ics). Un traitement par appareil, gardé dans le navigateur
 * (localStorage) avec son identifiant et sa clé serveur. Le lien privé
 * (/rappels#t=<id>.<clé>, partie après # jamais envoyée au serveur) ouvre le même
 * traitement sur un autre appareil : modification depuis un PC, notifications sur
 * plusieurs téléphones.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, ArrowDown, Trash2, Plus, Bell, BellOff, Download, Check, Pencil, Copy, Save } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { Moon, X, ChevronDown, List, Share2, Mail, Settings } from "lucide-react";
import Chevet, { unlockAudio } from "./Chevet";
import AppIcon from "@/components/AppIcon";
import DateInput from "@/components/DateInput";
import ContactLink from "@/components/ContactLink";
import {
  buildSchedule, defaultPlan, examplePlan, newItem, duplicateItem, addDuration, nextHalfHour, DURATIONS, normalizePlan, spreadTimes, toICS, momentText, momentSilent, withHistory, phasesOf, phaseBounds, MAX_PHASES, DOSE_QTYS, DOSE_UNITS, formatDose, qtyValue, SPACING, spacingOf, setSpacing,
  EVERY, NIGHT_EVERY, SPACES, minSpace, RELANCES, MAX_ITEMS, MAX_TIMES, fmtEvery, fmtTime, dayKey, parseLocal, toLocalInput, MIN,
} from "@/lib/rappels";

const KEY = "rappels_v1";
const DRAFT = "rappels_brouillon"; // réglage en cours, gardé à chaque changement { plan, editing }
const readDraft = () => { try { return JSON.parse(localStorage.getItem(DRAFT)); } catch (e) { return null; } };
const writeDraft = (v) => { try { if (v) localStorage.setItem(DRAFT, JSON.stringify(v)); else localStorage.removeItem(DRAFT); } catch (e) { /* stockage refusé */ } };
/*
 * Plusieurs traitements par appareil : { plans: [traitement…], current: id | null, blank: traitement pas encore enregistré }.
 * Un traitement = { plan, id, key, active, done, here, devices, list, updated }.
 * Ancienne forme (un seul traitement, clé rappels_v1) reprise au premier chargement.
 */
const KEY_ALL = "rappels_v2";
function readAll() {
  try {
    const a = JSON.parse(localStorage.getItem(KEY_ALL));
    if (a && Array.isArray(a.plans)) return a;
  } catch (e) { /* illisible */ }
  let old = null;
  try { old = JSON.parse(localStorage.getItem(KEY)); } catch (e) { /* illisible */ }
  if (old?.active && old.id) return { plans: [old], current: old.id, blank: null };
  return { plans: [], current: null, blank: old?.plan ? old : null };
}
const writeAll = (a) => {
  try { localStorage.setItem(KEY_ALL, JSON.stringify(a)); localStorage.removeItem(KEY); } catch (e) { /* stockage refusé */ } // ancienne forme reprise : plus utile
};
const VAPID = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || "";
const C = "#0E7490";

const card = "bg-white rounded-3xl shadow-sm border border-gray-100 p-4 sm:p-5";
const box = "rounded-xl border border-gray-300 px-3 py-2 bg-white text-base";
const input = `${box} w-full`;
const btn = "inline-flex items-center justify-center gap-2 rounded-full font-bold px-5 py-3 disabled:opacity-50";
const MAIN = `${btn} bg-[#0E7490] hover:bg-[#155E75] text-white`;
const LIGHT = `${btn} bg-white border border-gray-300 text-gray-800`;

const fmtDay = (t) => new Date(t).toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" });
const fmtShort = (t) => `${new Date(t).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" })} ${fmtTime(t)}`;
const fmtWhen = (t) => `${fmtDay(t)} à ${fmtTime(t)}`;
const randomKey = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), (b) => b.toString(16).padStart(2, "0")).join("");
const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4); const r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, (c) => c.charCodeAt(0)); };

async function api(body) {
  const r = await fetch("/api/rappels", { method: "POST", cache: "no-store", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Le serveur ne répond pas, réessayez.");
  return j;
}

const isIOS = () => typeof navigator !== "undefined" && /iphone|ipad|ipod/i.test(navigator.userAgent);
const standalone = () => typeof window !== "undefined" && (window.matchMedia?.("(display-mode: standalone)").matches || navigator.standalone);

/* Adresse de notification de cet appareil, s'il en a une (sans rien demander). */
async function currentEndpoint() {
  try {
    const reg = await navigator.serviceWorker?.getRegistration("/rappels");
    return (await reg?.pushManager.getSubscription())?.endpoint || null;
  } catch (e) { return null; }
}

/* Nom lisible de cet appareil, montré dans la liste des appareils prévenus. */
function deviceLabel() {
  const ua = navigator.userAgent || "";
  const os = /Android/.test(ua) ? "Android" : /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1) ? "iPad"
    : /Windows/.test(ua) ? "Windows" : /Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "Appareil";
  const br = /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Edg\//.test(ua) ? "Edge" : /Firefox|FxiOS/.test(ua) ? "Firefox"
    : /OPR\//.test(ua) ? "Opera" : /Chrome|CriOS/.test(ua) ? "Chrome" : /Safari/.test(ua) ? "Safari" : "";
  return [os, br, standalone() ? "app installée" : ""].filter(Boolean).join(" · ");
}

/* Abonnement aux notifications de cet appareil. */
async function subscribe() {
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
    throw new Error(isIOS() && !standalone()
      ? "Sur iPhone, ajoutez d'abord l'app à l'écran d'accueil (bouton Partager → « Sur l'écran d'accueil »), puis ouvrez-la depuis son icône."
      : "Ce navigateur ne gère pas les notifications. Essayez avec Chrome.");
  }
  if (!VAPID) throw new Error("Les notifications ne sont pas encore configurées sur le serveur.");
  const reg = await navigator.serviceWorker.register("/rappels-sw.js", { scope: "/rappels" });
  await navigator.serviceWorker.ready;
  const perm = await Notification.requestPermission();
  if (perm !== "granted") throw new Error("Notifications refusées. Autorisez-les pour apps360.fr dans les réglages du navigateur (cadenas à côté de l'adresse), puis réessayez.");
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(VAPID) });
  return sub.toJSON();
}


function Field({ label, children, hint }) {
  return (
    <label className="block">
      <span className="block text-sm font-bold text-gray-600 mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-gray-500 mt-1">{hint}</span>}
    </label>
  );
}


function Choice({ value, options, onChange }) {
  return (
    <div className="flex flex-wrap gap-2">
      {options.map(([v, label]) => (
        <button key={String(v)} type="button" onClick={() => onChange(v)}
          className={`px-4 py-2 rounded-full border text-sm font-bold ${value === v ? "bg-[#0E7490] border-[#0E7490] text-white" : "bg-white border-gray-300 text-gray-700"}`}>{label}</button>
      ))}
    </div>
  );
}

/*
 * Produits avec qui un écart a un sens : ceux dont la période croise celle-ci,
 * hors produits terminés (sauf si celui-ci l'est aussi).
 */
function spacingPeers(plan, item, now = Date.now()) {
  const a = parseLocal(item.start), b = parseLocal(item.end);
  const ended = b < now;
  return plan.items.filter((o) => {
    if (o.id === item.id) return false;
    const c = parseLocal(o.start), d = parseLocal(o.end);
    return c < b && a < d && (ended || d >= now);
  });
}

/* « écart 15 min avec Tobrex, Quinofree » (regroupé par durée). */
function spacingText(plan, item) {
  const by = new Map();
  for (const o of spacingPeers(plan, item)) {
    const m = spacingOf(plan, item.id, o.id);
    if (m) by.set(m, [...(by.get(m) || []), o.name]);
  }
  return [...by].sort((a, b) => a[0] - b[0]).map(([m, names]) => `écart ${fmtEvery(m)} avec ${names.join(", ")}`).join(" ; ");
}

/* Écarts minimums avec les autres produits : la contrainte vaut dans les deux sens. */
function SpacingEditor({ item, plan, onSpacing }) {
  const others = spacingPeers(plan, item);
  const [bulk, setBulk] = useState(15);
  const sameForm = item.doseUnit ? others.filter((o) => o.doseUnit === item.doseUnit) : [];
  const formWord = DOSE_UNITS.find(([one]) => one === item.doseUnit)?.[1] || item.doseUnit;
  return (
    <div className="space-y-2">
      {others.map((o) => {
        const m = spacingOf(plan, item.id, o.id);
        return (
          <div key={o.id} className="flex items-center gap-2">
            <label className="flex-1 min-w-0 flex items-center gap-2 font-bold cursor-pointer">
              <input type="checkbox" className="w-5 h-5 accent-[#0E7490]" checked={m > 0} onChange={(e) => onSpacing(setSpacing(plan.spacing, item.id, o.id, e.target.checked ? 15 : 0))} />
              <span className="w-3 h-3 rounded-full shrink-0" style={{ background: o.color }} />
              <span className="truncate">{o.name}</span>
            </label>
            {m > 0 && (
              <select className={`${box} shrink-0`} value={m} aria-label={`Écart avec ${o.name}`} onChange={(e) => onSpacing(setSpacing(plan.spacing, item.id, o.id, +e.target.value))}>
                {SPACING.map((x) => <option key={x} value={x}>{fmtEvery(x)}</option>)}
              </select>
            )}
          </div>
        );
      })}
      {sameForm.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button type="button" className="rounded-full border border-gray-300 bg-white px-3 py-1.5 font-bold text-[#0E7490]"
            onClick={() => onSpacing(sameForm.reduce((sp, o) => setSpacing(sp, item.id, o.id, bulk), plan.spacing))}>
            Appliquer avec tous les produits en {formWord}
          </button>
          <select className="rounded-xl border border-gray-300 bg-white px-2 py-1.5 text-sm" value={bulk} aria-label="Écart à appliquer" onChange={(e) => setBulk(+e.target.value)}>
            {SPACING.map((x) => <option key={x} value={x}>{fmtEvery(x)}</option>)}
          </select>
        </div>
      )}
      {!others.length && <p className="text-sm text-gray-500">Aucun autre produit pris en même temps.</p>}
      <p className="text-xs text-gray-500">Seuls les produits pris pendant la même période sont proposés. L'écart vaut dans les deux sens ; si deux prises sont trop proches, celle du produit placé plus bas dans la liste est décalée.</p>
    </div>
  );
}

/* Posologie en clair, pour la carte repliée (étapes : « 6×/j pendant 3 j → 2×/j jusqu'à la fin »). */
const fmtDur = (h) => (h % 168 === 0 ? `${h / 168} sem.` : h % 24 === 0 ? `${h / 24} j` : `${h} h`);
function posology(item) {
  const ph = phasesOf(item);
  if (ph.length > 1) {
    return ph.map((x, k) => `${x.kind === "times" ? `${x.times.length}×/j` : `toutes les ${fmtEvery(x.day)}`} ${x.dur ? `pendant ${fmtDur(x.dur)}` : k === ph.length - 1 ? "jusqu'à la fin" : ""}`.trim()).join(" → ");
  }
  item = ph[0];
  if (item.kind === "times") {
    const n = item.times.length;
    return n ? `${n} fois par jour : ${item.times.join(", ")}` : "aucune heure fixe";
  }
  return `toutes les ${fmtEvery(item.day)}${item.night ? `, la nuit toutes les ${fmtEvery(item.night)}` : ", pas la nuit"}`;
}

/* Carte résumée d'un produit, en lecture (écran du traitement) : toucher = le modifier. */
function ItemCard({ item, plan, period, now, moments, done, onEdit }) {
  const sp = spacingText(plan, item);
  const steps = period ? phaseBounds(item) : [];
  const step = steps.length > 1 ? steps.find((b) => now >= b.start && now < b.end) : null;
  const ended = period && period.end < now;
  const mine = moments.filter((m) => m.items.some((x) => x.id === item.id));
  const today = dayKey(now);
  const todays = mine.filter((m) => dayKey(m.at) === today);
  const doneToday = todays.filter((m) => done?.[m.at]).length;
  const next = mine.find((m) => m.at > now);
  return (
    <button type="button" onClick={onEdit} className={`w-full text-left rounded-2xl border p-3 flex items-start gap-2 ${ended ? "bg-gray-100 border-gray-200 opacity-75" : "border-gray-200 bg-white"}`} style={{ borderLeft: `6px solid ${item.color}` }}>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="font-extrabold text-lg">{item.name}{item.dose ? <span className="font-bold text-gray-500"> – {item.dose}</span> : null}</span>
          {ended && <span className="text-xs font-bold rounded-full bg-gray-300 text-gray-700 px-2 py-0.5">Terminé</span>}
          {period && !ended && period.start > now && <span className="text-xs font-bold rounded-full bg-sky-100 text-sky-800 px-2 py-0.5">À venir</span>}
        </span>
        <span className="block text-sm text-gray-600 mt-0.5">
          {posology(item)}
          {period && <><br />du {fmtShort(period.start)} au {fmtShort(period.end)} · {period.count} prise{period.count > 1 ? "s" : ""}</>}
          {sp && <><br />{sp}</>}
        </span>
        {step && !ended && <span className="block text-sm font-bold text-[#164E63] mt-1">Étape {step.index + 1}/{steps.length} : {step.phase.kind === "times" ? `${step.phase.times.length} fois par jour` : `toutes les ${fmtEvery(step.phase.day)}`} jusqu'au {fmtShort(step.end)}</span>}
        {!ended && (todays.length > 0 || next) && (
          <span className="block text-sm font-bold text-[#164E63] mt-1">
            {todays.length > 0 && `Aujourd'hui : ${doneToday} / ${todays.length} faite${doneToday > 1 ? "s" : ""}`}
            {todays.length > 0 && next && " · "}
            {next && `prochaine : ${dayKey(next.at) === today ? "" : `${new Date(next.at).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })} `}${fmtTime(next.at)}`}
          </span>
        )}
      </span>
      <Pencil size={18} className="shrink-0 mt-1 text-gray-400" />
    </button>
  );
}

/* Heure au format français 24 h (deux listes), quel que soit le réglage du navigateur. */
function TimeSelect({ value, onChange, className = "" }) {
  const [h, m] = String(value || "08:00").split(":").map(Number);
  const mins = [...new Set([...Array.from({ length: 12 }, (_, i) => i * 5), m])].sort((a, b) => a - b);
  const sel = "rounded-xl border border-gray-300 bg-white px-2 py-2 text-base font-bold tabular-nums";
  return (
    <span className={`inline-flex items-center gap-1 ${className}`}>
      <select className={sel} value={h} aria-label="Heure" onChange={(e) => onChange(`${pad2(+e.target.value)}:${pad2(m)}`)}>
        {Array.from({ length: 24 }, (_, i) => <option key={i} value={i}>{pad2(i)} h</option>)}
      </select>
      <select className={sel} value={m} aria-label="Minutes" onChange={(e) => onChange(`${pad2(h)}:${pad2(+e.target.value)}`)}>
        {mins.map((x) => <option key={x} value={x}>{pad2(x)}</option>)}
      </select>
    </span>
  );
}
const pad2 = (n) => String(n).padStart(2, "0");

/* Date (calendrier natif) + heure française ; la date choisie est rappelée en clair. */
function DateTime({ value, onChange }) {
  const [d, t] = String(value || "").split("T");
  return (
    <div className="flex flex-wrap items-center gap-2">
      <DateInput className={`${box} flex-1 min-w-[9rem]`} value={d || ""} onChange={(e) => e.target.value && onChange(`${e.target.value}T${t || "08:00"}`)} />
      <TimeSelect value={t || "08:00"} onChange={(x) => onChange(`${d}T${x}`)} />
    </div>
  );
}

/* Dose : quantité (fractions comprises) + forme, chacune avec « autre… » en saisie libre. */
function DoseInput({ qty, unit, onChange }) {
  const knownQty = qty === "" || DOSE_QTYS.includes(qty);
  const knownUnit = unit === "" || DOSE_UNITS.some(([one]) => one === unit);
  const [freeQty, setFreeQty] = useState(!knownQty);
  const [freeUnit, setFreeUnit] = useState(!knownUnit);
  const set = (q, u) => onChange({ doseQty: q, doseUnit: u, dose: formatDose(q, u).slice(0, 40) });
  const plural = qtyValue(qty) >= 2;
  return (
    <div className="flex gap-2">
      {freeQty
        ? <input className={`${box} w-24 shrink-0`} value={qty} maxLength={10} inputMode="decimal" aria-label="Quantité" autoFocus
            onChange={(e) => set(e.target.value, unit)} onBlur={() => { if (qty === "" || DOSE_QTYS.includes(qty)) setFreeQty(false); }} />
        : <select className={`${box} w-24 shrink-0 font-bold`} value={qty} aria-label="Quantité"
            onChange={(e) => (e.target.value === "*" ? (setFreeQty(true), set("", unit)) : set(e.target.value, unit))}>
            <option value="">—</option>
            {DOSE_QTYS.map((q) => <option key={q} value={q}>{q}</option>)}
            <option value="*">autre…</option>
          </select>}
      {freeUnit
        ? <input className={`${box} flex-1 min-w-0`} value={unit} maxLength={30} placeholder="ex. bouffée, noisette de crème" aria-label="Forme" autoFocus
            onChange={(e) => set(qty, e.target.value)} onBlur={() => { if (unit === "" || DOSE_UNITS.some(([one]) => one === unit)) setFreeUnit(false); }} />
        : <select className={`${box} flex-1 min-w-0 font-bold`} value={unit} aria-label="Forme"
            onChange={(e) => (e.target.value === "*" ? (setFreeUnit(true), set(qty, "")) : set(qty, e.target.value))}>
            <option value="">—</option>
            {DOSE_UNITS.map(([one, many]) => <option key={one} value={one}>{plural ? many : one}</option>)}
            <option value="*">autre…</option>
          </select>}
    </div>
  );
}

/* Heures fixes : compteur « N fois par jour » (répartition automatique) + pastilles modifiables. */
function TimesEditor({ times, plan, onChange }) {
  const [editing, setEditing] = useState(null);
  const spread = (n) => onChange(spreadTimes(n, addMin(plan.dayFrom, 60), addMin(plan.dayTo, -120)));
  const n = times.length;
  const stepBtn = "w-10 h-10 rounded-full border border-gray-300 bg-white text-xl font-extrabold disabled:opacity-30";
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-3">
        <button type="button" className={stepBtn} disabled={n <= 1} aria-label="Une prise de moins" onClick={() => spread(n - 1)}>−</button>
        <span className="text-2xl font-extrabold tabular-nums w-8 text-center">{n}</span>
        <button type="button" className={stepBtn} disabled={n >= MAX_TIMES} aria-label="Une prise de plus" onClick={() => spread(n + 1)}>+</button>
        <span className="font-bold text-gray-700">fois par jour</span>
      </div>
      <div className="flex flex-wrap gap-2 items-center">
        {times.map((t, i) => (editing === i ? (
          <span key={i} className="inline-flex items-center gap-1 rounded-2xl bg-sky-50 p-1">
            <TimeSelect value={t} onChange={(x) => { const ts = [...times]; ts[i] = x; onChange(ts); }} />
            <button type="button" className="px-2 py-1 font-bold text-[#0E7490]" onClick={() => setEditing(null)}>OK</button>
            {n > 1 && <button type="button" aria-label="Retirer cette heure" className="px-2 py-1 text-gray-500" onClick={() => { setEditing(null); onChange(times.filter((_, j) => j !== i)); }}><Trash2 size={16} /></button>}
          </span>
        ) : (
          <button key={i} type="button" className="rounded-full border border-gray-300 bg-white px-3 py-1.5 font-bold tabular-nums" onClick={() => setEditing(i)} title="Changer cette heure">{t}</button>
        )))}
        {n < MAX_TIMES && <button type="button" className="rounded-full border border-dashed border-gray-400 px-3 py-1.5 text-sm font-bold text-[#0E7490]"
          onClick={() => { const last = times[times.length - 1]; onChange([...times, last ? addMin(last, 60) : "12:00"]); setEditing(times.length); }}>+ heure</button>}
      </div>
      <p className="text-xs text-gray-500">Le compteur répartit les prises sur la journée ; touchez une heure pour la changer.</p>
    </div>
  );
}

/* « 15:30 », « demain 08:00 », « mer. 08:00 » */
const relTime = (t, now) => {
  const k = dayKey(t), today = dayKey(now), tomorrow = dayKey(new Date(now).setDate(new Date(now).getDate() + 1));
  if (k === today) return fmtTime(t);
  if (k === tomorrow) return `demain ${fmtTime(t)}`;
  return `${new Date(t).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric" })} ${fmtTime(t)}`;
};

/* Durée : raccourcis ou « autre » (nombre + unité) ; la fin est calculée. */
function DurationPicker({ start, end, onEnd }) {
  const active = DURATIONS.find(([d]) => addDuration(start, d) === end)?.[0];
  const [other, setOther] = useState(false);
  const [n, setN] = useState("");
  const [u, setU] = useState("d");
  const apply = (num, unit) => {
    const v = Math.round(Number(num));
    if (!(v >= 1 && v <= 400)) return;
    onEnd(addDuration(start, unit === "m" ? `${v}m` : unit === "w" ? v * 168 : unit === "h" ? v : v * 24));
  };
  const chip = (on) => `px-3 py-1.5 rounded-full border text-sm font-bold ${on ? "bg-[#0E7490] border-[#0E7490] text-white" : "bg-white border-gray-300 text-gray-700"}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        {DURATIONS.map(([d, l]) => <button key={d} type="button" className={chip(active === d && !other)} onClick={() => { setOther(false); onEnd(addDuration(start, d)); }}>{l}</button>)}
        <button type="button" className={chip(other || !active)} onClick={() => setOther(true)}>autre…</button>
      </div>
      {other && (
        <div className="flex items-center gap-2">
          <input className={`${box} w-20`} inputMode="numeric" value={n} aria-label="Durée"
            onChange={(e) => { setN(e.target.value); apply(e.target.value, u); }} />
          <select className={box} value={u} aria-label="Unité" onChange={(e) => { setU(e.target.value); apply(n, e.target.value); }}>
            <option value="h">heures</option><option value="d">jours</option><option value="w">semaines</option><option value="m">mois</option>
          </select>
        </div>
      )}
    </div>
  );
}

/* Durée d'une étape (heures) : nombre + unité ; la dernière peut aller « jusqu'à la fin ». */
const UNIT_H = { h: 1, d: 24, w: 168 };
function PhaseDuration({ dur, last, onChange }) {
  const unit = dur == null ? "end" : dur % 168 === 0 ? "w" : dur % 24 === 0 ? "d" : "h";
  const [n, setN] = useState(dur == null ? "" : String(dur / UNIT_H[unit]));
  useEffect(() => { if (dur != null) setN(String(dur / UNIT_H[unit])); }, [dur, unit]);
  const apply = (num, u) => {
    if (u === "end") return onChange(null);
    const v = Math.round(Number(num));
    if (v >= 1 && v * UNIT_H[u] <= 400 * 24) onChange(v * UNIT_H[u]);
  };
  return (
    <div className="flex items-center gap-2 text-sm">
      <span className="font-bold text-gray-600">pendant</span>
      {unit !== "end" && (
        <input className="w-16 rounded-xl border border-gray-300 bg-white px-2 py-1.5 text-center font-bold" inputMode="numeric" value={n} aria-label="Durée de l'étape"
          onChange={(e) => { setN(e.target.value); apply(e.target.value, unit); }} />
      )}
      <select className="rounded-xl border border-gray-300 bg-white px-2 py-1.5 font-bold" value={unit} aria-label="Unité"
        onChange={(e) => apply(e.target.value === "end" ? "" : n || (e.target.value === "h" ? 24 : e.target.value === "w" ? 1 : 3), e.target.value)}>
        <option value="h">heures</option><option value="d">jours</option><option value="w">semaines</option>
        {last && <option value="end">jusqu'à la fin</option>}
      </select>
    </div>
  );
}

/* Une étape du rythme : « N fois par jour » ou « toutes les… », et sa durée. */
function PhaseEditor({ ph, k, count, plan, bound, start, onChange, onRemove }) {
  const set = (patch) => onChange({ ...ph, ...patch });
  const multi = count > 1;
  // heures fixes sautées le premier jour car trop proches de la première prise
  const space = ph.kind === "times" ? minSpace(ph) : 0;
  const skipped = k === 0 && ph.kind === "times" && Number.isFinite(start)
    ? ph.times.filter((t) => { const [h, m] = t.split(":").map(Number); const x = new Date(start); x.setHours(h, m, 0, 0); return x.getTime() > start && x.getTime() < start + space * MIN; })
    : [];
  return (
    <div className={multi ? "rounded-xl border border-gray-200 bg-white p-3 space-y-2" : "space-y-2"}>
      {multi && (
        <div className="flex items-center gap-2">
          <span className="w-7 h-7 rounded-full bg-[#164E63] text-white text-sm font-extrabold flex items-center justify-center shrink-0">{k + 1}</span>
          <span className="flex-1 text-xs text-gray-500">{bound ? `du ${fmtShort(bound.start)} au ${fmtShort(bound.end)}` : "après la fin du produit"}</span>
          <button type="button" className="p-1 text-gray-400" aria-label={`Retirer l'étape ${k + 1}`} onClick={onRemove}><X size={18} /></button>
        </div>
      )}
      <Choice value={ph.kind} onChange={(kind) => set({ kind })} options={[["times", "N fois par jour"], ["every", "Toutes les…"]]} />
      {ph.kind === "times" ? (
        <TimesEditor times={ph.times} plan={plan} onChange={(times) => set({ times })} />
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Field label="Le jour, toutes les">
            <select className={input} value={ph.day} onChange={(e) => set({ day: +e.target.value })}>
              {EVERY.map((m) => <option key={m} value={m}>{fmtEvery(m)}</option>)}
            </select>
          </Field>
          <Field label={`La nuit (${plan.dayTo}–${plan.dayFrom})`}>
            <select className={input} value={ph.night} onChange={(e) => set({ night: +e.target.value })}>
              {NIGHT_EVERY.map((m) => <option key={m} value={m}>{m ? `toutes les ${fmtEvery(m)}` : "pas la nuit"}</option>)}
            </select>
          </Field>
        </div>
      )}
      {ph.kind === "times" && !ph.times.length && <p className="text-sm text-red-600 font-bold">Ajoutez au moins une heure.</p>}
      {multi && <PhaseDuration dur={ph.dur} last={k === count - 1} onChange={(dur) => set({ dur })} />}
      {k === 0 && ph.kind === "times" && (
        <details className="text-sm">
          <summary className="font-bold text-gray-600 cursor-pointer">Options avancées</summary>
          <div className="mt-2 space-y-2">
            <Field label="Après la première prise, heure fixe suivante au moins">
              <select className={input} value={ph.space} onChange={(e) => set({ space: +e.target.value })}>
                {SPACES.map((m) => <option key={m} value={m}>{m ? `${fmtEvery(m)} après` : `automatique (${fmtEvery(minSpace({ ...ph, space: 0 }))} après)`}</option>)}
              </select>
            </Field>
            <p className="text-xs text-gray-500">
              Évite deux prises trop rapprochées le premier jour.
              {skipped.length > 0 && ` Ici, première prise à ${fmtTime(start)} : ${skipped.join(", ")} ${skipped.length > 1 ? "sont sautées" : "est sautée"}.`}
            </p>
          </div>
        </details>
      )}
    </div>
  );
}

/* Étape suivante, préremplie en dégressif : une prise de moins par jour, ou un intervalle plus long. */
function nextPhase(ph, plan) {
  if (ph.kind === "times") {
    const n = Math.max(1, ph.times.length - 1);
    return { ...ph, times: n === ph.times.length ? ph.times : spreadTimes(n, addMin(plan.dayFrom, 60), addMin(plan.dayTo, -120)) };
  }
  return { ...ph, day: EVERY.find((m) => m > ph.day) || ph.day };
}

function ItemEditor({ item, index, count, plan, period, open, onToggle, now, shift, preview, onChange, onSpacing, onMove, onRemove }) {
  const set = (patch) => onChange({ ...item, ...patch });
  const ended = period && period.end < now;
  const [editStart, setEditStart] = useState(false);
  const [editEnd, setEditEnd] = useState(false);
  const head = (
    <button type="button" className="w-full text-left flex items-start gap-2" onClick={onToggle} aria-expanded={open}>
      <span className="flex-1 min-w-0">
        <span className="flex items-center gap-2 flex-wrap">
          <span className="font-extrabold text-lg">{item.name}{item.dose ? <span className="font-bold text-gray-500"> – {item.dose}</span> : null}</span>
          {ended && <span className="text-xs font-bold rounded-full bg-gray-300 text-gray-700 px-2 py-0.5">Terminé</span>}
          {period && !ended && period.start > now && <span className="text-xs font-bold rounded-full bg-sky-100 text-sky-800 px-2 py-0.5">À venir</span>}
        </span>
        {!open && (
          <span className="block text-sm text-gray-600 mt-0.5">
            {posology(item)}
            <br />{period ? `du ${fmtShort(period.start)} au ${fmtShort(period.end)} · ${period.count} prise${period.count > 1 ? "s" : ""}` : <span className="text-red-600 font-bold">dates à corriger : la fin doit être après le début</span>}
            {spacingText(plan, item) && <><br />{spacingText(plan, item)}</>}
            {shift >= 15 && <><br /><span className="text-orange-600 font-bold">décalé jusqu'à {fmtEvery(shift)} pour respecter l'écart</span></>}
          </span>
        )}
      </span>
      <ChevronDown size={22} className={`shrink-0 mt-1 text-gray-400 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
  if (!open) {
    return (
      <div id={`produit-${item.id}`} className={`rounded-2xl border p-3 scroll-mt-4 ${ended ? "bg-gray-100 border-gray-200 opacity-75" : "border-gray-200"}`} style={{ borderLeft: `6px solid ${item.color}` }}>{head}</div>
    );
  }
  // changer le début garde la durée
  const setStart = (start) => {
    const d = parseLocal(item.end) - parseLocal(item.start);
    set({ start, end: d > 0 ? toLocalInput(new Date(parseLocal(start) + d)) : addDuration(start, 48) });
  };
  const start = parseLocal(item.start), end = parseLocal(item.end);
  const badDates = !(end > start);
  const phases = phasesOf(item);
  const computed = phases[phases.length - 1].dur != null; // toutes les étapes ont une durée : fin calculée
  const bounds = Number.isFinite(start) && end > start ? phaseBounds(item) : [];
  // étapes modifiées : la 1re est recopiée au niveau du produit, et la fin suit si elle est calculée
  const setPhases = (list) => {
    const p0 = list[0];
    const total = list.every((x) => x.dur) ? list.reduce((a, x) => a + x.dur, 0) : 0;
    set({ phases: list, kind: p0.kind, day: p0.day, night: p0.night, space: p0.space, times: p0.times,
      ...(total && Number.isFinite(start) ? { end: toLocalInput(new Date(start + total * 60 * MIN)) } : {}) });
  };
  const label = "block text-xs font-extrabold uppercase tracking-wide text-gray-500 mb-1";
  return (
    <div id={`produit-${item.id}`} className={`rounded-2xl border p-3 space-y-4 scroll-mt-4 ${ended ? "bg-gray-100 border-gray-200" : "border-[#0E7490]/40 shadow-sm"}`} style={{ borderLeft: `6px solid ${item.color}` }}>
      {head}
      <div>
        <span className={label}>Produit</span>
        <input className={`${input} font-bold`} value={item.name} maxLength={40} onChange={(e) => set({ name: e.target.value })} aria-label="Nom du produit" />
      </div>
      <div>
        <span className={label}>Dose à chaque prise</span>
        <DoseInput qty={item.doseQty || ""} unit={item.doseUnit || ""} onChange={set} />
      </div>
      <div className="space-y-2">
        <span className={label}>Rythme</span>
        {phases.map((ph, k) => (
          <PhaseEditor key={k} ph={ph} k={k} count={phases.length} plan={plan} bound={bounds[k]} start={start}
            onChange={(x) => setPhases(phases.map((y, j) => (j === k ? x : y)))}
            onRemove={() => setPhases(phases.filter((_, j) => j !== k).map((y, j, arr) => (j === arr.length - 1 && arr.length === 1 ? { ...y, dur: null } : y)))} />
        ))}
        {phases.length < MAX_PHASES && (
          <button type="button" className="rounded-full border border-dashed border-gray-400 px-4 py-2 text-sm font-bold text-[#0E7490]" onClick={() => {
            const last = phases[phases.length - 1];
            const head = phases.slice(0, -1);
            setPhases([...head, { ...last, dur: last.dur ?? 72 }, { ...nextPhase(last, plan), dur: last.dur == null ? null : 72 }]);
          }}>+ Puis… (changer de rythme ensuite)</button>
        )}
      </div>
      <div className="space-y-2">
        <span className={label}>{computed ? "Dates" : "Pendant"}</span>
        {computed
          ? <p className="text-sm text-gray-600">Fin calculée d'après la durée de chaque étape.</p>
          : <DurationPicker start={item.start} end={item.end} onEnd={(e) => set({ end: e })} />}
        <div className="text-sm space-y-1">
          <p>
            À partir de <b>{Number.isFinite(start) ? fmtShort(start) : "?"}</b>{" "}
            <button type="button" className="font-bold text-[#0E7490] underline" onClick={() => setEditStart((v) => !v)}>{editStart ? "fermer" : "modifier"}</button>
          </p>
          {editStart && <DateTime value={item.start} onChange={setStart} />}
          <p>
            Jusqu'au <b>{Number.isFinite(end) ? fmtShort(end) : "?"}</b>{period ? ` · ${period.count} prise${period.count > 1 ? "s" : ""}` : ""}{" "}
            {!computed && <button type="button" className="font-bold text-[#0E7490] underline" onClick={() => setEditEnd((v) => !v)}>{editEnd ? "fermer" : "fin exacte"}</button>}
          </p>
          {editEnd && !computed && <DateTime value={item.end} onChange={(e) => set({ end: e })} />}
          {badDates && <p className="text-red-600 font-bold">La fin doit être après le début.</p>}
        </div>
      </div>
      {count > 1 && (
        <div className="space-y-2">
          <span className={label}>Écart minimum avec</span>
          <SpacingEditor item={item} plan={plan} onSpacing={onSpacing} />
        </div>
      )}
      {preview?.length > 0 && (
        <p className="rounded-xl bg-[#ECF7FA] px-3 py-2 text-sm">
          <span className="font-bold text-gray-600">{start > now ? "Premières prises" : "Prochaines prises"} : </span>
          {preview.map((p, i) => <span key={p.at} className="font-bold tabular-nums">{i ? " · " : ""}{relTime(p.at, now)}{p.shift ? <span className="text-orange-600"> (+{p.shift} min)</span> : null}</span>)}
        </p>
      )}
      <div className="border-t border-gray-100 pt-3 space-y-2">
        <div className="flex flex-wrap gap-2">
          <button type="button" className={`${LIGHT} !py-2 text-sm text-red-700`} disabled={count === 1} onClick={onRemove}><Trash2 size={16} /> Supprimer</button>
        </div>
        {count > 1 && (
          <div className="flex items-center gap-2 text-sm text-gray-500">
            <span className="flex-1">Priorité : en haut = garde son heure si deux prises tombent ensemble</span>
            <button type="button" className="p-2 rounded-full border border-gray-300 disabled:opacity-30" disabled={index === 0} aria-label="Monter (plus prioritaire)" onClick={() => onMove(-1)}><ArrowUp size={16} /></button>
            <button type="button" className="p-2 rounded-full border border-gray-300 disabled:opacity-30" disabled={index === count - 1} aria-label="Descendre" onClick={() => onMove(1)}><ArrowDown size={16} /></button>
          </div>
        )}
      </div>
    </div>
  );
}
const addMin = (s, d) => { const [h, m] = s.split(":").map(Number); const t = (((h * 60 + m + d) % 1440) + 1440) % 1440; return `${String(Math.floor(t / 60)).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };

/* Planning groupé par jour ; `done` : instants marqués faits. */
function Planning({ moments, done, onToggle, now, compact }) {
  const days = [];
  for (const m of moments) {
    const k = dayKey(m.at);
    if (!days.length || days[days.length - 1].k !== k) days.push({ k, at: m.at, list: [] });
    days[days.length - 1].list.push(m);
  }
  return (
    <div className="space-y-4">
      {days.map((d) => (
        <div key={d.k}>
          <h3 className="font-extrabold text-gray-800 capitalize mb-1">{fmtDay(d.at)} <span className="text-gray-400 font-bold text-sm">· {d.list.length}</span></h3>
          <ul className="divide-y divide-gray-100">
            {d.list.map((m) => {
              const past = now && m.at <= now;
              const ok = done?.[m.at];
              return (
                <li key={m.at} className={`flex items-center gap-3 py-2 ${past && !ok ? "" : ""}`}>
                  <span className={`w-14 tabular-nums font-extrabold ${ok ? "text-gray-400 line-through" : ""}`}>{fmtTime(m.at)}</span>
                  <span className="text-lg" title={m.night ? "nuit" : "jour"}>{m.night ? "🌙" : ""}</span>
                  <span className="flex-1 flex flex-wrap gap-1">
                    {m.items.map((i) => (
                      <span key={i.id} className="text-sm font-bold px-2 py-0.5 rounded-full text-white" style={{ background: i.color }}>
                        {i.name}{!compact && i.shift ? ` +${i.shift} min` : ""}
                      </span>
                    ))}
                  </span>
                  {onToggle && (past || ok) && (
                    <button type="button" onClick={() => onToggle(m, !ok)} aria-label={ok ? "Marquer non fait" : "Marquer fait"}
                      className={`w-9 h-9 rounded-full grid place-items-center border ${ok ? "bg-emerald-500 border-emerald-500 text-white" : "border-orange-400 text-orange-500"}`}>
                      <Check size={18} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}

function downloadICS(plan, moments) {
  const blob = new Blob([toICS(plan, moments)], { type: "text/calendar;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${plan.name.replace(/[^\p{L}\p{N} _-]/gu, "").trim() || "rappels"}.ics`;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

export default function RappelsApp() {
  const [store, setStore] = useState(null); // traitement affiché { plan, id, key, active, done… }
  const [plans, setPlans] = useState([]); // traitements suivis sur cet appareil
  const plansRef = useRef([]);
  const [draft, setDraft] = useState(null);
  const [openItem, setOpenItem] = useState(undefined); // produit déplié, un seul à la fois (undefined : par défaut, null : aucun)
  const [commonOpen, setCommonOpen] = useState(true); // réglages communs : ouverts par défaut
  const [base, setBase] = useState(null); // réglage de départ, pour un traitement pas encore enregistré (null : déjà modifié)
  const [view, setView] = useState("edit");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null); // { ok, text }
  const [now, setNow] = useState(Date.now());
  const [showAll, setShowAll] = useState(false);
  const [panel, setPanel] = useState(null); // "link" | "stop"
  const [chevet, setChevet] = useState(false); // mode chevet (nuit, l'app sonne elle-même)
  const [prise, setPrise] = useState(null); // écran « Prise » ouvert depuis une notification { at, e, t }
  const [copied, setCopied] = useState(false);
  const live = useRef(null);
  const viewRef = useRef("edit");
  const [remote, setRemote] = useState(false); // modifié sur un autre appareil pendant une modification ici

  useEffect(() => {
    const all = readAll();
    let ps = all.plans.filter((x) => x?.id && x.active);
    let cur = ps.find((x) => x.id === all.current) || null;
    // lien privé : #t=<id>.<clé> — ajouté à la liste (ou repris s'il y est déjà)
    const m = /^#t=([0-9a-f-]{36})\.([0-9a-f]{32,64})$/i.exec(window.location.hash);
    if (m) {
      window.history.replaceState(null, "", window.location.pathname);
      cur = ps.find((x) => x.id === m[1]);
      if (!cur) {
        cur = { id: m[1], key: m[2], active: true, done: {}, plan: defaultPlan(), here: false, updated: null };
        ps = [...ps, cur];
        setMsg({ ok: true, text: "Traitement ajouté sur cet appareil. Pour être prévenu ici aussi : « Activer ici »." });
      }
    }
    // clic sur une notification : ?prise=<instant>&e=<rappel>&t=<jeton>&p=<traitement>
    const q = new URLSearchParams(window.location.search);
    if (q.get("prise")) {
      const at = Number(q.get("prise"));
      setPrise({ at, e: q.get("e"), t: q.get("t") });
      window.history.replaceState(null, "", window.location.pathname);
      cur = ps.find((x) => x.id === q.get("p"))
        || ps.find((x) => buildSchedule(x.plan).moments.some((mo) => mo.at === at)) || cur || ps[0] || null;
    }
    if (!cur && !m && !q.get("prise") && ps.length === 1 && !all.blank) cur = ps[0];
    plansRef.current = ps; setPlans(ps);
    const blank = cur ? null : all.blank;
    writeAll({ plans: ps, current: cur?.id || null, blank });
    // réglage en cours retrouvé (rechargement, fermeture) : on y revient s'il concerne ce traitement
    const d = m ? null : readDraft();
    const dOk = d?.plan && (d.id || null) === (cur?.id || null);
    if (cur) {
      setStore(cur);
      if (dOk && d.editing) { setDraft(normalizePlan(d.plan)); setView("edit"); }
      // plusieurs traitements : l'app s'ouvre sur la liste (sauf lien privé ou notification)
      else { setDraft(normalizePlan(cur.plan)); setView(ps.length > 1 && !m && !q.get("prise") ? "home" : "active"); }
    } else {
      setStore(blank);
      if (dOk) { setDraft(normalizePlan(d.plan)); setView("edit"); }
      else if (ps.length) { setDraft(normalizePlan(defaultPlan())); setView("home"); }
      else { const p = normalizePlan(blank?.plan || defaultPlan()); setDraft(p); setBase(JSON.stringify(p)); setView("edit"); }
    }
    const i = setInterval(() => setNow(Date.now()), 30 * 1000);
    return () => clearInterval(i);
  }, []);
  live.current = store;
  viewRef.current = view;
  const pendingOpen = useRef(undefined); // produit à déplier en arrivant dans « Modifier »
  useEffect(() => {
    if (view !== "edit") return;
    const id = pendingOpen.current;
    pendingOpen.current = undefined;
    setOpenItem(id);
    if (id) setTimeout(() => document.getElementById(`produit-${id}`)?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }, [view]);
  const [showEnded, setShowEnded] = useState(false);

  // chaque changement du réglage est gardé sur l'appareil
  const touched = useRef(false);
  useEffect(() => {
    if (!draft || view !== "edit") return;
    if (!touched.current) { touched.current = true; return; } // pas au chargement
    // pas encore touché (formulaire de départ) : rien à garder
    if (!live.current?.active && base !== null && JSON.stringify(normalizePlan(draft)) === base) { writeDraft(null); return; }
    writeDraft({ plan: draft, editing: !!live.current?.active, id: live.current?.active ? live.current.id : null });
  }, [draft, view, base]);

  /* Met à jour le traitement affiché, et la liste des traitements de l'appareil. */
  // calcul immédiat (pas dans un « updater » React) : la liste est à jour dès le retour de save()
  const save = useCallback((patch) => {
    const s = live.current;
    const n = { ...(s || {}), ...patch };
    const old = plansRef.current;
    const at = old.findIndex((x) => x.id === s?.id);
    let ps = old.filter((x) => x.id !== s?.id && x.id !== n.id);
    if (n.active && n.id) ps.splice(at >= 0 ? at : ps.length, 0, n);
    live.current = n; plansRef.current = ps;
    setStore(n); setPlans(ps);
    writeAll({ plans: ps, current: n.active && n.id ? n.id : null, blank: n.active ? null : n });
  }, []);
  /* Ouvrir un traitement de la liste, ou en commencer un nouveau. */
  const select = (id) => {
    const p = plansRef.current.find((x) => x.id === id);
    if (!p) return;
    live.current = p; setStore(p); writeAll({ plans: plansRef.current, current: p.id, blank: null });
    setDraft(normalizePlan(p.plan)); setRemote(false); setPanel(null); setMsg(null); setShowAll(false);
    setView("active"); window.scrollTo(0, 0);
  };
  const selectRef = useRef(select);
  selectRef.current = select;
  const newTreatment = () => {
    const p = { ...normalizePlan(defaultPlan()), name: "" }; // nom à donner (sert à reconnaître le traitement)
    const blank = { plan: p, active: false };
    live.current = blank; setStore(blank); writeAll({ plans: plansRef.current, current: null, blank });
    writeDraft(null); setDraft(p); setBase(JSON.stringify(normalizePlan(p))); setRemote(false); setPanel(null); setMsg(null);
    setView("edit"); window.scrollTo(0, 0);
  };
  const goHome = () => { setPanel(null); setMsg(null); setChevet(false); setPrise(null); setView("home"); window.scrollTo(0, 0); };

  // aperçu : les prises déjà passées restent celles du réglage enregistré
  const sched = useMemo(() => (draft ? buildSchedule(store?.active && store.plan ? withHistory(draft, store.plan) : draft) : null), [draft, store?.active, store?.plan]);
  const activeSched = useMemo(() => (store?.plan ? buildSchedule(store.plan) : null), [store?.plan]);

  /* faits enregistrés sur le serveur (bouton de la notification) */
  const sync = useCallback(async () => {
    const s = live.current;
    if (!s?.active || !s.id) return;
    try {
      const endpoint = await currentEndpoint();
      const r = await api({ action: "state", id: s.id, key: s.key, endpoint });
      if (r.gone) {
        save({ active: false, id: null });
        setView(plansRef.current.length ? "home" : "edit");
        setMsg({ ok: false, text: `« ${s.plan?.name || "Ce traitement"} » a été arrêté (ici ou sur un autre appareil).` });
        return;
      }
      const done = {};
      for (const e of r.events || []) if (e.done_at) done[new Date(e.at).getTime()] = true;
      // modifié depuis un autre appareil : on reprend sa version
      const patch = r.updated_at && r.updated_at !== s.updated && r.plan?.items ? { plan: r.plan, updated: r.updated_at } : {};
      save({ done, here: !!r.here, devices: r.devices || 0, list: r.list || [], ...patch });
      if (patch.plan && viewRef.current === "edit") setRemote(true);
    } catch (e) { /* hors ligne : on garde l'état local */ }
  }, [save]);
  useEffect(() => {
    const onOpen = (e) => {
      if (e.data?.rappels !== "open" || !e.data.prise) return;
      const pid = e.data.prise.p;
      if (pid && pid !== live.current?.id) selectRef.current(pid);
      setPrise(e.data.prise); setNow(Date.now()); window.scrollTo(0, 0);
    };
    navigator.serviceWorker?.addEventListener("message", onOpen);
    return () => navigator.serviceWorker?.removeEventListener("message", onOpen);
  }, []);
  useEffect(() => {
    // aussi pendant une modification : savoir si un autre appareil a changé le traitement
    if (view !== "active" && !prise && !store?.active) return;
    sync();
    const back = () => { if (document.visibilityState === "visible") { setNow(Date.now()); sync(); } };
    const onMsg = (e) => { if (e.data?.rappels) sync(); };
    document.addEventListener("visibilitychange", back);
    navigator.serviceWorker?.addEventListener("message", onMsg);
    return () => { document.removeEventListener("visibilitychange", back); navigator.serviceWorker?.removeEventListener("message", onMsg); };
  }, [view, sync, prise, store?.active]);

  if (!draft) return <div className="min-h-screen bg-[#ECF7FA]" />;

  const setPlan = (patch) => setDraft((p) => ({ ...p, ...patch }));
  const setItem = (i, it) => setPlan({ items: draft.items.map((x, j) => (j === i ? it : x)) });
  /* Produits « suite » (même nom et même dose, l'un commence quand l'autre finit) : regroupables en étapes. */
  const chains = (() => {
    const out = [], used = new Set();
    const same = (a, b) => a.name.trim().toLowerCase() === b.name.trim().toLowerCase() && (a.dose || "") === (b.dose || "");
    for (const a of draft.items) {
      if (used.has(a.id)) continue;
      const chain = [a];
      for (let cur = a, nx; (nx = draft.items.find((b) => !used.has(b.id) && !chain.includes(b) && same(b, cur) && parseLocal(b.start) === parseLocal(cur.end))); cur = nx) chain.push(nx);
      if (chain.length > 1 && chain.reduce((n, it) => n + phasesOf(it).length, 0) <= MAX_PHASES) { chain.forEach((it) => used.add(it.id)); out.push(chain); }
    }
    return out;
  })();
  const mergeChain = (chain) => {
    const first = chain[0], ids = new Set(chain.map((it) => it.id));
    const phases = [];
    chain.forEach((it, ci) => {
      const ph = phasesOf(it), lastPart = ci === chain.length - 1;
      const total = Math.round((parseLocal(it.end) - parseLocal(it.start)) / (60 * MIN));
      let used = 0;
      ph.forEach((x, k) => {
        const lastPh = k === ph.length - 1;
        const dur = lastPh ? (lastPart ? x.dur ?? null : total - used) : x.dur || 72;
        used += dur || 0;
        phases.push({ kind: x.kind, day: x.day, night: x.night, space: x.space, times: x.times, dur });
      });
    });
    const merged = { ...first, phases, kind: phases[0].kind, day: phases[0].day, night: phases[0].night, space: phases[0].space, times: phases[0].times, end: chain[chain.length - 1].end };
    // écarts des différentes parties reportés sur le produit regroupé
    let spacing = (draft.spacing || []).filter((x) => !ids.has(x.a) && !ids.has(x.b));
    for (const x of draft.spacing || []) {
      const a = ids.has(x.a) ? first.id : x.a, b = ids.has(x.b) ? first.id : x.b;
      if (a !== b && !spacingOf({ spacing }, a, b)) spacing = setSpacing(spacing, a, b, x.min);
    }
    setPlan({ items: draft.items.filter((it) => it.id === first.id || !ids.has(it.id)).map((it) => (it.id === first.id ? merged : it)), spacing });
    setOpenItem(first.id);
  };
  const moveItem = (i, d) => { const items = [...draft.items]; [items[i], items[i + d]] = [items[i + d], items[i]]; setPlan({ items }); };
  const addItem = () => { const it = newItem(draft.items.length, draft.items[0]?.start || nextHalfHour()); setPlan({ items: [...draft.items, it] }); setOpenItem(it.id); };


  const activate = async (notify = true) => {
    setBusy(true); setMsg(null);
    try {
      if (!String(draft.name || "").trim() && plansRef.current.some((x) => x.id !== store?.id)) {
        setCommonOpen(true);
        throw new Error("Donnez un nom à ce traitement, pour le reconnaître parmi les autres.");
      }
      const sub = notify ? await subscribe() : null;
      const t = Date.now();
      const { plan, moments } = buildSchedule(store?.active && store.plan ? withHistory(draft, store.plan, t) : draft);
      const events = moments.filter((m) => m.at > t).map((m) => ({ at: new Date(m.at).toISOString(), ...momentText(m, plan.name), silent: momentSilent(m, plan) }));
      if (!events.length) throw new Error("Aucun rappel à venir : vérifiez le début et la fin de chaque produit.");
      const key = store?.key || randomKey();
      const r = await api({ action: "save", id: store?.id, key, sub, device: deviceLabel(), plan, events });
      save({ plan, id: r.id, key, active: true, updated: r.updated_at, here: notify || !!store?.here, done: store?.id === r.id ? store.done || {} : {} });
      writeDraft(null);
      setRemote(false); setView("active"); window.scrollTo(0, 0);
      setMsg({ ok: true, text: notify ? `${r.count} rappels programmés. Faites un essai pour vérifier le son.` : `${r.count} rappels enregistrés. Pour les recevoir sur un téléphone : « Partager / autre appareil ».` });
    } catch (e) { setMsg({ ok: false, text: e.message }); window.scrollTo(0, 0); }
    setBusy(false);
  };
  const test = async (silent) => {
    setBusy(true); setMsg(null);
    try {
      const sub = await subscribe();
      await api({ action: "test", sub, silent });
      setMsg({ ok: true, text: "Essai envoyé : la notification doit arriver dans quelques secondes. Verrouillez le téléphone pour vérifier." });
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };
  /* Notifications sur cet appareil (traitement déjà enregistré). */
  const enableHere = async () => {
    setBusy(true); setMsg(null);
    try {
      const sub = await subscribe();
      const { plan, moments } = buildSchedule(store.plan);
      const t = Date.now();
      const events = moments.filter((m) => m.at > t).map((m) => ({ at: new Date(m.at).toISOString(), ...momentText(m, plan.name), silent: momentSilent(m, plan) }));
      const r = await api({ action: "save", id: store.id, key: store.key, sub, device: deviceLabel(), plan, events });
      save({ here: true, updated: r.updated_at });
      setMsg({ ok: true, text: "Cet appareil sera prévenu lui aussi. Faites un essai pour vérifier le son." });
      sync();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };
  /* Ne plus être prévenu ici : l'appareil garde le traitement (planning, prises faites). */
  const muteHere = async () => {
    setBusy(true); setMsg(null);
    try {
      await api({ action: "unsub", id: store.id, key: store.key, endpoint: await currentEndpoint() });
      save({ here: false });
      setMsg({ ok: true, text: "Cet appareil n'est plus prévenu. Il garde le traitement ; « Activer ici » pour être de nouveau prévenu." });
      sync();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };
  /* Retirer un autre appareil des notifications (téléphone perdu, PC qui ne sert qu'à consulter…). */
  const removeDevice = async (d) => {
    if (!confirm(`Ne plus prévenir « ${d.label} » ?`)) return;
    setBusy(true); setMsg(null);
    try {
      await api({ action: "unsub", id: store.id, key: store.key, device: d.id });
      setMsg({ ok: true, text: `« ${d.label} » n'est plus prévenu. Sur cet appareil, « Activer ici » le réinscrit.` });
      await sync();
    } catch (e) { setMsg({ ok: false, text: e.message }); }
    setBusy(false);
  };
  const stopHere = async () => {
    setBusy(true);
    try { await api({ action: "unsub", id: store.id, key: store.key, endpoint: await currentEndpoint() }); } catch (e) { /* oublié localement quand même */ }
    // formulaire vierge : réenregistrer l'ancien réglage créerait un second traitement
    const p = normalizePlan(defaultPlan());
    save({ active: false, id: null, key: null, done: {}, here: false, plan: p });
    writeDraft(null); setDraft(p); setBase(JSON.stringify(p));
    setView(plansRef.current.length ? "home" : "edit"); setBusy(false); setPanel(null); window.scrollTo(0, 0);
    setMsg({ ok: true, text: "Cet appareil ne suit plus ce traitement. Les autres appareils continuent d'être prévenus. Pour le retrouver ici : rouvrez le lien privé." });
  };
  const stopAll = async () => {
    if (!confirm("Arrêter tous les rappels de ce traitement, sur tous les appareils ?")) return;
    setBusy(true);
    try { await api({ action: "stop", id: store.id, key: store.key }); } catch (e) { /* supprimé localement quand même */ }
    save({ active: false, id: null, key: null, done: {}, here: false });
    // le réglage reste affiché, comme modèle pour un prochain traitement
    const p = normalizePlan(store.plan);
    writeDraft(null); setDraft(p); setBase(JSON.stringify(p));
    const left = plansRef.current.length > 0;
    setView(left ? "home" : "edit"); setBusy(false); setPanel(null); window.scrollTo(0, 0);
    setMsg({ ok: true, text: left ? "Rappels de ce traitement arrêtés sur tous les appareils." : "Rappels arrêtés sur tous les appareils. Le réglage reste affiché si vous voulez en repartir." });
  };
  /* Annuler la modification en cours : retour au traitement enregistré. */
  const cancelEdit = () => { writeDraft(null); setDraft(normalizePlan(store.plan)); setRemote(false); setView("active"); setMsg(null); window.scrollTo(0, 0); };
  const toggle = async (m, ok) => {
    save({ done: { ...(store.done || {}), [m.at]: ok || undefined } });
    try { await api({ action: "done", id: store.id, key: store.key, at: new Date(m.at).toISOString(), done: ok }); } catch (e) { /* réessayé à la prochaine synchro */ }
  };

  const Msg = msg && (
    <p className={`rounded-2xl px-4 py-3 font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>
  );
  const header = (
    <header className="flex items-center gap-3">
      <AppIcon app="rappels" className="w-14 h-14" />
      <div className="flex-1 min-w-0">
        <h1 className="text-3xl font-extrabold text-[#164E63]">Rappels</h1>
        <p className="text-gray-600 text-sm">Vos prises à l'heure, même app fermée.</p>
      </div>
      {view !== "home" && plans.length > 0 && (
        <button type="button" className="shrink-0 rounded-full border border-gray-300 bg-white px-3 py-2 text-sm font-bold text-[#164E63] flex items-center gap-1" onClick={goHome}>
          <List size={16} /> Mes traitements
        </button>
      )}
    </header>
  );
  const footer = (
    <footer className="text-center text-sm text-gray-500 space-x-3 pt-4">
      <Link href="/" className="underline">apps360</Link>
      <Link href="/rappels/confidentialite" className="underline">Vos données</Link>
      <ContactLink className="underline">Contact</ContactLink>
    </footer>
  );
  const shell = (children) => (
    <div className="min-h-screen bg-[#ECF7FA] text-gray-800 font-outfit">
      <main className="max-w-xl mx-auto px-4 pt-5 pb-28 space-y-5">{header}{children}{footer}</main>
    </div>
  );

  /* --- liste des traitements de l'appareil --- */
  if (view === "home") {
    return shell(<>
      {Msg}
      <section className={`${card} space-y-3`}>
        <h2 className="text-xl font-extrabold">Mes traitements</h2>
        {plans.map((p) => {
          const { moments } = buildSchedule(p.plan);
          const next = moments.find((m) => m.at > now - MIN);
          const last = moments.length ? moments[moments.length - 1].at : null;
          const ended = !next;
          const late = moments.filter((m) => m.at <= now && m.at > now - 6 * 60 * MIN && !p.done?.[m.at]).length;
          return (
            <button key={p.id} type="button" onClick={() => select(p.id)}
              className={`w-full text-left rounded-2xl border p-4 flex items-start gap-3 ${ended ? "bg-gray-100 border-gray-200 opacity-75" : "bg-white border-gray-200"}`}>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-2 flex-wrap">
                  <span className="text-lg font-extrabold">{p.plan?.name || "Traitement"}</span>
                  {ended && <span className="text-xs font-bold rounded-full bg-gray-300 text-gray-700 px-2 py-0.5">Terminé</span>}
                </span>
                <span className="block text-sm text-gray-600 mt-0.5">
                  {next ? <>Prochaine prise : <b>{relTime(next.at, now)}</b> · {next.items.map((i) => i.name).join(" + ")}</> : last ? `Terminé le ${fmtShort(last)}` : ""}
                </span>
                {late > 0 && <span className="block text-sm font-bold text-orange-600">{late} prise{late > 1 ? "s" : ""} pas encore marquée{late > 1 ? "s" : ""} faite{late > 1 ? "s" : ""}</span>}
                <span className={`block text-xs font-bold mt-1 ${p.here ? "text-emerald-700" : "text-gray-400"}`}>{p.here ? "Notifications sur cet appareil" : "Pas de notification sur cet appareil"}</span>
              </span>
              <ChevronDown size={20} className="-rotate-90 shrink-0 mt-1 text-gray-400" />
            </button>
          );
        })}
        <button type="button" className={`${MAIN} w-full`} onClick={newTreatment}><Plus size={18} /> Nouveau traitement</button>
      </section>
      <Tips />
    </>);
  }

  /* --- mode chevet --- */
  if (chevet && store?.active && activeSched) {
    return <Chevet plan={activeSched.plan} moments={activeSched.moments} done={store.done} onDone={(m) => toggle(m, true)} onExit={() => setChevet(false)} />;
  }

  /* --- écran « Prise » (clic sur une notification) --- */
  if (prise) {
    const m = activeSched?.moments.find((x) => x.at === prise.at);
    const ok = !!store?.done?.[prise.at];
    const diff = Math.round((now - prise.at) / MIN);
    const confirmDone = async () => {
      if (m && store?.id) return toggle(m, true);
      save({ done: { ...(store?.done || {}), [prise.at]: true } });
      try { await api({ action: "done", eid: prise.e, tok: prise.t }); } catch (e) { /* hors ligne */ }
    };
    const others = (activeSched?.moments || []).filter((x) => x.at !== prise.at && x.at <= now && x.at > now - 6 * 60 * MIN && !store?.done?.[x.at]);
    return shell(<>
      <section className={`${card} text-center`}>
        <p className="text-sm font-bold text-gray-500 capitalize">{fmtDay(prise.at)}</p>
        <p className="text-6xl font-extrabold tabular-nums text-[#164E63] mt-1">{fmtTime(prise.at)}</p>
        <p className="font-bold text-gray-500 mt-1">{diff > 1 ? `il y a ${fmtLeft(diff * MIN)}` : diff < -1 ? `dans ${fmtLeft(-diff * MIN)}` : "maintenant"}</p>
        <div className="mt-5 space-y-3 text-left">
          {m ? m.items.map((i) => (
            <div key={i.id} className="rounded-2xl p-4 bg-[#F4FAFC]" style={{ borderLeft: `8px solid ${i.color}` }}>
              <p className="text-2xl font-extrabold">{i.name}</p>
              {i.dose && <p className="text-xl font-bold text-gray-700 mt-1">{i.dose}</p>}
            </div>
          )) : <p className="text-lg font-bold text-center">Prise prévue à {fmtTime(prise.at)}.</p>}
        </div>
        {ok
          ? <p className="mt-6 rounded-full bg-emerald-500 text-white text-xl font-extrabold py-4 flex items-center justify-center gap-2"><Check size={24} /> C'est fait, c'est noté</p>
          : <button type="button" className={`${MAIN} w-full text-xl py-4 mt-6`} onClick={confirmDone}><Check size={24} /> C'est fait</button>}
      </section>
      {others.length > 0 && (
        <section className={card}>
          <h2 className="font-extrabold text-orange-600 mb-1">Autres prises pas encore marquées faites</h2>
          <Planning moments={others} done={store?.done} onToggle={store?.id ? toggle : null} now={now} compact />
        </section>
      )}
      <button type="button" className={`${LIGHT} w-full`} onClick={() => setPrise(null)}>Voir le planning</button>
    </>);
  }

  /* --- traitement actif --- */
  if (view === "active" && store?.active && activeSched) {
    const { plan, moments } = activeSched;
    const next = moments.find((m) => m.at > now - MIN);
    const late = moments.filter((m) => m.at <= now && m.at > now - 6 * 60 * MIN && !store.done?.[m.at]);
    const shown = showAll ? moments : moments.filter((m) => m.at > now - 6 * 60 * MIN).slice(0, 30);
    const end = moments.length ? moments[moments.length - 1].at : null;
    return shell(<>
      {Msg}
      <section className={card}>
        {store.here
          ? <p className="text-sm font-bold text-emerald-700 flex items-center gap-2"><Bell size={16} /> Notifications actives sur cet appareil{store.devices > 1 ? ` (et ${store.devices - 1} autre${store.devices > 2 ? "s" : ""})` : ""}
              <button type="button" className="underline font-bold text-gray-500" onClick={() => setPanel(panel === "devices" ? null : "devices")}>Appareils</button></p>
          : <p className="text-sm font-bold text-amber-700 flex items-center gap-2 flex-wrap"><BellOff size={16} /> Pas de notification sur cet appareil{store.devices ? ` · ${store.devices} appareil${store.devices > 1 ? "s" : ""} prévenu${store.devices > 1 ? "s" : ""}` : " · aucun appareil prévenu"}
              <button type="button" className="underline" disabled={busy} onClick={enableHere}>Activer ici</button>
              {store.devices > 0 && <button type="button" className="underline text-gray-500" onClick={() => setPanel(panel === "devices" ? null : "devices")}>Appareils</button>}</p>}
        <div className="flex items-start gap-2 mt-1">
          <h2 className="flex-1 min-w-0 text-2xl font-extrabold">{plan.name}</h2>
          <button type="button" className="shrink-0 rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm font-bold text-[#164E63] flex items-center gap-1"
            onClick={() => { setCommonOpen(true); setDraft(normalizePlan(store.plan)); setView("edit"); setMsg(null); window.scrollTo(0, 0); }}>
            <Settings size={16} /> Réglages
          </button>
        </div>
        {end && <p className="text-gray-600">Jusqu'au {fmtWhen(end)} · {moments.length} rappels</p>}
        {/* même référence sur tous les appareils qui suivent ce traitement */}
        <p className="text-xs text-gray-400 mt-1">Réf. {store.id.slice(0, 4).toUpperCase()} · journée {plan.dayFrom}–{plan.dayTo}{Number.isFinite(Date.parse(store.updated)) ? ` · modifié le ${fmtWhen(Date.parse(store.updated))}` : ""}</p>
        {store.id && !store.updated && store.plan?.name === "Mon traitement" ? <p className="mt-3 text-gray-500 font-bold">Chargement du traitement…</p> : next ? (
          <div className="mt-4 rounded-2xl bg-[#ECF7FA] p-4">
            <p className="text-sm font-bold text-gray-500">Prochaine prise</p>
            <p className="text-4xl font-extrabold tabular-nums text-[#164E63]">{fmtTime(next.at)}
              <span className="text-base font-bold text-gray-500 ml-2">{next.at - now > 0 ? `dans ${fmtLeft(next.at - now)}` : "maintenant"}</span>
            </p>
            <p className="mt-1 font-bold">{next.items.map((i) => `${i.name}${i.dose ? ` (${i.dose})` : ""}`).join(" + ")}</p>
          </div>
        ) : <p className="mt-3 font-bold">Traitement terminé. 🎉</p>}
        {late.length > 0 && <p className="mt-3 text-orange-600 font-bold">{late.length} prise{late.length > 1 ? "s" : ""} pas encore marquée{late.length > 1 ? "s" : ""} faite{late.length > 1 ? "s" : ""} (touchez ✓ dans la liste).</p>}
        <button type="button" className={`${btn} w-full mt-4 bg-[#0B2530] text-white`} onClick={() => { unlockAudio(); setChevet(true); }}>
          <Moon size={18} /> Mode chevet (la nuit, sonne même en vibreur)
        </button>
        {store.here && (
          <div className="flex flex-wrap gap-2 mt-4">
            <button type="button" className={LIGHT} disabled={busy} onClick={() => test(false)}><Bell size={18} /> Essai sonore</button>
            <button type="button" className={LIGHT} disabled={busy} onClick={() => test(true)}><BellOff size={18} /> Essai silencieux</button>
          </div>
        )}
      </section>

      {(() => {
        const items = plan.items.filter((i) => activeSched.periods?.[i.id]);
        const isEnded = (i) => activeSched.periods[i.id].end < now;
        const live = items.filter((i) => !isEnded(i)), ended = items.filter(isEnded);
        const edit = (id) => { pendingOpen.current = id; setDraft(normalizePlan(store.plan)); setView("edit"); setMsg(null); };
        const cardOf = (i) => <ItemCard key={i.id} item={i} plan={plan} period={activeSched.periods[i.id]} now={now} moments={moments} done={store.done} onEdit={() => edit(i.id)} />;
        return (
          <section className={`${card} space-y-3`}>
            <h2 className="text-xl font-extrabold">Produits</h2>
            {live.map(cardOf)}
            {plan.items.length < MAX_ITEMS && (
              <button type="button" className={LIGHT} onClick={() => {
                // nouveau produit, déplié directement dans « Modifier »
                const p = normalizePlan(store.plan);
                const it = newItem(p.items.length, nextHalfHour());
                pendingOpen.current = it.id;
                setDraft({ ...p, items: [...p.items, it] }); setView("edit"); setMsg(null);
              }}><Plus size={18} /> Ajouter un produit</button>
            )}
            {ended.length > 0 && (live.length === 0 || showEnded ? ended.map(cardOf) : null)}
            {ended.length > 0 && live.length > 0 && (
              <button type="button" className="text-sm font-bold text-gray-500 flex items-center gap-1" onClick={() => setShowEnded((v) => !v)}>
                <ChevronDown size={16} className={showEnded ? "rotate-180" : ""} />
                {showEnded ? "Masquer" : `${ended.length} produit${ended.length > 1 ? "s" : ""} terminé${ended.length > 1 ? "s" : ""}`}
              </button>
            )}
          </section>
        );
      })()}

      <section className={card}>
        <div className="flex items-center justify-between mb-2">
          <h2 className="text-xl font-extrabold">Planning</h2>
          <button type="button" className="text-sm font-bold text-[#0E7490]" onClick={() => setShowAll((v) => !v)}>{showAll ? "À venir seulement" : "Tout afficher"}</button>
        </div>
        <Planning moments={shown} done={store.done} onToggle={toggle} now={now} compact />
      </section>

      <section className="flex flex-wrap gap-2">
        <button type="button" className={LIGHT} onClick={() => { setDraft(normalizePlan(store.plan)); setView("edit"); setMsg(null); window.scrollTo(0, 0); }}><Pencil size={18} /> Modifier</button>
        <button type="button" className={LIGHT} onClick={() => downloadICS(plan, moments.filter((m) => m.at > now))}><Download size={18} /> Agenda (.ics)</button>
        <button type="button" className={LIGHT} onClick={() => setPanel(panel === "link" ? null : "link")}><Share2 size={18} /> Partager / autre appareil</button>
        <button type="button" className={LIGHT} onClick={() => setPanel(panel === "devices" ? null : "devices")}><Bell size={18} /> Appareils prévenus{store.devices ? ` (${store.devices})` : ""}</button>
        <button type="button" className={`${btn} bg-white border border-red-300 text-red-700`} disabled={busy} onClick={() => setPanel(panel === "stop" ? null : "stop")}><BellOff size={18} /> Arrêter</button>
      </section>
      {panel === "link" && (() => {
        const url = `${window.location.origin}/rappels#t=${store.id}.${store.key}`;
        return (
          <section className={`${card} space-y-3`}>
            <h2 className="text-xl font-extrabold">Partager ce traitement</h2>
            <p className="text-gray-600 text-sm">Scannez ce code ou envoyez-vous le lien : sur l'autre appareil, vous verrez et modifierez le même traitement, et pourrez y activer les notifications (par exemple le téléphone d'un proche).</p>
            <div className="flex justify-center"><QRCodeSVG value={url} size={200} marginSize={2} /></div>
            {(() => {
              const subject = `Traitement « ${plan.name} » (Rappels)`;
              const text = `Traitement « ${plan.name} » : ouvrez ce lien pour le suivre et être prévenu à chaque prise.\n${url}\n\nCe lien donne accès au traitement : ne le transmettez qu'à une personne de confiance.`;
              return (
                <div className="grid gap-2">
                  {typeof navigator !== "undefined" && navigator.share && (
                    <button type="button" className={`${MAIN} w-full`} onClick={() => navigator.share({ title: subject, text }).catch(() => null)}><Share2 size={18} /> Partager (message, mail…)</button>
                  )}
                  <a className={`${LIGHT} w-full`} href={`mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`}><Mail size={18} /> Envoyer par mail</a>
                  <button type="button" className={`${LIGHT} w-full`} onClick={async () => {
                    try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch (e) { prompt("Copiez le lien :", url); }
                  }}><Copy size={18} /> {copied ? "Lien copié" : "Copier le lien"}</button>
                </div>
              );
            })()}
            <p className="text-xs text-gray-500">Ce lien est la clé du traitement : toute personne qui l'a peut le voir et le modifier. Ne l'envoyez qu'à vous-même ou à un proche de confiance.</p>
          </section>
        );
      })()}
      {panel === "devices" && (
        <section className={`${card} space-y-3`}>
          <h2 className="text-xl font-extrabold">Appareils prévenus</h2>
          {(store.list || []).length ? (
            <ul className="divide-y divide-gray-100">
              {store.list.map((d) => (
                <li key={d.id} className="py-2 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="font-bold">{d.label}{d.here && <span className="ml-2 text-xs rounded-full bg-emerald-100 text-emerald-800 px-2 py-0.5">cet appareil</span>}</p>
                    {d.since && <p className="text-xs text-gray-500">depuis le {fmtWhen(new Date(d.since).getTime())}</p>}
                  </div>
                  {d.here
                    ? <button type="button" className={`${LIGHT} shrink-0`} disabled={busy} onClick={muteHere}><BellOff size={16} /> Ne plus être prévenu ici</button>
                    : <button type="button" className={`${LIGHT} shrink-0`} disabled={busy} onClick={() => removeDevice(d)}><X size={16} /> Retirer</button>}
                </li>
              ))}
            </ul>
          ) : <p className="text-gray-600">Aucun appareil prévenu.</p>}
          {!store.here && <button type="button" className={`${MAIN} w-full`} disabled={busy} onClick={enableHere}><Bell size={18} /> Activer ici</button>}
          <p className="text-xs text-gray-500">Un appareil retiré garde le traitement à l'écran : il peut redevenir prévenu avec « Activer ici ».</p>
        </section>
      )}
      {panel === "stop" && (
        <section className={`${card} space-y-3`}>
          <h2 className="text-xl font-extrabold">Arrêter</h2>
          <button type="button" className={`${LIGHT} w-full`} disabled={busy} onClick={stopHere}>Ne plus suivre ce traitement sur cet appareil</button>
          <button type="button" className={`${btn} w-full bg-red-600 text-white`} disabled={busy} onClick={stopAll}>Tout le traitement, sur tous les appareils</button>
        </section>
      )}
      <Tips />
    </>);
  }

  /* --- réglage --- */
  const { moments, warnings } = sched;
  const upcoming = moments.filter((m) => m.at > now);
  const nights = moments.filter((m) => m.night).length;
  // produit déplié : par défaut le premier pour un nouveau traitement, aucun en modification
  const openId = openItem === undefined ? (store?.active ? null : draft.items[0]?.id) : openItem;
  const shifts = {};
  const previews = {}; // 4 prochaines prises de chaque produit, dans la carte
  for (const m of moments) for (const it of m.items) {
    if (it.shift > (shifts[it.id] || 0)) shifts[it.id] = it.shift;
    if (m.at >= now - MIN && (previews[it.id] ||= []).length < 4) previews[it.id].push({ at: m.at, shift: it.shift });
  }
  // réglage différent de la version enregistrée (ou rien d'enregistré) : barre « Enregistrer » toujours visible
  const unsaved = store?.active
    ? JSON.stringify(normalizePlan(draft)) !== JSON.stringify(normalizePlan(store.plan))
    : base === null || JSON.stringify(normalizePlan(draft)) !== base;
  return shell(<>
    {Msg}
    {store?.active && remote && (
      <div className="rounded-2xl px-4 py-3 bg-sky-50 text-sky-900 font-bold space-y-2">
        <p>Ce traitement a été modifié sur un autre appareil depuis que vous l'avez ouvert ici.</p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="rounded-full bg-[#0E7490] text-white px-4 py-2" onClick={() => { writeDraft(null); setDraft(normalizePlan(store.plan)); setRemote(false); setView("active"); window.scrollTo(0, 0); }}>Voir la nouvelle version</button>
          <button type="button" className="rounded-full border border-sky-300 px-4 py-2" onClick={() => setRemote(false)}>Garder mes modifications</button>
        </div>
      </div>
    )}
    {store?.active && <p className="rounded-2xl px-4 py-3 bg-amber-50 text-amber-800 font-bold">Modification en cours : rien n'est changé (ni ici ni sur les autres appareils) tant que vous n'avez pas enregistré.</p>}
    {store?.active && <button type="button" className={`${LIGHT} w-full`} onClick={cancelEdit}><X size={18} /> Annuler la modification</button>}
    {!store?.active && (
      <p className="text-gray-600">Réglez votre traitement : l'app calcule toutes les heures de prise et vous prévient sur ce téléphone, même app fermée.{" "}
        <button type="button" className="font-bold text-[#0E7490] underline" onClick={() => setDraft(examplePlan())}>Voir l'exemple « 3 collyres »</button></p>
    )}

    <section className={`${card} space-y-4`}>
      <button type="button" className="w-full text-left flex items-start gap-2" onClick={() => setCommonOpen((v) => !v)} aria-expanded={commonOpen}>
        <span className="flex-1 min-w-0">
          <span className="block text-xl font-extrabold">{commonOpen ? "Réglages du traitement" : draft.name}</span>
          {!commonOpen && <span className="block text-sm text-gray-600 mt-0.5">
            Journée {draft.dayFrom}–{draft.dayTo} · {draft.alerts.day === "sound" ? "son" : "silence"} le jour, {draft.alerts.night === "sound" ? "son" : "silence"} la nuit · {draft.relance ? `relance ${draft.relance} min` : "pas de relance"}
          </span>}
        </span>
        <ChevronDown size={22} className={`shrink-0 mt-1 text-gray-400 transition-transform ${commonOpen ? "rotate-180" : ""}`} />
      </button>
      {commonOpen && (<>
        <Field label="Nom du traitement"><input className={input} value={draft.name} maxLength={60} placeholder="ex. Collyres, Traitement de papa" onChange={(e) => setPlan({ name: e.target.value })} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Journée : début"><TimeSelect value={draft.dayFrom} onChange={(v) => setPlan({ dayFrom: v })} /></Field>
          <Field label="Journée : fin"><TimeSelect value={draft.dayTo} onChange={(v) => setPlan({ dayTo: v })} /></Field>
        </div>
        <p className="text-xs text-gray-500 -mt-2">Vos heures de lever et de coucher. Les prises « N fois par jour » sont réparties dans cette plage ; en dehors, c'est la nuit : rythme de nuit (ou pas de prise) et type d'alerte de nuit.</p>
        <div className="grid grid-cols-2 gap-2">
          <Field label="Alerte le jour"><Choice value={draft.alerts.day} onChange={(day) => setPlan({ alerts: { ...draft.alerts, day } })} options={[["sound", "🔔 Son"], ["silent", "🔕 Silence"]]} /></Field>
          <Field label="Alerte la nuit"><Choice value={draft.alerts.night} onChange={(night) => setPlan({ alerts: { ...draft.alerts, night } })} options={[["sound", "🔔 Son"], ["silent", "🔕 Silence"]]} /></Field>
        </div>
        <Field label="Relance si la prise n'est pas marquée faite">
          <select className={input} value={draft.relance} onChange={(e) => setPlan({ relance: +e.target.value })}>
            {RELANCES.map((r) => <option key={r} value={r}>{r ? `au bout de ${r} min` : "pas de relance"}</option>)}
          </select>
        </Field>
      </>)}
    </section>

    <section className={`${card} space-y-3`}>
      <h2 className="text-xl font-extrabold">Produits</h2>
      {chains.map((c) => (
        <div key={c[0].id} className="rounded-2xl bg-sky-50 px-4 py-3 text-sky-900 text-sm space-y-2">
          <p><b>{c[0].name}</b> est en {c.length} parties qui se suivent. Les regrouper en un seul produit à étapes ? Le planning reste le même, à une prise près au changement de rythme ; les prises passées ne bougent pas.</p>
          <button type="button" className="rounded-full bg-[#0E7490] text-white px-4 py-2 font-bold" onClick={() => mergeChain(c)}>Regrouper en étapes</button>
        </div>
      ))}
      {draft.items.map((it, i) => (
        <ItemEditor key={it.id} item={it} index={i} count={draft.items.length} plan={draft} period={sched.periods?.[it.id]}
          open={it.id === openId} onToggle={() => setOpenItem(it.id === openId ? null : it.id)} now={now} shift={shifts[it.id] || 0} preview={previews[it.id]}
          onChange={(x) => setItem(i, x)} onMove={(d) => moveItem(i, d)} onRemove={() => setPlan({ items: draft.items.filter((_, j) => j !== i), spacing: (draft.spacing || []).filter((x) => x.a !== it.id && x.b !== it.id) })}
          onSpacing={(spacing) => setPlan({ spacing })} />
      ))}
      {draft.items.length < MAX_ITEMS && (
        <button type="button" className={LIGHT} onClick={addItem}><Plus size={18} /> Ajouter un produit</button>
      )}
    </section>

    <section id="enregistrer" className="space-y-3 scroll-mt-4">
      <p className="text-sm text-gray-600">{upcoming.length} rappels à venir{warnings.length ? " · voir les remarques du planning ci-dessous" : ""}.</p>
      {store?.active ? (<>
        {/* modification d'un traitement existant : on enregistre, cet appareil garde son état (prévenu ou non) */}
        <button type="button" className={`${MAIN} w-full text-lg`} disabled={busy || !upcoming.length} onClick={() => activate(!!store.here)}>
          <Save size={20} /> {busy ? "Un instant…" : "Enregistrer les modifications"}
        </button>
        {!store.here && <button type="button" className={`${LIGHT} w-full`} disabled={busy || !upcoming.length} onClick={() => activate(true)}><Bell size={18} /> Enregistrer et recevoir les rappels ici</button>}
        <button type="button" className={`${LIGHT} w-full`} disabled={busy} onClick={cancelEdit}><X size={18} /> Annuler la modification</button>
      </>) : (<>
        <button type="button" className={`${MAIN} w-full text-lg`} disabled={busy || !upcoming.length} onClick={() => activate(true)}>
          <Bell size={20} /> {busy ? "Un instant…" : "Activer les rappels sur cet appareil"}
        </button>
        <button type="button" className={`${LIGHT} w-full`} disabled={busy || !upcoming.length} onClick={() => activate(false)}><Save size={18} /> Enregistrer sans notification ici (ordinateur…)</button>
      </>)}
      <button type="button" className={`${LIGHT} w-full`} disabled={!upcoming.length} onClick={() => downloadICS(sched.plan, upcoming)}><Download size={18} /> Télécharger pour l'agenda (.ics)</button>
      <p className="text-xs text-gray-500">L'agenda sert de copie de secours : selon l'application d'agenda, les alertes du fichier ne sont pas toujours reprises (Google Agenda les ignore souvent).</p>
    </section>

    <section className={card}>
      <h2 className="text-xl font-extrabold">Planning</h2>
      <p className="text-gray-600 mb-3">{moments.length} rappels{nights ? `, dont ${nights} la nuit 🌙` : ""}{upcoming.length < moments.length ? ` · ${upcoming.length} à venir` : ""}.</p>
      {warnings.map((w) => <p key={w} className="text-orange-600 font-bold mb-2">{w}</p>)}
      <ul className="mb-4 space-y-1 text-sm">
        {sched.plan.items.filter((i) => sched.periods?.[i.id]).map((i) => (
          <li key={i.id} className={`flex gap-2 items-baseline ${sched.periods[i.id].end < now ? "text-gray-400" : ""}`}>
            <span className="w-3 h-3 rounded-full shrink-0 self-center" style={{ background: i.color }} />
            <span><b>{i.name}</b> : du {fmtShort(sched.periods[i.id].start)} au {fmtShort(sched.periods[i.id].end)}{sched.periods[i.id].end < now ? " · terminé" : ""}</span>
          </li>
        ))}
      </ul>
      <Planning moments={showAll ? moments : moments.slice(0, 40)} />
      {moments.length > 40 && <button type="button" className="mt-3 text-sm font-bold text-[#0E7490]" onClick={() => setShowAll((v) => !v)}>{showAll ? "Réduire" : `Voir les ${moments.length} rappels`}</button>}
    </section>
    <Tips />
    {unsaved && (
      <div className="fixed bottom-0 inset-x-0 z-40 bg-amber-100 border-t-2 border-amber-300 shadow-lg">
        <div className="max-w-xl mx-auto px-4 py-3 flex items-center gap-2">
          <p className="flex-1 text-sm font-bold text-amber-900">{store?.active ? "Non enregistré" : "Traitement pas encore enregistré."}</p>
          {store?.active
            ? <>
              <button type="button" className="shrink-0 rounded-full border border-gray-300 bg-white px-3 py-2 text-sm font-bold" disabled={busy} onClick={cancelEdit}>Annuler</button>
              <button type="button" className="shrink-0 rounded-full bg-[#0E7490] text-white px-4 py-2 text-sm font-bold flex items-center gap-1 disabled:opacity-40" disabled={busy || !upcoming.length} onClick={() => activate(!!store.here)}><Save size={16} /> {busy ? "…" : "Enregistrer"}</button>
            </>
            : <button type="button" className="shrink-0 rounded-full bg-[#0E7490] text-white px-4 py-2 text-sm font-bold flex items-center gap-1 disabled:opacity-40" disabled={busy || !upcoming.length}
                onClick={() => activate(/Android|iPhone|iPad/.test(deviceLabel()))}><Save size={16} /> {busy ? "…" : "Enregistrer"}</button>}
        </div>
      </div>
    )}
  </>);
}

const fmtLeft = (ms) => { const m = Math.round(ms / MIN); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`; };

function Tips() {
  return (
    <details className={`${card} text-sm text-gray-700`}>
      <summary className="font-extrabold cursor-pointer">Pour ne rater aucun rappel</summary>
      <ul className="list-disc pl-5 mt-2 space-y-1">
        <li>Installez l'app sur l'écran d'accueil (menu ⋮ de Chrome → « Ajouter à l'écran d'accueil » ; sur iPhone : Partager → « Sur l'écran d'accueil », obligatoire pour les notifications).</li>
        <li>Modifier le traitement ne change que les prises à venir : les prises passées et leurs coches restent telles quelles.</li>
        <li>Les rappels viennent d'internet : le téléphone doit avoir du réseau (4G ou Wi-Fi). Sans réseau, ils arrivent au retour du réseau.</li>
        <li>Android : Paramètres → Applications → Chrome → Batterie → « Sans restriction », pour éviter les retards.</li>
        <li>En vibreur ou en silencieux, les notifications ne sonnent pas. La nuit, utilisez le « Mode chevet » : app ouverte, téléphone branché, c'est l'app qui sonne (volume multimédia), même en vibreur.</li>
        <li>Mode « Ne pas déranger » ou « Sommeil » : il coupe le son. Autorisez Chrome (ou l'app) dans ses exceptions si vous voulez être réveillé.</li>
        <li>Le son est celui des notifications du téléphone. Faites un essai sonore, téléphone verrouillé.</li>
        <li>Touchez la notification : l'app affiche le traitement à appliquer et le bouton « C'est fait ». Le bouton « ✓ Fait » de la notification note aussi la prise, sans ouvrir l'app, et évite la relance.</li>
      </ul>
    </details>
  );
}
