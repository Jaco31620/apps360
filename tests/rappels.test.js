import { describe, it, expect } from "vitest";
import { buildSchedule, examplePlan, fmtTime, itemTimes, normalizePlan, spreadTimes, toICS, isNight, parseLocal } from "@/lib/rappels";

const plan = (patch = {}) => ({
  ...examplePlan(new Date(2026, 10, 29, 15, 50).getTime()),
  start: "2026-11-29T16:00", end: "2026-12-01T16:00", ...patch,
});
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
    expect(t.slice(0, 3)).toEqual(["29 16:30", "29 20:30", "30 08:30"]);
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

  it("fin avant le début : aucun rappel", () => {
    const s = buildSchedule(plan({ end: "2026-11-29T15:00" }));
    expect(s.moments).toEqual([]);
    expect(s.warnings.length).toBe(1);
  });

  it("heures fixes hors période ignorées", () => {
    const p = normalizePlan(plan());
    const t = itemTimes(p.items[2], p, parseLocal(p.start), parseLocal(p.end));
    expect(t.length).toBe(9); // 16h et 20h le 29, 4 le 30, 8h, 12h et 16h le 1er
  });

  it("fichier agenda valide", () => {
    const s = buildSchedule(plan());
    const ics = toICS(s.plan, s.moments);
    expect(ics.startsWith("BEGIN:VCALENDAR")).toBe(true);
    expect(ics.match(/BEGIN:VEVENT/g).length).toBe(s.moments.length);
    for (const line of ics.split("\r\n")) expect(new TextEncoder().encode(line).length).toBeLessThanOrEqual(75);
  });
});
