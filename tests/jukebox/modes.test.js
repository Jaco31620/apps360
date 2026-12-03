import { describe, it, expect } from "vitest";
import { normalizeFeatures, allowedModes, clampMode, DEFAULT_FEATURES } from "@/lib/jukebox";

describe("versions autorisées (Paroles / Clip / Karaoké)", () => {
  it("par défaut : Paroles et Clip, pas Karaoké", () => {
    expect(DEFAULT_FEATURES.modeKaraoke).toBe(false);
    expect(allowedModes(undefined)).toEqual(["normal", "clip"]);
    expect(allowedModes({})).toEqual(["normal", "clip"]);
  });
  it("toujours au moins une version", () => {
    expect(normalizeFeatures({ modeNormal: false, modeClip: false, modeKaraoke: false }).modeNormal).toBe(true);
    expect(allowedModes({ modeNormal: false, modeClip: false, modeKaraoke: false })).toEqual(["normal"]);
  });
  it("version non autorisée : la première autorisée", () => {
    expect(clampMode("karaoke", {})).toBe("normal");
    expect(clampMode("karaoke", { modeKaraoke: true })).toBe("karaoke");
    expect(clampMode("normal", { modeNormal: false, modeClip: true })).toBe("clip");
  });
});
