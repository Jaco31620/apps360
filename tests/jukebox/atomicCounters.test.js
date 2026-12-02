import { describe, it, expect, vi } from "vitest";
import { fakeSupabase } from "../helpers/fakeSupabase";

let sb;
vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => sb }));
const { countPlay, countSkip, countLikes } = await import("@/lib/jukeboxCatalog");

/* SQL v48 : compteurs d'une vidéo en un seul appel à la base. */
const withRpc = (error = null) => {
  const rpcs = [];
  const base = fakeSupabase(() => ({ data: null, error: null }));
  return { ...base, rpc: (name, args) => { rpcs.push({ name, args }); return Promise.resolve({ data: null, error }); }, rpcs };
};

describe("compteurs atomiques (SQL v48)", () => {
  it("écoute, zappé, J'aime : un seul appel, aucune lecture puis écriture", async () => {
    sb = withRpc();
    await countPlay("vid");
    await countSkip("vid");
    await countLikes("vid", 3, 7);
    expect(sb.rpcs.map((r) => [r.name, r.args.p_plays, r.args.p_skips, r.args.p_likes, r.args.p_audience, r.args.p_passes]))
      .toEqual([["jukebox_work_bump", 1, 0, 0, 0, 0], ["jukebox_work_bump", 0, 1, 0, 0, 0], ["jukebox_work_bump", 0, 0, 3, 7, 1]]);
    expect(sb.calls.length).toBe(0);
  });
  it("fonction absente : ancien calcul (lecture puis écriture)", async () => {
    sb = withRpc({ code: "PGRST202" });
    await countPlay("vid");
    expect(sb.calls.map((c) => c.table)).toContain("jukebox_versions");
  });
});
