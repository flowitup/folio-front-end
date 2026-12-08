import { describe, expect, it } from "vitest";
import {
  isMediaPath,
  isMediaTab,
  mediaEntryTab,
  mediaTabHref,
  visibleMediaTabs,
} from "../media-tabs";

const NONE = new Set<string>();

describe("visibleMediaTabs (L16)", () => {
  it("gives the three tabs in the owner's order to a caller with project:update (B14)", () => {
    expect(visibleMediaTabs({ canUpdateProject: true, hidden: NONE })).toEqual([
      "documents",
      "photos",
      "analyses",
    ]);
  });

  it("leaves Tài liệu out for a member without project:update", () => {
    expect(visibleMediaTabs({ canUpdateProject: false, hidden: NONE })).toEqual(["photos", "analyses"]);
  });

  it("leaves out a tab the company hides", () => {
    expect(visibleMediaTabs({ canUpdateProject: true, hidden: new Set(["photos"]) })).toEqual([
      "documents",
      "analyses",
    ]);
  });

  it("gives no tab, so no entry, when all three are hidden", () => {
    const tabs = visibleMediaTabs({ canUpdateProject: true, hidden: new Set(["documents", "photos", "analyses"]) });
    expect(tabs).toEqual([]);
    expect(mediaEntryTab(tabs)).toBeNull();
  });
});

describe("mediaEntryTab (L16)", () => {
  it("opens on Ảnh when Ảnh is there, as on the phone", () => {
    expect(mediaEntryTab(["documents", "photos", "analyses"])).toBe("photos");
    expect(mediaEntryTab(["photos", "analyses"])).toBe("photos");
  });

  it("opens on the first tab left when the company hides Ảnh", () => {
    expect(mediaEntryTab(["documents", "analyses"])).toBe("documents");
    expect(mediaEntryTab(["analyses"])).toBe("analyses");
  });
});

describe("isMediaPath (L16)", () => {
  it("is true on each of the three pages and on an analysis's own page", () => {
    expect(isMediaPath("/projects/p-1/documents", "p-1")).toBe(true);
    expect(isMediaPath("/projects/p-1/photos", "p-1")).toBe(true);
    expect(isMediaPath("/projects/p-1/analyses", "p-1")).toBe(true);
    expect(isMediaPath("/projects/p-1/analyses/a-9", "p-1")).toBe(true);
  });

  it("is false on another page of the site, on a look-alike path and on another site", () => {
    expect(isMediaPath("/projects/p-1/notes", "p-1")).toBe(false);
    expect(isMediaPath("/projects/p-1/photos-old", "p-1")).toBe(false);
    expect(isMediaPath("/projects/p-2/photos", "p-1")).toBe(false);
  });
});

describe("mediaTabHref and isMediaTab", () => {
  it("keeps each tab's old route, so every old link opens", () => {
    expect(mediaTabHref("p-1", "documents")).toBe("/projects/p-1/documents");
    expect(mediaTabHref("p-1", "photos")).toBe("/projects/p-1/photos");
    expect(mediaTabHref("p-1", "analyses")).toBe("/projects/p-1/analyses");
  });

  it("knows the three tabs and nothing else", () => {
    expect(isMediaTab("photos")).toBe(true);
    expect(isMediaTab("notes")).toBe(false);
  });
});
