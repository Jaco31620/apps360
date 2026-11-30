import { describe, it, expect } from "vitest";
import { buildReport, fmtCpu, routeLabel } from "@/lib/usageReport";

describe("usageReport", () => {
  const rows = [
    { hour: "2026-11-27T20:00:00Z", app: "jukebox", code: "611623", route: "?guest", method: "GET", calls: 100, cpu_ms: 1700 },
    { hour: "2026-11-27T21:00:00Z", app: "jukebox", code: "611623", route: "admin", method: "POST", calls: 10, cpu_ms: 170 },
    { hour: "2026-11-27T21:00:00Z", app: "clicclac", code: "HK45UK", route: "live?jukebox", method: "GET", calls: 50, cpu_ms: 500 },
    { hour: "2026-11-27T23:30:00Z", app: "_autre", code: "-", route: "", method: "", calls: 0, cpu_ms: 300 },
  ];
  it("totalise par app, jour et soirée", () => {
    const r = buildReport(rows, { "jukebox:611623": "Anniv" });
    expect(r.total.calls).toBe(160);
    expect(r.total.cpu).toBeCloseTo(2.67, 2);
    expect(r.apps.map((a) => a.app)).toEqual(["jukebox", "clicclac", "_autre"]);
    expect(r.events.map((e) => e.key)).toEqual(["jukebox:611623", "clicclac:HK45UK"]);
    expect(r.events[0]).toMatchObject({ name: "Anniv", first: rows[0].hour, last: rows[1].hour });
    expect(r.events[0].hours).toHaveLength(2);
    expect(r.days.map((d) => d.day)).toEqual(["2026-11-28", "2026-11-27"]); // 23 h 30 UTC = 28/11 à Paris
  });
  it("libellés en clair", () => {
    expect(routeLabel("jukebox", "?guest", "GET")).toBe("État de la soirée · invités");
    expect(routeLabel("jukebox", "", "GET")).toBe("État de la soirée · organisateur, affiche…");
    expect(routeLabel("jukebox", "admin", "POST")).toBe("Actions de l'organisateur (envoi)");
    expect(routeLabel("clicclac", "live?jukebox", "GET")).toBe("Diaporama (lecture) · intégré à l'écran Jukebox");
  });
  it("durées lisibles", () => {
    expect(fmtCpu(42)).toBe("42 s");
    expect(fmtCpu(210)).toBe("3,5 min");
    expect(fmtCpu(970)).toBe("16 min");
    expect(fmtCpu(3900)).toBe("1 h 05");
  });
});
