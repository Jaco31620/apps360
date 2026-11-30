import { describe, it, expect, vi, beforeEach } from "vitest";

const album = { id: "A1", code: "HK45UK", settings: { jukebox: "611623" } };
const session = { id: "S1", code: "611623", options: { photos: { album: "HK45UK" } } };
const st = { album, session, access: true, role: "admin" };

vi.mock("@/lib/usageMeter", () => ({ metered: (h) => h }));
vi.mock("@/lib/jukeboxRate", () => ({ tooMany: async () => false, clientIp: () => "ip" }));
vi.mock("@/lib/jukeboxEvents", () => ({ logEvent: async () => {} }));
vi.mock("@/lib/jukeboxServer", () => ({ loadSession: async (c) => (st.session?.code === c ? st.session : null) }));
vi.mock("@/lib/jukeboxAccess", () => ({
  adminAccess: async () => ({ ok: st.access }), createDevice: async () => "jbtoken",
  deviceLabel: () => "PC", joinWithCode: async () => ({}), joinWithPass: async () => ({}),
}));
vi.mock("@/lib/clicclac/server", () => ({
  loadAlbum: async (c) => (st.album?.code === c ? st.album : null), roleFor: () => st.role, albumToken: () => "cctoken",
  checkPin: () => false, canAdmin: () => false, boothTokenFor: () => "", createPass: async () => "", usePass: async () => false, ADMIN_TTL: 1,
}));

const { POST: ccAuth } = await import("@/app/api/clicclac/[code]/auth/route.js");
const { POST: jbJoin } = await import("@/app/api/jukebox/[code]/join/route.js");
const call = (fn, code, body) => fn(new Request("http://h/x", { method: "POST", body: JSON.stringify(body) }), { params: Promise.resolve({ code }) });

describe("accès croisés Jukebox ↔ Clic-Clac", () => {
  beforeEach(() => { st.album = { ...album, settings: { ...album.settings } }; st.session = { ...session, options: { photos: { album: "HK45UK" } } }; st.access = true; st.role = "admin"; });

  it("Jukebox → Clic-Clac : accordé si lien dans les deux sens et accès régie", async () => {
    const r = await call(ccAuth, "HK45UK", { jukebox: true });
    expect(r.status).toBe(200);
    expect((await r.json()).token).toBe("cctoken");
  });
  it("Jukebox → Clic-Clac : refusé sans accès régie, ou si la soirée ne pointe plus vers l'album", async () => {
    st.access = false;
    expect((await call(ccAuth, "HK45UK", { jukebox: true })).status).toBe(401);
    st.access = true; st.session.options.photos = null;
    expect((await call(ccAuth, "HK45UK", { jukebox: true })).status).toBe(401);
  });
  it("Clic-Clac → Jukebox : accordé à l'organisateur de l'album relié", async () => {
    const r = await call(jbJoin, "611623", { album: "HK45UK" });
    expect(r.status).toBe(200);
    expect((await r.json()).token).toBe("jbtoken");
  });
  it("Clic-Clac → Jukebox : refusé sans accès album, ou si l'album ne pointe plus vers la soirée", async () => {
    st.role = null;
    expect((await call(jbJoin, "611623", { album: "HK45UK" })).status).toBe(401);
    st.role = "booth";
    expect((await call(jbJoin, "611623", { album: "HK45UK" })).status).toBe(401);
    st.role = "admin"; st.album.settings.jukebox = null;
    expect((await call(jbJoin, "611623", { album: "HK45UK" })).status).toBe(401);
  });
});
