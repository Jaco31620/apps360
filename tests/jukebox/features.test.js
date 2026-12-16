/* Fonctions du jukebox : raccourcis Simple / Complet, valeur d'un réglage et droit de l'organisateur. */
import { describe, it, expect, vi } from "vitest";
vi.mock("@/lib/supabaseAdmin", () => ({ getSupabaseAdmin: () => ({}) }));
import { FEATURES, FEATURE_PRESETS, presetOf, normalizeFeatures, unlockedOptions, normalizeDefaults, allowedModes } from "@/lib/jukebox";
import { publicSession } from "@/lib/jukeboxServer";
import { activeSummary } from "@/components/jukebox/superadmin/OptionsPanel";

const [simple, full] = FEATURE_PRESETS.map((p) => p.features);
const session = (options) => publicSession({ code: "123456", name: "Test", status: "open", max_per_participant: 3, created_at: new Date().toISOString(), options });

describe("raccourcis", () => {
  it("couvrent toutes les fonctions et sont reconnus", () => {
    for (const p of FEATURE_PRESETS) {
      expect(Object.keys(p.features).sort()).toEqual(FEATURES.map((f) => f.id).sort());
      expect(normalizeFeatures(p.features)).toEqual(p.features);
      expect(presetOf(p.features)).toBe(p.id);
    }
    expect(presetOf({ ...simple, theme: true })).toBe(null);
  });
  it("Simple : catalogue seul, version Paroles", () => {
    expect(simple.search).toBe(false);
    expect(allowedModes(simple)).toEqual(["normal"]);
  });
});

describe("options", () => {
  it("jukebox d'avant ces fonctions : rien ne change", () => {
    const s = session({ votes: true, dedications: true, distance: true, features: { history: true } });
    expect([s.votes, s.dedications, s.distance, s.features.fade]).toEqual([true, true, true, true]);
    expect(session({ features: {} }).votes).toBe(false);
  });
  it("réglage figé : la valeur du super-admin s'applique, l'organisateur ne peut pas la changer", () => {
    const s = session({ votes: true, dedications: false, theme: { palette: "neon" }, features: { ...simple, votes: false } });
    expect([s.votes, s.dedications, s.theme.palette]).toEqual([true, false, "neon"]);
    const sent = { votes: false, dedications: true, fade: 0, guestSearch: true, distance: true };
    expect(unlockedOptions(sent, { ...simple, votes: false })).toEqual({ dedications: true });
    expect(unlockedOptions(sent, full)).toEqual(sent);
  });
  it("réglages fins coupés : masqués, valeurs gardées", () => {
    const s = session({ fade: 8, fairQueue: false, features: simple });
    expect([s.fade, s.fairQueue]).toEqual([8, false]);
  });
  it("réglages fins un par un ; ancienne fonction « fine » reprise", () => {
    expect(unlockedOptions({ fade: 8, fairQueue: false, authorReveal: 30, guestQueue: false }, simple)).toEqual({ authorReveal: 30, guestQueue: false });
    expect(normalizeFeatures({ fine: false })).toMatchObject({ fade: false, guestQueue: false });
    expect(normalizeFeatures({ fine: false, guestQueue: true })).toMatchObject({ fade: false, guestQueue: true });
  });
  it("votes et dédicaces allumés au départ", () => {
    expect(normalizeDefaults(null)).toMatchObject({ votes: true, dedications: true });
    expect(normalizeDefaults({ dedications: false })).toMatchObject({ votes: true, dedications: false });
  });
});

describe("résumé de la fiche", () => {
  it("ne cite que ce qui est actif, d'après les valeurs", () => {
    expect(activeSummary(simple, { votes: true, dedications: false, distance: false, palette: "neon" }))
      .toEqual(["Catalogue seul", "Paroles", "Votes", "Historique", "Téléphone lecteur", "Thème Néon"]);
  });
});
