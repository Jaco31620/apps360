import { describe, it, expect } from "vitest";
import { buildSchedule, examplePlan, fmtTime, itemTimes, normalizePlan, spreadTimes, toICS, isNight, parseLocal, withHistory, phaseBounds } from "@/lib/rappels";

const plan = ({ start = "2026-11-29T16:00", end = "2026-12-01T16:00", ...patch } = {}) => {
  const p = { ...examplePlan(new Date(2026, 10, 29, 15, 50).getTime()), ...patch };
  return { ...p, items: p.items.map((i) => ({ ...i, start, end })) };
};
const timesOf = (s, name) => s.moments.filter((m) => m.items.some((i) => i.name === name)).map((m) => `${new Date(m.at).getDate()} ${fmtTime(m.at)}`);

describe("rappels — planning", () => {
  it("collyre 1 : toutes les heures le jour, toutes les 2 h la nuit, 48 h", () => {
    const t = timesOf(buildSchedule(plan()), "Collyre 1");
    expect(t.slice(0, 9)).toEqual(["29 16:00", "29 17:00", "29 18:00", "29 19:00", "29 20:00", "29 21:00", "29 22:00", "30 00:00", "30 02:00"]);
    expect(t).toContain("30 06:00");
    expect(t).toContain("30 07:00"); // reprise du rythme de jour au début de journée
    expect(t[t.length - 1]).toBe("1 16:00");
  });

  it("collyre 2 : mêmes heures, décalées de 15 min", () => {
    const t = timesOf(buildSchedule(plan()), "Collyre 2");
    expect(t.slice(0, 3)).toEqual(["29 16:15", "29 17:15", "29 18:15"]);
    expect(t).toContain("30 00:15");
  });

  it("collyre 3 : 4 fois par jour, à 15 min au moins des deux autres", () => {
    const s = buildSchedule(plan());
    const t = timesOf(s, "Collyre 3");
    expect(t.slice(0, 3)).toEqual(["29 16:30", "29 20:30", "30 08:30"]); // début 16h = 1re prise (décalée par l'écart)
    // aucun moment à moins de 15 min d'un autre
    for (let i = 1; i < s.moments.length; i++) expect(s.moments[i].at - s.moments[i - 1].at).toBeGreaterThanOrEqual(15 * 60000);
  });

  it("pas la nuit : reprise au début de la journée", () => {
    const s = buildSchedule(plan({ items: [{ name: "A", kind: "every", day: 120, night: 0 }] }));
    const t = timesOf(s, "A");
    expect(t.slice(0, 4)).toEqual(["29 16:00", "29 18:00", "29 20:00", "30 07:00"]);
  });

  it("nuit dépendant de la plage de journée", () => {
    const p = normalizePlan(plan());
    expect(isNight(new Date(2026, 10, 29, 22, 0).getTime(), p)).toBe(true);
    expect(isNight(new Date(2026, 10, 29, 21, 59).getTime(), p)).toBe(false);
    expect(isNight(new Date(2026, 10, 30, 7, 0).getTime(), p)).toBe(false);
  });

  it("heures fixes réparties", () => {
    expect(spreadTimes(4, "08:00", "20:00")).toEqual(["08:00", "12:00", "16:00", "20:00"]);
    expect(spreadTimes(3, "08:00", "20:00")).toEqual(["08:00", "14:00", "20:00"]);
  });

  it("ancienne forme (une période pour tout le traitement) reprise", () => {
    const p = normalizePlan({ start: "2026-11-29T16:00", end: "2026-12-01T16:00", items: [{ name: "A" }] });
    expect(p.items[0].start).toBe("2026-11-29T16:00");
    expect(p.items[0].end).toBe("2026-12-01T16:00");
  });

  it("fin avant le début (ancienne forme) : durée par défaut de 48 h", () => {
    const p = normalizePlan(plan({ end: "2026-11-29T15:00" }));
    for (const it of p.items) expect(parseLocal(it.end) - parseLocal(it.start)).toBe(48 * 3600 * 1000);
  });

  it("heures fixes hors période ignorées", () => {
    const p = normalizePlan(plan());
    const t = itemTimes(p.items[2], p, parseLocal(p.items[2].start), parseLocal(p.items[2].end));
    expect(t.length).toBe(9); // 1re prise 16h (l'heure fixe de 16h est la même), 20h le 29, 4 le 30, 8h, 12h et 16h le 1er
  });

  it("fichier agenda valide", () => {
    const s = buildSchedule(plan());
    const ics = toICS(s.plan, s.moments);
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g).length).toBe(s.moments.length);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});

describe("rappels — périodes par produit", () => {
  const base = { name: "T", dayFrom: "07:00", dayTo: "22:00", gap: 15 };
  it("chaque produit a sa période ; l'écart ne s'applique que pendant le chevauchement", () => {
    const s = buildSchedule({ ...base, items: [
      { id: "a", name: "A", kind: "every", day: 60, night: 120, start: "2026-11-29T16:00", end: "2026-12-01T16:00" },
      { id: "b", name: "B", kind: "times", times: ["08:00", "12:00", "16:00", "20:00"], start: "2026-11-29T16:00", end: "2026-12-29T16:00" },
    ] });
    const b = timesOf(s, "B");
    expect(b[0]).toBe("29 16:15"); // décalé tant que A tourne
    expect(b).toContain("2 08:00"); // A terminé : heure normale
    expect(s.periods.b.count).toBe(b.length);
    expect(new Date(s.moments[s.moments.length - 1].at).getDate()).toBe(29);
  });
  it("dupliquer : la copie démarre à la fin, même durée", async () => {
    const { duplicateItem } = await import("@/lib/rappels");
    const c = duplicateItem({ id: "a", name: "A", start: "2026-11-29T08:00", end: "2026-12-06T08:00" }, 1);
    expect(c.start).toBe("2026-12-06T08:00");
    expect(c.end).toBe("2026-12-13T08:00");
  });
  it("1 mois toutes les heures : rapide et complet", () => {
    const t = Date.now();
    const s = buildSchedule({ ...base, items: [0, 1, 2].map((i) => ({ id: `x${i}`, name: `X${i}`, kind: "every", day: 60, night: 60, start: "2026-11-29T16:00", end: "2026-12-29T16:00" })) });
    expect(s.moments.length).toBeGreaterThan(2000);
    expect(Date.now() - t).toBeLessThan(1500);
  });
});

describe("rappels — première prise", () => {
  const base = { name: "T", dayFrom: "07:00", dayTo: "22:00", gap: 15 };
  const one = (item) => timesOf(buildSchedule({ ...base, items: [{ id: "a", name: "A", end: "2026-12-01T12:00", ...item }] }), "A");
  it("heures fixes, début à 17h : 17h, 20h, puis rythme normal", () => {
    expect(one({ kind: "times", times: ["08:00", "12:00", "16:00", "20:00"], start: "2026-11-29T17:00" }).slice(0, 3)).toEqual(["29 17:00", "29 20:00", "30 08:00"]);
  });
  it("heures fixes, début à 19h : 20h trop proche, sautée", () => {
    expect(one({ kind: "times", times: ["08:00", "12:00", "16:00", "20:00"], start: "2026-11-29T19:00" }).slice(0, 2)).toEqual(["29 19:00", "30 08:00"]);
  });
  it("écart réglé à la main", () => {
    expect(one({ kind: "times", times: ["08:00", "12:00", "16:00", "20:00"], space: 60, start: "2026-11-29T19:00" }).slice(0, 2)).toEqual(["29 19:00", "29 20:00"]);
  });
  it("toutes les X, pas la nuit, début à 23h : 23h puis le matin", () => {
    expect(one({ kind: "every", day: 120, night: 0, start: "2026-11-29T23:00" }).slice(0, 3)).toEqual(["29 23:00", "30 07:00", "30 09:00"]);
  });
});

describe("rappels — modification en cours de traitement", () => {
  const base = () => normalizePlan({
    dayFrom: "07:00", dayTo: "23:00", gap: 0,
    items: [{ id: "a", name: "A", kind: "every", day: 60, night: 120, start: "2026-11-29T08:00", end: "2026-12-01T08:00" }],
  });
  it("les prises passées gardent l'ancien réglage, les suivantes prennent le nouveau", () => {
    const old = base();
    const now = parseLocal("2026-11-30T20:30");
    const next = withHistory({ ...old, dayTo: "00:00" }, old, now);
    const before = buildSchedule(old).moments.map((m) => m.at).filter((t) => t < now);
    const after = buildSchedule(next).moments.map((m) => m.at);
    expect(after.filter((t) => t < now)).toEqual(before);
    // 23h : de jour avec le nouveau réglage (toutes les heures) → une prise à 23:00 le 30
    expect(after).toContain(parseLocal("2026-11-30T23:00"));
    expect(next.versions).toHaveLength(1);
  });
  it("enregistrer sans rien changer n'ajoute pas de version", () => {
    const old = base();
    expect(withHistory(old, old, parseLocal("2026-11-30T20:30")).versions).toHaveLength(0);
  });
  it("les versions passent par normalizePlan (serveur)", () => {
    const old = base();
    const next = normalizePlan(JSON.parse(JSON.stringify(withHistory({ ...old, dayTo: "00:00" }, old, parseLocal("2026-11-30T20:30")))));
    expect(next.versions[0].plan.dayTo).toBe("23:00");
  });
});

describe("rappels — répartir N prises", () => {
  it("10 fois par jour de 8h à 21h", () => {
    const t = spreadTimes(10, "08:00", "21:00");
    expect(t).toHaveLength(10);
    expect(t[0]).toBe("08:00");
    expect(t[9]).toBe("21:00");
  });
  it("journée qui finit à minuit", () => {
    expect(spreadTimes(3, "08:00", "00:00")).toEqual(["00:00", "08:00", "16:00"]);
  });
  it("au plus 24", () => {
    expect(spreadTimes(40, "07:00", "22:00").length).toBeLessThanOrEqual(24);
  });
});

describe("rappels — dose", () => {
  it("pluriel à partir de 2, fractions au singulier", async () => {
    const { formatDose, parseDose } = await import("@/lib/rappels");
    expect(formatDose("½", "comprimé")).toBe("½ comprimé");
    expect(formatDose("1½", "comprimé")).toBe("1½ comprimé");
    expect(formatDose("2", "goutte")).toBe("2 gouttes");
    expect(formatDose("", "noisette de crème")).toBe("noisette de crème");
    expect(parseDose("2 gouttes")).toEqual({ qty: "2", unit: "goutte" });
    expect(parseDose("une noisette")).toEqual({ qty: "", unit: "une noisette" });
  });
  it("anciens produits : dose texte reprise en deux champs", () => {
    const p = normalizePlan({ items: [{ id: "a", name: "A", dose: "1 goutte", start: "2026-12-01T08:00", end: "2026-12-02T08:00" }] });
    expect(p.items[0]).toMatchObject({ doseQty: "1", doseUnit: "goutte", dose: "1 goutte" });
  });
});

describe("rappels — écarts par paire de produits", () => {
  const plan = (spacing) => normalizePlan({
    dayFrom: "07:00", dayTo: "23:00", spacing,
    items: [
      { id: "c1", name: "Collyre 1", kind: "times", times: ["08:00"], start: "2026-12-02T08:00", end: "2026-12-02T09:00" },
      { id: "cp", name: "Comprimé", kind: "times", times: ["08:00"], start: "2026-12-02T08:00", end: "2026-12-02T09:00" },
      { id: "c2", name: "Collyre 2", kind: "times", times: ["08:00"], start: "2026-12-02T08:00", end: "2026-12-02T09:00" },
    ],
  });
  const at = (p, id) => buildSchedule(p).moments.filter((m) => m.items.some((i) => i.id === id)).map((m) => fmtTime(m.at));
  it("seuls les produits liés sont espacés", () => {
    const p = plan([{ a: "c1", b: "c2", min: 15 }]);
    expect(at(p, "c1")).toEqual(["08:00"]);
    expect(at(p, "cp")).toEqual(["08:00"]); // même heure que le collyre : pas de contrainte
    expect(at(p, "c2")).toEqual(["08:15"]);
  });
  it("écarts différents selon la paire", () => {
    const p = plan([{ a: "c1", b: "c2", min: 15 }, { a: "cp", b: "c2", min: 30 }]);
    expect(at(p, "c2")).toEqual(["08:30"]);
  });
  it("ancien écart unique : appliqué à toutes les paires", () => {
    const p = normalizePlan({ gap: 15, items: [{ id: "a", name: "A" }, { id: "b", name: "B" }, { id: "c", name: "C" }] });
    expect(p.spacing).toHaveLength(3);
    expect(p.spacing.every((x) => x.min === 15)).toBe(true);
  });
  it("paires invalides écartées", () => {
    const p = plan([{ a: "c1", b: "zz", min: 15 }, { a: "c1", b: "c1", min: 15 }, { a: "c1", b: "c2", min: 7 }]);
    expect(p.spacing).toEqual([]);
  });
});

describe("rappels — étapes d'un produit", () => {
  const p = (phases, end = "2026-12-20T08:00") => normalizePlan({
    dayFrom: "07:00", dayTo: "23:00",
    items: [{ id: "a", name: "A", start: "2026-12-02T08:00", end, phases }],
  });
  const days = (plan) => {
    const by = {};
    for (const m of buildSchedule(plan).moments) { const k = new Date(m.at).getDate(); by[k] = (by[k] || 0) + 1; }
    return by;
  };
  it("6 fois par jour pendant 3 jours, puis 2 fois jusqu'à la fin", () => {
    const plan = p([
      { kind: "times", times: ["08:00", "10:30", "13:00", "15:30", "18:00", "20:30"], dur: 72 },
      { kind: "times", times: ["08:00", "20:00"] },
    ], "2026-12-07T08:00");
    const d = days(plan);
    expect(d[2]).toBe(6); expect(d[3]).toBe(6); expect(d[4]).toBe(6);
    expect(d[5]).toBe(2); expect(d[6]).toBe(2);
    expect(plan.items[0].end).toBe("2026-12-07T08:00"); // dernière étape sans durée : fin du produit
  });
  it("toutes les durées données : fin calculée", () => {
    const plan = p([{ kind: "times", times: ["08:00", "20:00"], dur: 48 }, { kind: "times", times: ["08:00"], dur: 72 }]);
    expect(plan.items[0].end).toBe("2026-12-07T08:00");
  });
  it("toutes les heures puis toutes les 4 h : le rythme continue sans prise forcée", () => {
    const plan = p([{ kind: "every", day: 60, night: 0, dur: 4 }, { kind: "every", day: 240, night: 0, dur: 12 }]);
    const t = buildSchedule(plan).moments.map((m) => fmtTime(m.at));
    // 23:00 est la nuit (pas de prise la nuit), et le produit finit à minuit (4 h + 12 h)
    expect(t).toEqual(["08:00", "09:00", "10:00", "11:00", "15:00", "19:00"]);
  });
  it("ancien produit : une seule étape reprise", () => {
    const plan = normalizePlan({ items: [{ id: "a", name: "A", kind: "every", day: 120, night: 0, start: "2026-12-02T08:00", end: "2026-12-03T08:00" }] });
    expect(plan.items[0].phases).toEqual([{ doseQty: "", doseUnit: "", dose: "", kind: "every", day: 120, night: 0, space: 0, times: [], dur: 24 }]);
  });
});

describe("rappels — dose par étape", () => {
  it("la notification donne la dose de l'étape en cours", () => {
    const plan = normalizePlan({ dayFrom: "07:00", dayTo: "23:00", items: [{ id: "a", name: "Cortisone", start: "2026-12-02T08:00", phases: [
      { kind: "times", times: ["08:00"], doseQty: "2", doseUnit: "comprimé", dur: 48 },
      { kind: "times", times: ["08:00"], doseQty: "1", doseUnit: "comprimé", dur: 48 },
    ] }] });
    const doses = buildSchedule(plan).moments.map((m) => m.items[0].dose);
    expect(doses).toEqual(["2 comprimés", "2 comprimés", "1 comprimé", "1 comprimé", "1 comprimé"]); // fin incluse
    expect(plan.items[0].end).toBe("2026-12-06T08:00");
  });
});

describe("rappels — étapes en jours pleins", () => {
  it("3 jours à partir du mardi 15:30 : nouvelle posologie le vendredi matin", () => {
    const plan = normalizePlan({ dayFrom: "07:00", dayTo: "23:00", items: [{ id: "a", name: "A", start: "2026-12-01T15:30", phases: [
      { kind: "times", times: ["08:00", "12:00", "16:00", "20:00"], doseQty: "2", doseUnit: "goutte", dur: "3d" },
      { kind: "times", times: ["08:00", "20:00"], doseQty: "1", doseUnit: "goutte", dur: "2d" },
    ] }] });
    expect(plan.items[0].end).toBe("2026-12-06T07:00");
    const ms = buildSchedule(plan).moments;
    const fri = ms.filter((m) => new Date(m.at).getDate() === 4);
    expect(fri.map((m) => `${fmtTime(m.at)} ${m.items[0].dose}`)).toEqual(["08:00 1 goutte", "20:00 1 goutte"]);
    const thu = ms.filter((m) => new Date(m.at).getDate() === 3);
    expect(thu).toHaveLength(4);
    expect(ms.some((m) => new Date(m.at).getDate() === 6)).toBe(false); // pas de prise le matin de la fin
  });
});

describe("rappels — jour du début", () => {
  const mk = (firstDay) => normalizePlan({ dayFrom: "07:00", dayTo: "23:00", items: [{ id: "a", name: "A", start: "2026-12-01T19:00", firstDay, phases: [
    { kind: "times", times: ["08:00", "20:00"], dur: "3d" }, { kind: "times", times: ["08:00"], dur: "1d" }] }] });
  it("compté : mardi soir + mer., jeu. ; nouvelle posologie vendredi", () => {
    expect(phaseBounds(mk(true).items[0], undefined, undefined, "07:00")[1].start).toBe(parseLocal("2026-12-04T07:00"));
  });
  it("non compté : mer., jeu., ven. ; nouvelle posologie samedi", () => {
    const p = mk(false);
    expect(phaseBounds(p.items[0], undefined, undefined, "07:00")[1].start).toBe(parseLocal("2026-12-05T07:00"));
    expect(p.items[0].end).toBe("2026-12-06T07:00");
  });
  it("anciens produits : le jour du début compte", () => {
    expect(normalizePlan({ items: [{ id: "a", name: "A" }] }).items[0].firstDay).toBe(true);
  });
});
