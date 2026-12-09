/*
 * Avis (retours d'atelier, formation, conférence…) — helpers PURS partagés
 * client + serveur : questionnaire, libellés, habillages, statistiques, liens,
 * messages et export CSV.
 *
 * Questionnaire (colonne form, jsonb) — normalizeForm() en donne toujours une
 * version complète :
 *   word     : atelier | formation | conference | … (accord des phrases)
 *   sat, rec, liked, improve : { on, label } — label vide = phrase par défaut
 *   custom   : jusqu'à 5 questions { id, type: rating | choice | yesno | text,
 *              label, options (choice), required }
 *   quote    : case « citation anonyme » (si une question texte est active)
 *   thanks   : { text, url, label } — message après l'envoi, lien facultatif
 */
export const MAX_TITLE_LEN = 120;
export const MAX_TEXT_LEN = 1000;
export const MAX_LABEL_LEN = 150;
export const MAX_CUSTOM = 5;
export const MAX_OPTIONS = 8;
export const KEEP_MONTHS = 12; // conservation après la dernière activité

export const isValidCode = (code) => /^\d{6}$/.test(String(code || ""));
export const formatCode = (code) => `${String(code).slice(0, 3)} ${String(code).slice(3)}`;
export const fmtPresenterCode = (c) => `${String(c).slice(0, 4)} ${String(c).slice(4)}`;

/* ── Type de session (accord des phrases) ──────────────────────── */
export const WORDS = {
  atelier: { label: "Atelier", the: "l'atelier", this: "cet atelier", our: "nos ateliers" },
  formation: { label: "Formation", the: "la formation", this: "cette formation", our: "nos formations" },
  conference: { label: "Conférence", the: "la conférence", this: "cette conférence", our: "nos conférences" },
  webinaire: { label: "Webinaire", the: "le webinaire", this: "ce webinaire", our: "nos webinaires" },
  seance: { label: "Séance", the: "la séance", this: "cette séance", our: "nos séances" },
  cours: { label: "Cours", the: "le cours", this: "ce cours", our: "nos cours" },
  reunion: { label: "Réunion", the: "la réunion", this: "cette réunion", our: "nos réunions" },
  evenement: { label: "Événement", the: "l'événement", this: "cet événement", our: "nos événements" },
};
export const wordOf = (form) => WORDS[form?.word] || WORDS.atelier;

/* ── Habillages : apps360 (défaut) ou marque choisie par le super-admin ── */
export const BRANDS = {
  apps360: {
    label: "apps360 (par défaut)", logo: null, footLogo: "/brand/apps360-logo.svg",
    vars: { "--av-accent": "#FF7A1A", "--av-accent-ink": "#14306B", "--av-mark": "#14C8B6", "--av-mark-ink": "#14306B", "--av-bar": "#14C8B6" },
  },
  perf360: {
    label: "Perf360", logo: "/brand/perf360/perf360-logo.png", footLogo: null,
    vars: { "--av-accent": "#5CB531", "--av-accent-ink": "#14306B", "--av-mark": "#2E8534", "--av-mark-ink": "#FFFFFF", "--av-bar": "#5CB531" },
  },
};
export const brandOf = (b) => BRANDS[b] || BRANDS.apps360;
export const normalizeBrand = (b) => (b && b !== "apps360" && BRANDS[b] ? b : null);

/* ── Questionnaire ─────────────────────────────────────────────── */
export const TYPES = {
  rating: "Note de 1 à 5",
  choice: "Choix unique",
  yesno: "Oui / Non",
  text: "Texte libre",
};

const str = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const httpUrl = (u) => {
  const s = String(u || "").trim().slice(0, 300);
  return /^https?:\/\/[^\s<>"]+\.[^\s<>"]+$/i.test(s) ? s : "";
};
export const newQuestionId = () => Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, "x").padEnd(8, "0");

function normCustom(c) {
  if (!c || typeof c !== "object" || !/^[a-z0-9]{4,12}$/.test(String(c.id || "")) || !TYPES[c.type]) return null;
  const q = { id: c.id, type: c.type, label: str(c.label, MAX_LABEL_LEN), required: !!c.required };
  if (c.type === "choice") {
    const seen = new Set();
    q.options = (Array.isArray(c.options) ? c.options : []).map((o) => str(o, 60)).filter((o) => o && !seen.has(o) && seen.add(o)).slice(0, MAX_OPTIONS);
  }
  return q;
}

export function normalizeForm(raw) {
  const f = raw && typeof raw === "object" ? raw : {};
  const q = (k) => ({ on: f[k]?.on !== false, label: str(f[k]?.label, MAX_LABEL_LEN) });
  const seen = new Set();
  return {
    word: WORDS[f.word] ? f.word : "atelier",
    sat: q("sat"), rec: q("rec"), liked: q("liked"), improve: q("improve"),
    custom: (Array.isArray(f.custom) ? f.custom : []).map(normCustom).filter((c) => c && !seen.has(c.id) && seen.add(c.id)).slice(0, MAX_CUSTOM),
    quote: f.quote !== false,
    thanks: { text: String(f.thanks?.text ?? "").replace(/\r\n?/g, "\n").trim().slice(0, 400), url: httpUrl(f.thanks?.url), label: str(f.thanks?.label, 60) },
  };
}
export const DEFAULT_FORM = normalizeForm({});

/* Erreur de saisie du questionnaire (null si tout va bien). */
export function formError(f) {
  const on = f.sat.on || f.rec.on || f.liked.on || f.improve.on || f.custom.length;
  if (!on) return "Gardez au moins une question.";
  for (const c of f.custom) {
    if (!c.label) return "Chaque question ajoutée doit avoir un intitulé.";
    if (c.type === "choice" && c.options.length < 2) return `« ${c.label} » : indiquez au moins deux choix.`;
  }
  return null;
}

/* Phrases par défaut (accordées au type de session). */
export function defaultLabel(key, form) {
  const w = wordOf(form);
  return {
    sat: `Dans l'ensemble, êtes-vous satisfait(e) de ${w.the} ?`,
    rec: `Recommanderiez-vous ${w.this} à un collègue ou à un proche ?`,
    liked: "Ce que vous avez préféré, ou ce que vous allez refaire",
    improve: "Ce qui pourrait être amélioré",
  }[key];
}
export const labelOf = (form, key) => form[key]?.label || defaultLabel(key, form);
export const hasText = (f) => f.liked.on || f.improve.on || f.custom.some((c) => c.type === "text");
export const thanksText = (f) => f.thanks.text || `Vos retours nous aident à améliorer ${wordOf(f).our}.`;

/* Questions texte (commentaires) : clé dans la réponse + intitulé. */
export function textQuestions(f) {
  return [
    ...(f.liked.on ? [{ key: "liked", label: labelOf(f, "liked"), icon: "👍" }] : []),
    ...(f.improve.on ? [{ key: "improve", label: labelOf(f, "improve"), icon: "💡" }] : []),
    ...f.custom.filter((c) => c.type === "text").map((c) => ({ key: c.id, custom: true, label: c.label, icon: "💬" })),
  ];
}
export const textOf = (r, t) => (t.custom ? r.answers?.[t.key] : r[t.key]) || "";

/* Échelle de satisfaction (1 à 5). */
export const FACES = [
  { v: 1, emoji: "😞", label: "Pas du tout satisfait" },
  { v: 2, emoji: "🙁", label: "Peu satisfait" },
  { v: 3, emoji: "😐", label: "Moyennement satisfait" },
  { v: 4, emoji: "🙂", label: "Satisfait" },
  { v: 5, emoji: "😀", label: "Très satisfait" },
];
export const faceOf = (avg) => FACES[Math.min(4, Math.max(0, Math.round(avg) - 1))];

export const cleanText = (s) => String(s ?? "").replace(/\r\n?/g, "\n").replace(/[^\S\n]+/g, " ").replace(/\n{3,}/g, "\n\n").trim().slice(0, MAX_TEXT_LEN);

/* Réponses aux questions ajoutées : validées d'après le questionnaire.
 * Renvoie { answers } ou { error }. */
export function cleanAnswers(form, raw) {
  const a = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const c of form.custom) {
    let v = a[c.id];
    if (c.type === "rating") v = Number.isInteger(v) && v >= 1 && v <= 5 ? v : null;
    else if (c.type === "choice") v = c.options.includes(v) ? v : null;
    else if (c.type === "yesno") v = typeof v === "boolean" ? v : null;
    else v = cleanText(v) || null;
    if (v == null) { if (c.required) return { error: `Merci de répondre à « ${c.label} ».` }; continue; }
    out[c.id] = v;
  }
  return { answers: out };
}

/* ── Statistiques (réponses { satisfaction, recommend, answers }) ── */
const avg1 = (sum, n) => (n ? Math.round((sum / n) * 10) / 10 : null);

export function statsOf(rows, form) {
  const dist = [0, 0, 0, 0, 0];
  let s = 0, sn = 0, r = 0, rn = 0, pro = 0, det = 0;
  for (const x of rows) {
    if (x.satisfaction != null) { dist[x.satisfaction - 1]++; s += x.satisfaction; sn++; }
    if (x.recommend != null) {
      r += x.recommend; rn++;
      if (x.recommend >= 9) pro++;
      else if (x.recommend <= 6) det++;
    }
  }
  const custom = {};
  for (const c of form?.custom || []) {
    const vals = rows.map((x) => x.answers?.[c.id]).filter((v) => v != null && v !== "");
    if (c.type === "rating") {
      const d = [0, 0, 0, 0, 0];
      vals.forEach((v) => { if (v >= 1 && v <= 5) d[v - 1]++; });
      custom[c.id] = { n: vals.length, avg: avg1(vals.reduce((t, v) => t + v, 0), vals.length), dist: d };
    } else if (c.type === "choice") {
      const counts = Object.fromEntries(c.options.map((o) => [o, 0]));
      vals.forEach((v) => { if (v in counts) counts[v]++; });
      custom[c.id] = { n: vals.length, counts };
    } else if (c.type === "yesno") {
      custom[c.id] = { n: vals.length, yes: vals.filter((v) => v === true).length };
    } else {
      custom[c.id] = { n: vals.length };
    }
  }
  return {
    count: rows.length,
    satN: sn, satisfaction: avg1(s, sn), dist,
    recN: rn, recommend: avg1(r, rn), nps: rn ? Math.round(((pro - det) / rn) * 100) : null,
    custom,
  };
}

/* Questionnaire commun à plusieurs sessions (bilan) : celui de la première,
 * plus les questions ajoutées des autres (même identifiant = même question,
 * ce qui est le cas des sessions dupliquées). */
export function mergeForms(forms) {
  if (!forms.length) return DEFAULT_FORM;
  const base = forms[0];
  const custom = [...base.custom];
  const ids = new Set(custom.map((c) => c.id));
  for (const f of forms.slice(1)) for (const c of f.custom) if (!ids.has(c.id)) { ids.add(c.id); custom.push(c); }
  const any = (k) => ({ ...base[k], on: forms.some((f) => f[k].on) });
  return { ...base, sat: any("sat"), rec: any("rec"), liked: any("liked"), improve: any("improve"), custom, quote: forms.some((f) => f.quote) };
}

export const fmtNum = (x) => (x == null ? "–" : String(x).replace(".", ","));
export const pct = (n, d) => (d ? Math.round((n / d) * 100) : 0);

/* ── Liens et messages ─────────────────────────────────────────── */
export const guestLink = (o, code) => `${o}/avis/${code}`;
export const viewLink = (o, code) => `${o}/avis/${code}/presenter?affichage`;
export const presenterLink = (o, s) => `${o}/avis/${s.code}/presenter#p=${s.presenterCode}`;
export const bilanLink = (o, codes, superMode = false) => `${o}/avis/bilan?codes=${codes.join(",")}${superMode ? "&super" : ""}`;

export function avisMessage(kind, o, s) {
  const subject = `Avis « ${s.title} »`.slice(0, 150);
  if (kind === "guest")
    return {
      subject,
      text: [
        `⭐ « ${s.title} » : votre avis compte !`,
        `Répondez ici (moins d'une minute, anonyme) 👉 ${guestLink(o, s.code)}`,
        `(ou code ${formatCode(s.code)} sur ${o.replace(/^https?:\/\//, "")}/avis)`,
      ].join("\n"),
    };
  if (kind === "view")
    return { subject, text: [`⭐ Avis « ${s.title} » : écran d'affichage`, "", `👉 ${viewLink(o, s.code)}`].join("\n") };
  return {
    subject,
    text: [
      `⭐ Avis « ${s.title} » : votre questionnaire est prêt à recevoir les réponses !`,
      "",
      `👉 ${presenterLink(o, s)}`,
      `🔑 Code organisateur, si un autre appareil le demande : ${fmtPresenterCode(s.presenterCode)}`,
      "",
      "Tout le reste est sur la page : QR code et lien pour les participants, questions (⚙️), résultats en direct, commentaires, export et bilan.",
      "",
      "Gardez ce message pour vous : il donne accès aux réponses.",
    ].join("\n"),
  };
}

/* ── Export CSV (Excel : séparateur « ; » + BOM UTF-8) ─────────────
 * items : [{ session: { title, code }, form, responses }] (une ou plusieurs sessions). */
export function toCsv(items) {
  const form = mergeForms(items.map((i) => i.form));
  const cell = (v) => {
    const s = String(v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const date = (iso) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
  const yn = (v) => (v === true ? "oui" : v === false ? "non" : "");
  const cols = [
    ["Date", (r, s) => date(r.createdAt)],
    ["Titre", (r, s) => s.title],
    ["Code", (r, s) => formatCode(s.code)],
    ...(form.sat.on ? [["Satisfaction (/5)", (r) => r.satisfaction]] : []),
    ...(form.rec.on ? [["Recommandation (/10)", (r) => r.recommend]] : []),
    ...(form.liked.on ? [[labelOf(form, "liked"), (r) => r.liked]] : []),
    ...(form.improve.on ? [[labelOf(form, "improve"), (r) => r.improve]] : []),
    ...form.custom.map((c) => [
      `${c.label}${c.type === "rating" ? " (/5)" : ""}`,
      (r) => (c.type === "yesno" ? yn(r.answers?.[c.id]) : r.answers?.[c.id]),
    ]),
    ...(hasText(form) && form.quote ? [["Citation anonyme acceptée", (r) => (r.quoteOk ? "oui" : "non")]] : []),
  ];
  const rows = [cols.map((c) => c[0])];
  for (const it of items) for (const r of it.responses) rows.push(cols.map((c) => c[1](r, it.session)));
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}

/* Téléchargement d'un CSV (navigateur). */
export function downloadCsv(name, text) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/csv;charset=utf-8" }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
