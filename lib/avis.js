/*
 * Avis (retours d'atelier, charte Perf360) — helpers PURS partagés client +
 * serveur : limites, libellés, statistiques, liens et messages.
 */
export const MAX_TITLE_LEN = 120;
export const MAX_TEXT_LEN = 1000;
export const KEEP_MONTHS = 12; // conservation après la dernière activité

export const isValidCode = (code) => /^\d{6}$/.test(String(code || ""));
export const formatCode = (code) => `${String(code).slice(0, 3)} ${String(code).slice(3)}`;
export const fmtPresenterCode = (c) => `${String(c).slice(0, 4)} ${String(c).slice(4)}`;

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

/* Statistiques à partir des réponses { satisfaction, recommend }. */
export function statsOf(rows) {
  const n = rows.length;
  const dist = [0, 0, 0, 0, 0];
  let s = 0, r = 0, pro = 0, det = 0;
  for (const x of rows) {
    dist[x.satisfaction - 1]++;
    s += x.satisfaction;
    r += x.recommend;
    if (x.recommend >= 9) pro++;
    else if (x.recommend <= 6) det++;
  }
  return {
    count: n,
    satisfaction: n ? Math.round((s / n) * 10) / 10 : null,
    recommend: n ? Math.round((r / n) * 10) / 10 : null,
    dist,
    nps: n ? Math.round(((pro - det) / n) * 100) : null,
  };
}

export const fmtNum = (x) => (x == null ? "–" : String(x).replace(".", ","));

/* Liens. */
export const guestLink = (o, code) => `${o}/avis/${code}`;
export const viewLink = (o, code) => `${o}/avis/${code}/presenter?affichage`;
export const presenterLink = (o, s) => `${o}/avis/${s.code}/presenter#p=${s.presenterCode}`;

/* Messages à envoyer (super-admin) : organisateur, participants, écran. */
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
      `⭐ Avis « ${s.title} » : vos retours d'atelier sont prêts à recevoir les réponses !`,
      "",
      `👉 ${presenterLink(o, s)}`,
      `🔑 Code organisateur, si un autre appareil le demande : ${fmtPresenterCode(s.presenterCode)}`,
      "",
      "Tout le reste est sur la page : QR code et lien pour les participants, résultats en direct, commentaires, export, réglages (⚙️).",
      "",
      "Gardez ce message pour vous : il donne accès aux réponses.",
    ].join("\n"),
  };
}

/* Export CSV (Excel : séparateur « ; » + BOM UTF-8). */
export function toCsv(session, responses) {
  const cell = (v) => {
    const s = String(v ?? "");
    return /[;"\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const date = (iso) => new Date(iso).toLocaleString("fr-FR", { timeZone: "Europe/Paris" });
  const rows = [
    ["Date", "Atelier", "Code", "Satisfaction (1-5)", "Recommandation (0-10)", "Ce que vous avez préféré", "Ce qui pourrait être amélioré", "Citation anonyme acceptée"],
    ...responses.map((r) => [date(r.createdAt), session.title, formatCode(session.code), r.satisfaction, r.recommend, r.liked, r.improve, r.quoteOk ? "oui" : "non"]),
  ];
  return "﻿" + rows.map((r) => r.map(cell).join(";")).join("\r\n");
}
