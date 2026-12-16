// Droits de l'organisateur : réglages figés, raccourcis, valeurs de départ des nouveaux albums.
import { describe, it, expect, vi, beforeEach } from "vitest";
import { normalizeSettings, unlockedSettings, rightsPresetOf, RIGHT_PRESETS, RIGHTS, ADMIN_KEYS } from "@/lib/clicclac/settings";

const kv = new Map();
let row, saved, inserted;
const sb = {
  from: (table) => {
    if (table === "jukebox_config") return {
      select: () => ({ eq: (_, k) => ({ maybeSingle: async () => ({ data: kv.has(k) ? { value: kv.get(k) } : null, error: null }) }) }),
      upsert: async ({ key, value }) => { kv.set(key, value); return { error: null }; },
    };
    return {
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error: null }) }) }),
      update: (p) => { saved = p; return { eq: async () => ({ error: null }) }; },
      insert: (r) => { inserted = r; return { select: () => ({ single: async () => ({ data: { id: "new", code: r.code }, error: null }) }) }; },
    };
  },
};
let role = "admin";
vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => sb }));
vi.mock("@/lib/usageMeter", () => ({ metered: (f) => f }));
vi.mock("@/lib/clicclac/server", async (orig) => ({ ...(await orig()), roleFor: () => role, isSuper: () => true }));
const settingsRoute = await import("@/app/api/clicclac/[code]/settings/route");
const liveRoute = await import("@/app/api/clicclac/[code]/live/route");
const frameRoute = await import("@/app/api/clicclac/[code]/frame/route");
const superRoute = await import("@/app/api/clicclac/super/albums/[id]/route");
const { createAlbum } = await import("@/lib/clicclac/server");
const { saveDefaults } = await import("@/lib/clicclac/defaults");
const { readLive } = await import("@/lib/clicclac/live");
const simple = RIGHT_PRESETS[0].rights;
const call = (fn, body) => fn({ json: async () => body, formData: async () => new FormData() }, { params: Promise.resolve({ code: "ABCDEF", id: "x" }) });

beforeEach(() => {
  kv.clear(); saved = inserted = null; role = "admin";
  row = { id: "x", code: "ABCDEF", name: "Fête", settings: { rights: simple, crop: "1:1" } };
});

describe("droits", () => {
  it("album d'avant : tout reste à l'organisateur", () => {
    expect(rightsPresetOf(normalizeSettings({}).rights)).toBe("full");
  });
  it("droit « Cadre perso » absent : Simple reste Simple, le reste est inchangé", () => {
    const { customFrame, ...old } = simple;
    expect(rightsPresetOf(normalizeSettings({ rights: old }).rights)).toBe("simple");
    expect(normalizeSettings({ rights: { ...old, live: true } }).rights.customFrame).toBe(true);
  });
  it("chaque réglage de l'organisateur dépend d'un droit, sauf l'ouverture des envois", () => {
    const keys = RIGHTS.flatMap((r) => r.keys);
    expect([...keys].sort()).toEqual(ADMIN_KEYS.filter((k) => k !== "uploadsOpen").sort());
    expect(new Set(keys).size).toBe(keys.length);
  });
  it("réglages figés, droits et quotas écartés", () => {
    expect(unlockedSettings({ crop: "off", moderation: true, uploadsOpen: false, rights: {}, maxPhotos: 5 }, simple)).toEqual({ moderation: true, uploadsOpen: false });
  });
});

describe("organisateur", () => {
  it("ne change que ce qui lui est laissé", async () => {
    await call(settingsRoute.PATCH, { settings: { crop: "off", moderation: true, rights: { crop: true } } });
    expect(saved.settings).toMatchObject({ crop: "1:1", moderation: true, rights: simple });
  });
  it("affichage figé : la pause passe, pas le style", async () => {
    await call(liveRoute.POST, { cfg: { layout: "mosaic" }, paused: true });
    expect(await readLive("x")).toMatchObject({ cfg: null, paused: true });
    row.settings.rights = { ...simple, live: true };
    await call(liveRoute.POST, { cfg: { layout: "mosaic" } });
    expect((await readLive("x")).cfg.layout).toBe("mosaic");
  });
  it("cadre perso refusé s'il est figé (ou si tous les cadres le sont), sauf au super-admin", async () => {
    row.settings.rights = { ...simple, frames: false };
    expect((await call(frameRoute.DELETE)).status).toBe(401);
    row.settings.rights = simple;
    expect((await call(frameRoute.DELETE)).status).toBe(401);
    row.settings.rights = { ...simple, customFrame: true };
    expect((await call(frameRoute.DELETE)).status).toBe(200);
    row.settings.rights = simple;
    role = "super";
    expect((await call(frameRoute.DELETE)).status).toBe(200);
  });
});

describe("super-admin", () => {
  it("change un réglage figé, un seul droit, et l'écran", async () => {
    await call(superRoute.PATCH, { settings: { crop: "4:3", rights: { filters: true } }, live: { layout: "wall" } });
    expect(saved.settings).toMatchObject({ crop: "4:3", rights: { ...simple, filters: true } });
    expect((await readLive("x")).cfg.layout).toBe("wall");
  });
  it("nouvel album : Simple au départ, puis les valeurs enregistrées", async () => {
    await createAlbum({ name: "A" });
    expect(rightsPresetOf(inserted.settings.rights)).toBe("simple");
    await saveDefaults({ settings: { crop: "1:1", customFrame: "x/cadre-1.png", rights: { live: true } }, live: { layout: "wall" } });
    await createAlbum({ name: "B", settings: { moderation: true } });
    expect(inserted.settings).toMatchObject({ crop: "1:1", moderation: true, customFrame: null, rights: { ...simple, live: true } });
    expect((await readLive("new")).cfg.layout).toBe("wall");
  });
});
