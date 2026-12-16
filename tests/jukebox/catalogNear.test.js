/* Catalogue seul : mots dans n'importe quel ordre, puis titres proches (faute de frappe). */
import { describe, it, expect, vi, beforeEach } from "vitest";

const ROWS = [
  { work_id: 1, deezer_id: 11, video_id: "v1", label: "Toto Cutugno – L'Italiano", plays: 5 },
  { work_id: 2, deezer_id: 12, video_id: "v2", label: "Toto Cutugno – Serenata", plays: 2 },
  { work_id: 3, deezer_id: 13, video_id: "v3", label: "Toto – Africa", plays: 9 },
  { work_id: 4, deezer_id: 14, video_id: "v4", label: "ABBA – Dancing Queen", plays: 1 },
  { work_id: 5, deezer_id: 15, video_id: "v5", label: "ABBA – Waterloo", plays: 1 },
];
const plain = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
// requête simulée : seul le filtre de texte compte
vi.mock("@/lib/jukeboxCatalog", () => ({
  catalog: () => {
    const likes = [];
    const q = new Proxy({}, { get: (_, k) => (k === "then" ? undefined
      : k === "range" ? async (a, b) => ({ data: ROWS.filter((r) => likes.every((w) => plain(r.label).includes(w))).slice(a, b + 1), error: null })
        : k === "ilike" ? (_c, v) => { likes.push(v.replace(/%/g, "")); return q; } : () => q) });
    return q;
  },
  worksOfDeezer: async (ids) => new Map(ids.filter((i) => i === 11 || i === 14).map((i) => [String(i), i - 10])),
}));
vi.mock("@/lib/jukeboxRate", () => ({ tooMany: async () => false, clientIp: () => "1" }));
const deezerSearch = vi.fn();
vi.mock("@/lib/jukeboxServer", () => ({
  loadSession: async () => ({ id: "s" }), publicSession: () => ({ catalog: true, searchMode: "normal" }),
  clipRows: (r) => r, deezerSearch: (q) => deezerSearch(q),
}));
const played = () => { const q = new Proxy({}, { get: (_, k) => (k === "limit" ? async () => ({ data: [] }) : k === "then" ? undefined : () => q) }); return q; };
vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => ({ from: () => played() }) }));

const { GET } = await import("@/app/api/jukebox/[code]/catalog/route");
const { looksLikeArtist } = await import("@/lib/jukeboxNear");
const call = async (q) => (await GET(new Request(`https://x.test/api/jukebox/ABC/catalog?sort=plays&q=${encodeURIComponent(q)}`), { params: Promise.resolve({ code: "ABC" }) })).json();
const titles = (d) => d.results.map((r) => r.title);

beforeEach(() => { deezerSearch.mockReset(); vi.spyOn(console, "error").mockImplementation(() => {}); });

describe("recherche dans le catalogue", () => {
  it("mots dans n'importe quel ordre, sans appeler Deezer", async () => {
    const d = await call("italiano Cutugno");
    expect(titles(d)).toEqual(["L'Italiano"]);
    expect(d.near).toBeUndefined();
    expect(deezerSearch).not.toHaveBeenCalled();
  });
  it("faute de frappe : toutes les chansons de l'artiste reconnu, rien hors catalogue", async () => {
    deezerSearch.mockResolvedValue([{ deezerId: 11, channel: "Toto Cutugno", title: "L'Italiano" }, { deezerId: 99, channel: "Toto Cutugno", title: "Innamorati" }]);
    const d = await call("Toto cotugno");
    expect(titles(d)).toEqual(["L'Italiano", "Serenata"]); // pas « Africa » de Toto
    expect(d.near).toBe(true);
    expect(d.more).toBe(false);
  });
  it("faute dans un titre : le titre, pas tout l'artiste", async () => {
    deezerSearch.mockResolvedValue([{ deezerId: 14, channel: "ABBA", title: "Dancing Queen" }]);
    expect(titles(await call("dansing quen"))).toEqual(["Dancing Queen"]);
  });
  it("autre fiche Deezer de la même chanson : reconnue par son texte", async () => {
    deezerSearch.mockResolvedValue([{ deezerId: 777, channel: "ABBA", title: "Waterloo" }]);
    expect(titles(await call("watterlo"))).toEqual(["Waterloo"]);
  });
  it("Deezer en panne ou rien au catalogue : aucune réponse, sans erreur", async () => {
    deezerSearch.mockRejectedValue(new Error("panne"));
    expect(await call("cotugno")).toEqual({ more: false, results: [] });
    deezerSearch.mockResolvedValue([{ deezerId: 99, channel: "Metallica", title: "One" }]);
    expect(await call("metalica")).toEqual({ more: false, results: [] });
  });
  it("nom d'artiste à une faute près", () => {
    expect(looksLikeArtist("cotugno", "Toto Cutugno")).toBe(true);
    expect(looksLikeArtist("jonny haliday", "Johnny Hallyday")).toBe(true);
    expect(looksLikeArtist("abba waterlo", "ABBA")).toBe(false);
  });
});
