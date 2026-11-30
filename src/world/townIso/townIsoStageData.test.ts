import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  TOWN_ISO_BUILDING_TIERS,
  TOWN_ISO_SPRITES,
  TOWN_ISO_STAGES,
} from "./townIsoStageData";

type Atlas = {
  textures: {
    frames: { filename: string; frame: { w: number; h: number } }[];
  }[];
};

type Frame = { w: number; h: number };

function atlasFrames(file: string): Map<string, Frame> {
  const json = JSON.parse(
    readFileSync(
      new URL(`../../../public/assets/town/iso/${file}`, import.meta.url),
      "utf8",
    ),
  ) as Atlas;
  return new Map(
    json.textures.flatMap((t) =>
      t.frames.map((f) => [f.filename, f.frame] as const),
    ),
  );
}

/** The frame exists in the atlas, at the size TOWN_ISO_SPRITES claims. */
function expectPacked(atlas: Map<string, Frame>, key: string) {
  const frame = atlas.get(key);
  expect(frame, key).toBeDefined();
  const sprite = TOWN_ISO_SPRITES[key];
  expect(sprite, key).toBeDefined();
  expect([frame?.w, frame?.h], key).toEqual([sprite?.[2], sprite?.[3]]);
}

describe("isometric town stage data", () => {
  const lit = atlasFrames("town-iso-lit.json");
  const dim = atlasFrames("town-iso-dim.json");

  it("has three stages that grow busier", () => {
    expect(TOWN_ISO_STAGES).toHaveLength(3);
    const counts = TOWN_ISO_STAGES.map((s) => s.scenery.length);
    expect(counts[2]!).toBeGreaterThan(counts[1]!);
    expect(TOWN_ISO_STAGES[2]!.smoke.length).toBeGreaterThan(
      TOWN_ISO_STAGES[1]!.smoke.length,
    );
  });

  it("every scenery sprite is packed in the dim atlas at its sprite size", () => {
    for (const stage of TOWN_ISO_STAGES) {
      for (const [key] of stage.scenery) {
        expectPacked(dim, key);
      }
    }
  });

  it("keeps every sprite pivot on its frame and faithful to the sprite spec", () => {
    const spec = (
      JSON.parse(
        readFileSync(
          new URL("../../../scripts/town-iso/sprites.json", import.meta.url),
          "utf8",
        ),
      ) as {
        sprites: Record<
          string,
          { ax: number; ay: number; w: number; h: number }
        >;
      }
    ).sprites;
    const problems: string[] = [];
    for (const [key, [ax, ay, w, h]] of Object.entries(TOWN_ISO_SPRITES)) {
      const s = spec[key];
      if (!s) {
        problems.push(`${key}: missing from scripts/town-iso/sprites.json`);
        continue;
      }
      if (ax < 0 || ax > w) {
        problems.push(`${key}: pivot x ${ax} outside frame width ${w}`);
      }
      // `ay` is measured on the uncropped source, and the crop trims rows below
      // the foot, so it may sit below the frame; a typo still shows up as drift
      // from the spec the packer builds the frame with.
      if (s.ax !== ax || s.ay !== ay || s.w !== w || s.h !== h) {
        problems.push(
          `${key}: pivot/frame ${ax},${ay} ${w}x${h} differs from spec ${s.ax},${s.ay} ${s.w}x${s.h}`,
        );
      }
    }
    expect(problems).toEqual([]);
  });

  it("every sprite entry is used by a building tier or a stage scenery row", () => {
    const used = new Set<string>();
    for (const tiers of Object.values(TOWN_ISO_BUILDING_TIERS)) {
      for (const tier of tiers) used.add(tier.key);
    }
    for (const stage of TOWN_ISO_STAGES) {
      for (const [key] of stage.scenery) used.add(key);
    }
    const unused = Object.keys(TOWN_ISO_SPRITES).filter((k) => !used.has(k));
    expect(unused).toEqual([]);
  });

  it("every building has three tiers packed in the lit atlas at its sprite size", () => {
    expect(Object.keys(TOWN_ISO_BUILDING_TIERS)).toHaveLength(10);
    for (const [id, tiers] of Object.entries(TOWN_ISO_BUILDING_TIERS)) {
      expect(tiers, id).toHaveLength(3);
      for (const t of tiers) {
        expectPacked(lit, t.key);
      }
    }
  });
});
