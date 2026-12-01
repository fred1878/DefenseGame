import fs from "node:fs";
import { describe, expect, it, vi } from "vitest";
import catalogue from "../../../scripts/data/game-icons-catalogue.json";
import sheetIcons from "../../../scripts/data/talent-icons.json";
import shipped from "../../../public/data/talents.json";
import { normalizeTalents } from "../../core/data/normalizeTalents";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  queueTalentIcons,
  TALENT_ICON_FALLBACK,
  TALENT_ICON_NAMES,
  TALENT_ICON_ROOT,
  TALENT_ICON_SHEET,
  talentIconFrame,
} from "./talentIcons";

describe("talent icons", () => {
  it("lists one frame per strip cell, in source order", () => {
    expect([...TALENT_ICON_NAMES]).toEqual(sheetIcons.map((icon) => icon.slug));
    expect(TALENT_ICON_NAMES).toContain(TALENT_ICON_FALLBACK);
  });

  it("gives every shipped tree and talent an icon the strip carries", () => {
    const catalog = normalizeTalents(shipped);
    const missing: string[] = [];
    for (const tree of catalog.trees) {
      if (!TALENT_ICON_NAMES.includes(tree.icon)) {
        missing.push(`${tree.id}: ${tree.icon}`);
      }
      for (const node of tree.nodes) {
        if (!TALENT_ICON_NAMES.includes(node.icon)) {
          missing.push(`${node.id}: ${node.icon}`);
        }
      }
    }
    expect(missing).toEqual([]);
  });

  it("ships a cell per icon, with no duplicate frames", () => {
    expect(new Set(TALENT_ICON_NAMES).size).toBe(TALENT_ICON_NAMES.length);
    // A list edited without rebuilding the strip would add frames past its edge.
    const png = fs.readFileSync(
      `public/${TALENT_ICON_ROOT}/${TALENT_ICON_SHEET.file}`,
    );
    expect(png.subarray(1, 4).toString("ascii")).toBe("PNG");
    expect(png.readUInt32BE(16)).toBe(
      TALENT_ICON_NAMES.length * TALENT_ICON_SHEET.size,
    );
  });

  it("finds every picked icon's author in the shared catalogue", () => {
    const listed = new Map(
      catalogue.icons.map((icon) => [icon.slug, icon.author]),
    );
    expect(listed.size).toBe(catalogue.icons.length);
    // `--add` resolves authors here, so a slug missing from it cannot be added.
    const unknown = sheetIcons
      .filter((icon) => listed.get(icon.slug) !== icon.author)
      .map((icon) => icon.slug);
    expect(unknown).toEqual([]);
  });

  it("queues the strip from the public talent art folder", () => {
    const loader = { image: vi.fn() };
    queueTalentIcons(loader as never);
    expect(loader.image).toHaveBeenCalledWith(
      "talent_icons_48",
      "assets/talent/talent-icons-48.png",
    );
  });

  it("frames the strip on first use and falls back to a known icon", () => {
    expect(talentIconFrame(asScene(fakeScene()), "sword-slice")).toBeNull();

    const frames = new Set<string>();
    const tex = {
      has: (n: string) => frames.has(n),
      add: vi.fn((n: string) => frames.add(n)),
      setFilter: vi.fn(),
    };
    const scene = {
      textures: { exists: () => true, get: () => tex },
    } as never;

    expect(talentIconFrame(scene, "hourglass")).toEqual({
      key: TALENT_ICON_SHEET.key,
      frame: "hourglass",
    });
    expect(tex.add).toHaveBeenCalledTimes(TALENT_ICON_NAMES.length);
    expect(tex.add).toHaveBeenCalledWith(
      "hourglass",
      0,
      TALENT_ICON_NAMES.indexOf("hourglass") * 48,
      0,
      48,
      48,
    );
    expect(tex.setFilter).toHaveBeenCalledWith(0);

    // A second call reuses the frames; an unknown name keeps a real icon.
    expect(talentIconFrame(scene, "nope")?.frame).toBe(TALENT_ICON_FALLBACK);
    expect(tex.add).toHaveBeenCalledTimes(TALENT_ICON_NAMES.length);
  });
});
