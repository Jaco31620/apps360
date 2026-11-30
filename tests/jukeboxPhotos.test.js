import { describe, it, expect } from "vitest";
import { photosOf, guestAlbum } from "@/lib/jukeboxPhotos";

describe("albums de l'écran commun", () => {
  it("reprend l'ancien format (un album, autorisé et affiché)", () => {
    expect(photosOf({ photos: { album: "HK45UK", name: "Photos", video: false } }))
      .toEqual({ albums: [{ album: "HK45UK", name: "Photos" }], album: "HK45UK", start: "HK45UK", startOff: false, last: "HK45UK", video: false });
  });
  it("plusieurs albums : affiché et départ seulement parmi les autorisés", () => {
    const ph = photosOf({ photos: { albums: [{ album: "AAA111", name: "A" }, { album: "BBB222", name: "B" }, { album: "AAA111", name: "A" }], album: "ZZZ999", start: "BBB222" } });
    expect(ph.albums.map((x) => x.album)).toEqual(["AAA111", "BBB222"]);
    expect(ph.album).toBeNull();
    expect(ph.start).toBe("BBB222");
    expect(guestAlbum(ph)).toBe("BBB222");
  });
  it("aucun au départ : photos coupées, les invités vont au premier album", () => {
    const ph = photosOf({ photos: { albums: [{ album: "AAA111", name: "A" }], start: null, startOff: true, album: null } });
    expect(ph.start).toBeNull();
    expect(ph.startOff).toBe(true);
    expect(guestAlbum(ph)).toBe("AAA111");
  });
  it("rien de relié", () => {
    const ph = photosOf({});
    expect(ph).toEqual({ albums: [], album: null, start: null, startOff: false, last: null, video: true });
    expect(guestAlbum(ph)).toBeNull();
  });
});
