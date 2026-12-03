import { describe, it, expect } from "vitest";
import { createHash } from "crypto";
import { screenIdOf, speakerAccess, SPEAKER_ACTIONS } from "@/lib/jukeboxAccess";

const secret = "0123456789abcdef0123456789abcdef";
const id = createHash("sha256").update(secret).digest("hex").slice(0, 12);
const req = (h) => ({ headers: new Headers(h) });
const HANDOFF = 30000;

describe("écran « Diffuser » qui joue la musique (speakerAccess)", () => {
  it("identifiant = empreinte du secret ; secret mal formé refusé", () => {
    expect(screenIdOf(secret)).toBe(id);
    expect(screenIdOf("abc")).toBeNull();
    expect(screenIdOf(null)).toBeNull();
  });
  it("désigné par l'organisateur il y a moins de HANDOFF_MS : accepté", () => {
    const s = { playback: { handoff: { to: "screen", id, at: Date.now() - 1000 } } };
    expect(speakerAccess(req({ "x-jukebox-screen": secret }), s, HANDOFF)).toEqual({ id });
  });
  it("désignation trop ancienne, ou pour un autre écran : refusé", () => {
    expect(speakerAccess(req({ "x-jukebox-screen": secret }), { playback: { handoff: { to: "screen", id, at: Date.now() - 60000 } } }, HANDOFF)).toBeNull();
    expect(speakerAccess(req({ "x-jukebox-screen": secret }), { playback: { handoff: { to: "screen", id: "aaaaaaaaaaaa", at: Date.now() } } }, HANDOFF)).toBeNull();
  });
  it("lecteur actuel de la soirée : accepté ; un autre a pris le son : refusé", () => {
    expect(speakerAccess(req({ "x-jukebox-screen": secret }), { playback: { player: { id: `s-${id}` } } }, HANDOFF)).toEqual({ id });
    expect(speakerAccess(req({ "x-jukebox-screen": secret }), { playback: { player: { id: "abc123" } } }, HANDOFF)).toBeNull();
  });
  it("connaître l'identifiant public ne suffit pas", () => {
    const s = { playback: { player: { id: `s-${id}` } } };
    expect(speakerAccess(req({ "x-jukebox-screen": id }), s, HANDOFF)).toBeNull();
  });
  it("seulement les actions du lecteur", () => {
    expect(SPEAKER_ACTIONS).toEqual(["playback", "next", "log"]);
  });
});
