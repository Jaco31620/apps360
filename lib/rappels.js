/*
 * Rappels (/rappels) — modèle et calcul du planning (client, serveur et tests).
 *
 * Un traitement = des produits (collyres, comprimés…) pris soit « toutes les X »
 * (rythme de jour, et rythme de nuit ou rien la nuit), soit à heures fixes.
 * Les heures sont calculées dans le fuseau de l'appareil (Date locale), puis
 * envoyées au serveur en instants absolus.
 *
 * Écarts minimums : par paire de produits (`spacing` : [{ a, b, min }]), par
 * exemple 15 min entre deux collyres, rien entre un collyre et un comprimé.
 * L'ordre des produits fait la priorité : le premier garde ses heures, les
 * suivants sont décalés (plus tard) jusqu'à respecter leurs écarts.
 */
export const MIN = 60 * 1000;
export const MAX_ITEMS = 8;
export const MAX_DAYS = 92;
export const MAX_VERSIONS = 20;
export const MAX_PHASES = 6; // étapes d'un produit (schéma dégressif)
export const MAX_TIMES = 24; // heures fixes par jour
export const MAX_MOMENTS = 4000;

export const EVERY = [15, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440];
export const NIGHT_EVERY = [0, 60, 90, 120, 180, 240, 360];
export const SPACES = [0, 60, 90, 120, 180, 240, 360, 480]; // 0 : automatique
export const GAPS = [0, 5, 10, 15, 20, 30, 45, 60];
export const SPACING = [5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 240]; // écarts possibles entre deux produits
const pairKey = (a, b) => (a < b ? `${a}|${b}` : `${b}|${a}`);
/* Écart (minutes) entre deux produits, 0 si aucun. */
export function spacingOf(plan, a, b) {
  const s = (plan.spacing || []).find((x) => pairKey(x.a, x.b) === pairKey(a, b));
  return s ? s.min : 0;
}
/* Fixe (min > 0) ou retire (0) l'écart entre deux produits. */
export function setSpacing(spacing, a, b, min) {
  const rest = (spacing || []).filter((x) => pairKey(x.a, x.b) !== pairKey(a, b));
  return min > 0 ? [...rest, { a, b, min }] : rest;
}
export const RELANCES = [0, 5, 10, 15, 30];
export const COLORS = ["#2563EB", "#DB2777", "#059669", "#D97706", "#7C3AED", "#0891B2", "#DC2626", "#4B5563"];

export const fmtEvery = (m) => (m === 0 ? "pas la nuit" : m < 60 ? `${m} min` : m % 60 ? `${Math.floor(m / 60)} h ${m % 60}` : m === 1440 ? "24 h" : `${m / 60} h`);

const pad = (n) => String(n).padStart(2, "0");
/* Date locale → « AAAA-MM-JJTHH:MM » (valeur des champs date + heure). */
export const toLocalInput = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
export const parseLocal = (s) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(String(s || ""));
  return m ? new Date(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]).getTime() : NaN;
};
const hm = (s) => { const m = /^(\d{1,2}):(\d{2})$/.exec(String(s || "")); return m && +m[1] < 24 && +m[2] < 60 ? +m[1] * 60 + +m[2] : null; };
const minuteOfDay = (t) => { const d = new Date(t); return d.getHours() * 60 + d.getMinutes(); };
/* instant du jour de `t` à `min` minutes après minuit (heure locale) */
const atMinute = (t, min) => { const d = new Date(t); d.setHours(Math.floor(min / 60), min % 60, 0, 0); return d.getTime(); };
export const fmtTime = (t) => { const d = new Date(t); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
export const dayKey = (t) => { const d = new Date(t); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

let seq = 0;
export const newId = () => `p${Date.now().toString(36)}${(seq++).toString(36)}`;

/* Prochaine demi-heure (début proposé par défaut). */
export function nextHalfHour(now = Date.now()) {
  const d = new Date(now);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return toLocalInput(d);
}
/* Fin d'une période : `dur` = heures, ou "1m" (même jour du mois suivant). */
/* Durée : nombre d'heures, ou « Nm » pour N mois (calendaires). */
export function addDuration(start, dur) {
  const t = parseLocal(start);
  if (!Number.isFinite(t)) return start;
  const d = new Date(t);
  const months = /^(\d+)m$/.exec(String(dur));
  if (months) d.setMonth(d.getMonth() + Number(months[1]));
  else d.setTime(t + Number(dur) * 60 * MIN);
  return toLocalInput(d);
}

/* Dose en deux parties : quantité (fractions comprises) et forme (gouttes, comprimés…), ou texte libre. */
export const DOSE_QTYS = ["¼", "½", "¾", "1", "1½", "2", "3", "4", "5"];
export const DOSE_UNITS = [
  ["goutte", "gouttes"], ["comprimé", "comprimés"], ["gélule", "gélules"], ["sachet", "sachets"],
  ["application", "applications"], ["pulvérisation", "pulvérisations"], ["inhalation", "inhalations"],
  ["ml", "ml"], ["cuillère", "cuillères"], ["unité", "unités"], ["patch", "patchs"], ["suppositoire", "suppositoires"],
];
const FRAC = { "¼": 0.25, "½": 0.5, "¾": 0.75 };
export function qtyValue(q) {
  const s = String(q || "").trim().replace(",", ".");
  if (!s) return NaN;
  const m = /^(\d*)\s*([¼½¾])$/.exec(s);
  if (m) return (m[1] ? Number(m[1]) : 0) + FRAC[m[2]];
  const f = /^(\d+)\/(\d+)$/.exec(s);
  if (f) return Number(f[1]) / Number(f[2]);
  return /^\d+(\.\d+)?$/.test(s) ? Number(s) : NaN;
}
/* « ½ comprimé », « 2 gouttes » : pluriel à partir de 2 (règle française), forme libre telle quelle. */
export function formatDose(qty, unit) {
  const q = String(qty || "").trim(), u = String(unit || "").trim();
  const known = DOSE_UNITS.find(([one]) => one === u);
  const word = known ? (qtyValue(q) >= 2 ? known[1] : known[0]) : u;
  return [q, word].filter(Boolean).join(" ");
}
/* Ancienne dose en texte → { qty, unit } (forme connue ramenée au singulier). */
export function parseDose(dose) {
  const s = String(dose || "").trim();
  const m = /^(\S+)\s+(.+)$/.exec(s);
  if (m && Number.isFinite(qtyValue(m[1]))) {
    const u = m[2].toLowerCase();
    const known = DOSE_UNITS.find(([one, many]) => one === u || many === u);
    return { qty: m[1], unit: known ? known[0] : m[2] };
  }
  return { qty: "", unit: s };
}
export const DURATIONS = [[48, "48 h"], ["7d", "7 j"], ["14d", "14 j"], ["1m", "1 mois"]];

export function newItem(i = 0, start = nextHalfHour()) {
  return {
    id: newId(), name: `Produit ${i + 1}`, dose: "1 goutte", doseQty: "1", doseUnit: "goutte", kind: "every", day: 60, night: 0, times: ["08:00", "12:00", "16:00", "20:00"],
    color: COLORS[i % COLORS.length], start, end: addDuration(start, 48),
    firstDay: new Date(parseLocal(start)).getHours() < 12, // commencé l'après-midi ou le soir : 1er jour non compté
  };
}
/* Copie d'un produit qui démarre à sa fin, même durée (traitement dégressif). */
export function duplicateItem(item, i) {
  const d = parseLocal(item.end) - parseLocal(item.start);
  const start = item.end;
  return { ...item, id: newId(), name: item.name, color: COLORS[i % COLORS.length], start, end: toLocalInput(new Date(parseLocal(start) + (d > 0 ? d : 48 * 60 * MIN))) };
}

/* Heures fixes réparties sur la journée (n fois par jour), arrondies au quart d'heure. */
export function spreadTimes(n, from = "08:00", to = "20:00") {
  const a = hm(from) ?? 480;
  let b = hm(to) ?? 1200;
  if (b <= a) b += 1440; // journée qui passe minuit
  n = Math.max(1, Math.min(MAX_TIMES, Math.round(n) || 1));
  if (n === 1) return [from];
  const step = (b - a) / (n - 1);
  const r = step >= 60 ? 15 : 5; // au quart d'heure, aux 5 min si les prises sont rapprochées
  const out = [];
  for (let i = 0; i < n; i++) {
    const m = (Math.round((a + step * i) / r) * r) % 1440;
    out.push(`${pad(Math.floor(m / 60))}:${pad(m % 60)}`);
  }
  return [...new Set(out)].sort();
}

export function defaultPlan(now = Date.now()) {
  return {
    name: "Mon traitement",
    dayFrom: "07:00",
    dayTo: "22:00",
    gap: 15,
    alerts: { day: "sound", night: "sound" },
    relance: 10,
    items: [newItem(0, nextHalfHour(now))],
  };
}

/* L'exemple de départ : 3 collyres, 48 h. */
export function examplePlan(now = Date.now()) {
  const p = defaultPlan(now);
  const it = (i, patch) => ({ ...newItem(i, nextHalfHour(now)), ...patch });
  return {
    ...p,
    name: "Collyres",
    items: [
      it(0, { name: "Collyre 1", dose: "1 goutte", kind: "every", day: 60, night: 120 }),
      it(1, { name: "Collyre 2", dose: "1 goutte", kind: "every", day: 60, night: 120 }),
      it(2, { name: "Collyre 3", dose: "1 goutte", kind: "times", times: ["08:00", "12:00", "16:00", "20:00"] }),
    ],
  };
}

const clean = (s, n) => String(s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, n);
const pick = (v, list, d) => (list.includes(+v) ? +v : d);

export function normalizePlan(p) {
  const base = defaultPlan();
  p = p && typeof p === "object" ? p : {};
  const dayFrom = hm(p.dayFrom) !== null ? p.dayFrom : base.dayFrom;
  // ancienne forme : une seule période pour tout le traitement
  const oldStart = Number.isFinite(parseLocal(p.start)) ? p.start : null;
  const oldEnd = Number.isFinite(parseLocal(p.end)) ? p.end : null;
  const items = (Array.isArray(p.items) ? p.items : []).slice(0, MAX_ITEMS).map((x, i) => {
    const d = newItem(i, oldStart || nextHalfHour());
    const start = Number.isFinite(parseLocal(x?.start)) ? x.start : d.start;
    const end = Number.isFinite(parseLocal(x?.end)) ? x.end : (!x?.start && oldEnd) || addDuration(start, 48);
    const normTimes = (ts) => [...new Set((Array.isArray(ts) ? ts : []).map((t) => hm(t)).filter((t) => t !== null)
      .sort((a, b) => a - b).map((m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`))].slice(0, MAX_TIMES);
    // étapes (ancienne forme : une seule, avec les champs du produit)
    const phases = normPhases(x, start, end, normTimes, dayFrom);
    const p0 = phases[0];
    return {
      id: clean(x?.id, 40) || d.id,
      name: clean(x?.name, 40) || d.name,
      // dose de la première étape (affichages simples)
      doseQty: p0.doseQty, doseUnit: p0.doseUnit, dose: p0.dose,
      // première étape recopiée au niveau du produit (affichages simples, anciens appareils)
      kind: p0.kind, day: p0.day, night: p0.night, space: p0.space, times: p0.times,
      phases,
      color: /^#[0-9a-f]{6}$/i.test(x?.color || "") ? x.color : d.color,
      start,
      firstDay: x?.firstDay !== false, // le jour du début compte (case « y compris le jour du début »)
      end: phasesEnd(start, phases, dayFrom, x?.firstDay !== false), // fin = somme des durées des étapes
    };
  });
  return {
    name: clean(p.name, 60) || base.name,
    dayFrom: hm(p.dayFrom) !== null ? p.dayFrom : base.dayFrom,
    dayTo: hm(p.dayTo) !== null ? p.dayTo : base.dayTo,
    spacing: (() => {
      const ids = new Set(items.map((x) => x.id));
      // ancienne forme : un écart unique entre tous les produits
      if (!Array.isArray(p.spacing)) {
        const g = pick(p.gap, GAPS, 15), out = [];
        if (g) for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) out.push({ a: items[i].id, b: items[j].id, min: g });
        return out;
      }
      const seen = new Map();
      for (const x of p.spacing) {
        if (!x || !ids.has(x.a) || !ids.has(x.b) || x.a === x.b || !SPACING.includes(x.min)) continue;
        seen.set(pairKey(x.a, x.b), { a: x.a, b: x.b, min: x.min });
      }
      return [...seen.values()];
    })(),
    alerts: {
      day: p.alerts?.day === "silent" ? "silent" : "sound",
      night: p.alerts?.night === "silent" ? "silent" : "sound",
    },
    relance: pick(p.relance, RELANCES, 10),
    items: items.length ? items : base.items,
    // réglages précédents, valables jusqu'à `until` : une modification ne réécrit pas les prises passées
    versions: (Array.isArray(p.versions) ? p.versions : [])
      .filter((v) => Number.isFinite(v?.until) && v.plan && typeof v.plan === "object")
      .sort((a, b) => a.until - b.until).slice(-MAX_VERSIONS)
      .map((v) => ({ until: v.until, plan: normalizePlan({ ...v.plan, versions: [] }) })),
  };
}

/* Nuit = hors de [dayFrom, dayTo[ (la plage peut passer minuit). */
export function isNight(t, plan) {
  const m = minuteOfDay(t), a = hm(plan.dayFrom), b = hm(plan.dayTo);
  if (a === b) return false;
  return a < b ? m < a || m >= b : m < a && m >= b;
}
/* prochain début de journée strictement après t */
function nextDayStart(t, plan) {
  const a = hm(plan.dayFrom);
  let s = atMinute(t, a);
  if (s <= t) { const d = new Date(t); d.setDate(d.getDate() + 1); s = atMinute(d.getTime(), a); }
  return s;
}

/*
 * Heures fixes : écart minimum entre la première prise et l'heure fixe suivante.
 * Automatique : la moitié du plus petit intervalle entre deux heures fixes
 * (au quart d'heure, 30 min au moins) ; 4 prises de 8 h à 20 h → 2 h.
 */
export function minSpace(item) {
  if (item.space) return item.space;
  const mins = item.times.map(hm).filter((m) => m !== null).sort((a, b) => a - b);
  if (!mins.length) return 0;
  let gap = 1440 - mins[mins.length - 1] + mins[0];
  for (let i = 1; i < mins.length; i++) gap = Math.min(gap, mins[i] - mins[i - 1]);
  return Math.max(30, Math.floor(gap / 2 / 15) * 15);
}

/* Heures prévues d'un produit, avant l'écart entre produits. */
/*
 * Étapes d'un produit : rythmes successifs (6 fois par jour pendant 3 jours, puis 4…).
 * Chaque étape a une durée en heures ; la dernière peut n'en avoir pas (« jusqu'à la fin »).
 */
export const phasesOf = (item) => (Array.isArray(item.phases) && item.phases.length ? item.phases : [item]);
/* Durée valide : nombre d'heures, ou « Nm » (N mois calendaires). */
/*
 * Durée d'une étape : nombre d'heures (exact), ou « Nd » jours, « Nw » semaines, « Nm » mois,
 * comptés en jours pleins : le jour du début compte comme 1er jour, et l'étape suivante
 * commence le matin (au début de journée) du jour d'après.
 */
export function okDur(d) {
  if (typeof d === "number") return Number.isInteger(d) && d >= 1 && d <= 400 * 24;
  const m = /^(\d+)([dwm])$/.exec(String(d));
  if (!m) return false;
  const n = Number(m[1]);
  return n >= 1 && n <= { d: 400, w: 60, m: 12 }[m[2]];
}
export function stepEnd(s, dur, dayFrom = "07:00", skipFirst = false) {
  if (typeof dur === "number") return s + dur * 60 * MIN;
  const m = /^(\d+)([dwm])$/.exec(String(dur));
  if (!m) return s + 72 * 60 * MIN;
  const d = new Date(s);
  if (skipFirst) d.setDate(d.getDate() + 1); // jour du début non compté (commencé l'après-midi ou le soir)
  if (m[2] === "m") d.setMonth(d.getMonth() + Number(m[1]));
  else d.setDate(d.getDate() + Number(m[1]) * (m[2] === "w" ? 7 : 1));
  return atMinute(d.getTime(), hm(dayFrom) ?? 420);
}
/* Fin d'un produit : début + durée de chaque étape. */
export function phasesEnd(start, phases, dayFrom = "07:00", firstDay = true) {
  let s = parseLocal(start);
  phases.forEach((ph, k) => { s = stepEnd(s, ph.dur, dayFrom, k === 0 && !firstDay); });
  return toLocalInput(new Date(s));
}
/*
 * Étapes normalisées d'un produit : chacune a une durée. Ancienne forme (une étape sans
 * durée, ou dernière « jusqu'à la fin ») : la durée manquante est tirée de la fin du produit.
 */
export function normPhases(x, start, end, normTimes = (t) => t || [], dayFrom = "07:00") {
  const raw = Array.isArray(x?.phases) && x.phases.length ? x.phases.slice(0, MAX_PHASES) : [x || {}];
  const itemDose = x && ("doseQty" in x || "doseUnit" in x) ? { qty: clean(x.doseQty, 10), unit: clean(x.doseUnit, 30) } : parseDose(clean(x?.dose, 40));
  const phases = raw.map((ph) => {
    const n = typeof ph?.dur === "string" ? ph.dur : Math.round(Number(ph?.dur));
    const own = ph && ("doseQty" in ph || "doseUnit" in ph);
    const dq = own ? clean(ph.doseQty, 10) : itemDose.qty, du = own ? clean(ph.doseUnit, 30) : itemDose.unit;
    return {
      doseQty: dq, doseUnit: du, dose: formatDose(dq, du).slice(0, 40), // la posologie peut changer d'une étape à l'autre
      kind: ph?.kind === "times" ? "times" : "every",
      day: pick(ph?.day, EVERY, 60),
      night: pick(ph?.night, NIGHT_EVERY, 0),
      space: pick(ph?.space, SPACES, 0),
      times: normTimes(ph?.times),
      dur: okDur(n) ? n : null,
    };
  });
  for (let k = 0; k < phases.length; k++) {
    if (phases[k].dur) continue;
    if (k < phases.length - 1) { phases[k].dur = 72; continue; }
    const s = parseLocal(phasesEnd(start, phases.slice(0, k), dayFrom, x?.firstDay !== false));
    const h = Math.round((parseLocal(end) - s) / (60 * MIN));
    phases[k].dur = h >= 1 && h <= 400 * 24 ? h : 48;
  }
  return phases;
}
/* Début et fin de chaque étape d'un produit. */
export function phaseBounds(item, start = parseLocal(item.start), end = parseLocal(item.end), dayFrom = "07:00") {
  const ph = phasesOf(item), out = [];
  let s = start;
  for (let k = 0; k < ph.length && s < end; k++) {
    const last = k === ph.length - 1;
    const e = last ? end : Math.min(end, stepEnd(s, ph[k].dur || 72, dayFrom, k === 0 && item.firstDay === false));
    // fin en heures exactes : prise de fin incluse ; en jours : l'étape s'arrête au matin du jour d'après
    out.push({ phase: ph[k], index: k, start: s, end: e, final: last || e >= end, incl: typeof ph[k].dur !== "string" });
    s = e;
  }
  return out;
}

/* Prise suivante, rythme « toutes les… » (jour / nuit), calée sur la grille partant de `anchor`. */
function nextEvery(t, ph, plan, anchor) {
  const dayStep = ph.day * MIN, nightStep = ph.night * MIN;
  if (isNight(t, plan) && !nightStep) return nextDayStart(t, plan);
  if (isNight(t, plan)) {
    const next = t + nightStep;
    const ds = nextDayStart(t, plan);
    // la nuit se termine avant : on reprend le rythme de jour, calé sur la grille de départ,
    // sans jamais revenir avant un intervalle de jour
    return next > ds ? Math.max(t + dayStep, anchor + Math.ceil((ds - anchor) / dayStep) * dayStep) : next;
  }
  const next = t + dayStep;
  return isNight(next, plan) && !nightStep ? nextDayStart(next, plan) : next;
}

/*
 * Heures d'une étape entre s et e. Première étape (prev = null) : première prise à l'heure
 * de début. Étapes suivantes : le rythme continue après la dernière prise (prev), sans prise
 * forcée à la bascule.
 */
function stepTimes(ph, plan, s, e, prev, final, room, incl = true) {
  const out = [];
  const inRange = (t) => (final && incl ? t <= e : t < e);
  if (ph.kind === "times") {
    const mins = (ph.times || []).map(hm).filter((m) => m !== null).sort((a, b) => a - b);
    if (!mins.length) return out;
    const space = minSpace(ph) * MIN;
    let from;
    if (prev === null) { out.push(s); from = s + space; } else from = Math.max(s, prev + space);
    const d = new Date(s); d.setHours(0, 0, 0, 0);
    for (let day = d.getTime(); day <= e && out.length < room; ) {
      for (const m of mins) { const t = atMinute(day, m); if (t >= from && inRange(t)) out.push(t); }
      const n = new Date(day); n.setDate(n.getDate() + 1); day = n.getTime();
    }
    return out;
  }
  let t, anchor;
  if (prev === null) { t = s; anchor = s; } // première prise à l'heure de début, même la nuit
  else { anchor = prev; t = nextEvery(prev, ph, plan, anchor); while (t < s) t = nextEvery(t, ph, plan, anchor); }
  while (inRange(t) && out.length < room) { out.push(t); t = nextEvery(t, ph, plan, anchor); }
  return out;
}

/* Heures prévues d'un produit (toutes ses étapes), avant l'écart entre produits. */
export function itemTimes(item, plan, start, end) {
  const out = [];
  let prev = null;
  for (const b of phaseBounds(item, start, end, plan.dayFrom)) {
    const ts = stepTimes(b.phase, plan, b.start, b.end, prev, b.final, MAX_MOMENTS - out.length, b.incl);
    out.push(...ts);
    if (out.length) prev = out[out.length - 1];
    if (out.length >= MAX_MOMENTS) break;
  }
  return out;
}

/*
 * Planning complet : liste triée de « moments » { at, night, items:[{id,name,dose,color,shift}] }.
 * `warnings` : décalages importants, limites atteintes.
 */
export function buildSchedule(rawPlan) {
  const plan = normalizePlan(rawPlan);
  const cur = scheduleOf(plan);
  if (!plan.versions.length) return cur;
  // prises passées : chacune selon le réglage en vigueur à ce moment-là
  const moments = [];
  let from = -Infinity;
  for (const v of plan.versions) {
    for (const m of scheduleOf(v.plan).moments) if (m.at >= from && m.at < v.until) moments.push(m);
    from = Math.max(from, v.until);
  }
  for (const m of cur.moments) if (m.at >= from) moments.push(m);
  return { ...cur, moments };
}

/* Ajoute le réglage enregistré jusqu'ici aux versions passées (au moment `at`). */
export function withHistory(next, prev, at = Date.now()) {
  const n = normalizePlan(next), p = normalizePlan(prev);
  const same = (x) => JSON.stringify({ ...x, versions: [] });
  if (same(n) === same(p)) return { ...n, versions: p.versions }; // rien de changé
  if (!scheduleOf(p).moments.some((m) => m.at < at)) return n; // rien de passé à garder
  const { versions, ...old } = p;
  return { ...n, versions: [...versions, { until: at, plan: old }].slice(-MAX_VERSIONS) };
}

function scheduleOf(plan) {
  const warnings = [];
  // écarts par produit : id → Map(autre id → ms)
  const gaps = new Map();
  for (const x of plan.spacing || []) {
    for (const [u, v] of [[x.a, x.b], [x.b, x.a]]) {
      if (!gaps.has(u)) gaps.set(u, new Map());
      gaps.get(u).set(v, x.min * MIN);
    }
  }
  const placed = []; // { t, id }
  const doses = [];
  const periods = {};
  for (const item of plan.items) {
    const start = parseLocal(item.start), end = parseLocal(item.end);
    if (!(end > start)) { warnings.push(`${item.name} : la fin doit être après le début.`); continue; }
    const limit = Math.min(end, start + MAX_DAYS * 24 * 60 * MIN);
    if (limit < end) warnings.push(`${item.name} : planning limité à 3 mois.`);
    periods[item.id] = { start, end: limit, count: 0 };
    let maxShift = 0;
    const mine = gaps.get(item.id);
    const reach = mine ? Math.max(...mine.values()) : 0;
    const bounds = phaseBounds(item, start, limit, plan.dayFrom);
    const doseAt = (t) => (bounds.find((b) => t >= b.start && (t < b.end || b.final)) || bounds[0])?.phase.dose;
    for (const t0 of itemTimes(item, plan, start, limit)) {
      let t = t0;
      // décalé après la prise trop proche, jusqu'à respecter tous ses écarts
      for (let k = 0; reach && k < 40; k++) {
        let next = null;
        for (let j = lowerBound(placed, t - reach + 1); j < placed.length && placed[j].t < t + reach; j++) {
          const g = mine.get(placed[j].id);
          if (g && placed[j].t > t - g && placed[j].t < t + g) next = Math.max(next ?? 0, placed[j].t + g);
        }
        if (next === null) break;
        t = next;
      }
      maxShift = Math.max(maxShift, t - t0);
      placed.splice(lowerBound(placed, t), 0, { t, id: item.id });
      periods[item.id].count++;
      doses.push({ t, item, dose: doseAt(t0), shift: Math.round((t - t0) / MIN) });
    }
    if (maxShift >= 60 * MIN) warnings.push(`${item.name} : certaines prises sont décalées d'1 h ou plus pour respecter le délai entre produits.`);
  }
  doses.sort((a, b) => a.t - b.t);
  const moments = [];
  for (const d of doses) {
    const last = moments[moments.length - 1];
    const entry = { id: d.item.id, name: d.item.name, dose: d.dose ?? d.item.dose, color: d.item.color, shift: d.shift };
    if (last && last.at === d.t) last.items.push(entry);
    else moments.push({ at: d.t, night: isNight(d.t, plan), items: [entry] });
  }
  if (moments.length > MAX_MOMENTS) { moments.length = MAX_MOMENTS; warnings.push(`Planning limité à ${MAX_MOMENTS} rappels.`); }
  return { plan, moments, warnings, periods };
}

/* premier indice de `arr` (trié par t) dont t >= x */
function lowerBound(arr, x) {
  let lo = 0, hi = arr.length;
  while (lo < hi) { const m = (lo + hi) >> 1; if (arr[m].t < x) lo = m + 1; else hi = m; }
  return lo;
}

/*
 * Texte de la notification d'un moment : sobre (sans émoji ni formule d'appel),
 * sinon le filtre anti-spam de Chrome Android peut la masquer.
 */
export function momentText(m, planName = "") {
  const who = planName ? `${planName} · ` : ""; // plusieurs traitements sur un appareil : on sait lequel
  if (m.items.length === 1) {
    const i = m.items[0];
    return { title: i.dose ? `${i.name} – ${i.dose}` : i.name, body: `${who}Prise de ${fmtTime(m.at)}` };
  }
  return {
    title: m.items.map((i) => i.name).join(" + "),
    body: `${who}Prise de ${fmtTime(m.at)} : ${m.items.map((i) => (i.dose ? `${i.name} ${i.dose}` : i.name)).join(", ")}`,
  };
}
export const momentSilent = (m, plan) => (m.night ? plan.alerts.night : plan.alerts.day) === "silent";

/* Fichier agenda (.ics) : un événement de 5 min par moment, alerte à l'heure. */
export function toICS(plan, moments, uid = "rappels") {
  const z = (t) => new Date(t).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
  const esc = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
  const stamp = z(Date.now());
  const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//apps360//Rappels//FR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH", `X-WR-CALNAME:${esc(plan.name)}`];
  moments.forEach((m, i) => {
    const { title, body } = momentText(m);
    lines.push("BEGIN:VEVENT", `UID:${uid}-${m.at}-${i}@apps360.fr`, `DTSTAMP:${stamp}`, `DTSTART:${z(m.at)}`, `DTEND:${z(m.at + 5 * MIN)}`,
      `SUMMARY:${esc(title)}`, `DESCRIPTION:${esc(body)}`, "TRANSP:TRANSPARENT",
      "BEGIN:VALARM", "ACTION:DISPLAY", `DESCRIPTION:${esc(title)}`, "TRIGGER:PT0M", "END:VALARM", "END:VEVENT");
  });
  lines.push("END:VCALENDAR");
  return lines.map(fold).join("\r\n") + "\r\n";
}
/* lignes de 75 octets au plus (RFC 5545), sans couper un caractère */
function fold(line) {
  const out = [];
  let cur = "", size = 0;
  for (const ch of line) {
    const b = new TextEncoder().encode(ch).length;
    if (size + b > (out.length ? 74 : 75)) { out.push(cur); cur = ""; size = 0; }
    cur += ch; size += b;
  }
  out.push(cur);
  return out.join("\r\n ");
}
