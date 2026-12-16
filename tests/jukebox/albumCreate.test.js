/* « + Créer un album pour ce jukebox » : album Clic-Clac créé et relié en une fois. */
import { describe, it, expect, vi, beforeEach } from "vitest";
import { fakeSupabase } from "../helpers/fakeSupabase";

const db = { albums: [] };
const sb = fakeSupabase(({ table, op }) => {
  if (table !== "clicclac_albums") return { data: [], error: null };
  const eq = op("eq")?.args;
  if (op("insert")) { const a = { id: `id${db.albums.length + 1}`, ...op("insert").args[0] }; db.albums.push(a); return { data: { id: a.id, code: a.code }, error: null }; }
  if (op("update")) { Object.assign(db.albums.find((a) => a.id === eq[1]), op("update").args[0]); return { data: null, error: null }; }
  if (op("delete")) { db.albums = db.albums.filter((a) => a.id !== eq[1]); return { data: null, error: null }; }
  return { data: db.albums.find((a) => a[eq[0]] === eq[1]) || null, error: null };
});
vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => sb }));
vi.mock("@/lib/clicclac/live", () => ({ updateLive: async () => {} }));
vi.mock("@/lib/jukeboxLive", () => ({ notify: async () => {} }));
vi.mock("@/lib/clicclac/r2", () => ({ r2Put: async () => {}, r2Remove: async () => {}, r2SignUrls: async () => ({}) }));
const { createAlbumFor } = await import("@/lib/jukeboxPhotosServer");

const DAY = 864e5;
const session = (photos, x) => ({ id: "S1", code: "123456", name: "Les 40 ans de Max", created_at: new Date().toISOString(), options: { photos }, ...x });
beforeEach(() => { db.albums = []; });

describe("album créé depuis la fiche d'un jukebox", () => {
  it("premier album : nom du jukebox, relié, affiché au départ, 60 jours de conservation", async () => {
    const { photos, album } = await createAlbumFor(session(null));
    expect(album.name).toBe("Les 40 ans de Max");
    expect(photos).toMatchObject({ albums: [{ album: album.code, name: album.name }], start: album.code, album: album.code });
    expect(db.albums[0].settings.jukebox).toBe("123456");
    expect(db.albums[0].admin_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(Math.round((Date.parse(db.albums[0].expires_at) - Date.now()) / DAY)).toBe(60);
  });
  it("deuxième album : nom numéroté, l'album affiché et celui du départ ne changent pas", async () => {
    const a = (await createAlbumFor(session(null)));
    const r = await createAlbumFor(session({ ...a.photos }));
    expect(r.album.name).toBe("Les 40 ans de Max (2)");
    expect(r.photos.albums).toHaveLength(2);
    expect(r.photos.start).toBe(a.album.code);
    expect(r.photos.album).toBe(a.album.code);
  });
  it("nom trop long : coupé à 40 caractères, numéro compris", async () => {
    const name = "x".repeat(80);
    const a = await createAlbumFor(session(null, { name }));
    expect(a.album.name).toHaveLength(40);
    const b = await createAlbumFor(session(a.photos, { name }));
    expect(b.album.name).toBe(`${"x".repeat(36)} (2)`);
  });
  it("liaison impossible : l'album créé est retiré", async () => {
    await expect(createAlbumFor(session({ albums: [{ album: "ABCDEF", name: "Disparu" }], start: "ABCDEF" }))).rejects.toThrow("introuvable");
    expect(db.albums).toEqual([]);
  });
});
