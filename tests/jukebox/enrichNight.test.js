/* Enrichissement de nuit : quand faire un tour (passages du cron), protection
 * de la route, échéance des appels réseau. */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";

const upsert = vi.fn(async () => ({}));
vi.mock("@/lib/supabaseAdmin", () => ({
  getSupabaseAdmin: () => ({
    from: () => ({ upsert, select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null }) }) }) }),
  }),
}));
vi.mock("@/lib/jukeboxRate", () => ({ tooMany: async () => false }));

import { nightStop, nextRound, MAX_ROUNDS, wikidataYear, DEADLINE } from "@/lib/jukeboxEnrich";
import { GET } from "@/app/api/jukebox/enrich/route";

beforeEach(() => { upsert.mockClear(); vi.stubEnv("CRON_SECRET", "s3cret"); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe("nightStop", () => {
  it("continue tant qu'il reste du travail et que ça avance", () => {
    expect(nightStop(1, { done: 5, left: 3 })).toBe(null);
  });
  it("s'arrête quand tout est fait, sans progrès, ou au dernier tour", () => {
    expect(nightStop(1, { done: 5, left: 0 })).toBe("done");
    expect(nightStop(1, { done: 0, left: 3 })).toBe("stalled");
    expect(nightStop(MAX_ROUNDS, { done: 5, left: 3 })).toBe("rounds");
  });
});

describe("nextRound (un passage du cron toutes les 10 min)", () => {
  const now = Date.parse("2026-11-08T06:10:00Z");
  const at = (min) => new Date(now - min * 60e3).toISOString();
  it("commence une nouvelle nuit (et signale la précédente pas terminée)", () => {
    expect(nextRound(null, now)).toEqual({ round: 1, cut: false, unfinished: false });
    expect(nextRound({ started: at(24 * 60), stop: "done" }, now)).toEqual({ round: 1, cut: false, unfinished: false });
    expect(nextRound({ started: at(24 * 60), stop: null }, now).unfinished).toBe(true);
    expect(nextRound({ at: at(24 * 60), rounds: 1, stop: null }, now)).toEqual({ round: 1, cut: false, unfinished: true }); // ancien rapport
  });
  it("ne fait rien si la nuit est finie ou qu'un tour tourne", () => {
    expect(nextRound({ started: at(40), stop: "done" }, now)).toEqual({ skip: "finished" });
    expect(nextRound({ started: at(40), rounds: 2, running: at(3), stop: null }, now)).toEqual({ skip: "running" });
  });
  it("fait le tour suivant ; un tour resté « en cours » a été coupé", () => {
    expect(nextRound({ started: at(40), rounds: 2, running: null, stop: null }, now)).toEqual({ round: 3, cut: false, cuts: 0 });
    expect(nextRound({ started: at(40), rounds: 2, running: at(12), stop: null, cuts: 1 }, now)).toEqual({ round: 3, cut: true, cuts: 2 });
  });
  it("s'arrête après trop de tours coupés ou de tours", () => {
    expect(nextRound({ started: at(40), rounds: 3, running: at(12), stop: null, cuts: 2 }, now).skip).toBe("cuts");
    expect(nextRound({ started: at(40), rounds: MAX_ROUNDS, running: at(12), stop: null }, now).skip).toBe("rounds");
  });
});

describe("GET /api/jukebox/enrich", () => {
  it("refuse sans le secret", async () => {
    const res = await GET(new Request("https://x.test/api/jukebox/enrich"));
    expect(res.status).toBe(401);
  });
});

describe("échéance des appels réseau", () => {
  it("n'appelle plus rien une fois l'échéance atteinte (le tour peut écrire son rapport)", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await expect(wikidataYear("Queen", "Bohemian Rhapsody", Date.now() + 500)).rejects.toThrow(DEADLINE);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("borne chaque appel par l'échéance", async () => {
    const fetchMock = vi.fn(async () => ({ ok: true, json: async () => ({ search: [] }) }));
    vi.stubGlobal("fetch", fetchMock);
    expect(await wikidataYear("Queen", "Bohemian Rhapsody", Date.now() + 60e3)).toBe(null);
    expect(fetchMock.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
  });
});
