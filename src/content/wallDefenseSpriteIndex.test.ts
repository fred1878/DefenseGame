import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  BEACON_FLARE_BROKEN_FRAMES,
  BEACON_FLARE_COOLDOWN_FRAMES,
  BEACON_FLARE_FLARE_FRAMES,
  BEACON_FLARE_FRAME_SIZE,
  BEACON_FLARE_IDLE_FRAMES,
  BEACON_FLARE_ROOT,
  BEACON_FLARE_SHEET_ASSETS,
} from "./beaconFlareAssets";
import {
  PITCH_SPOUTS_BROKEN_FRAMES,
  PITCH_SPOUTS_FRAME_SIZE,
  PITCH_SPOUTS_IDLE_FRAMES,
  PITCH_SPOUTS_ROOT,
  PITCH_SPOUTS_SHEET_ASSETS,
  PITCH_SPOUTS_SPRAY_FRAMES,
} from "./pitchSpoutsAssets";
import {
  RALLYING_CRY_BROKEN_FRAMES,
  RALLYING_CRY_FRAME_SIZE,
  RALLYING_CRY_IDLE_FRAMES,
  RALLYING_CRY_RALLY_FRAMES,
  RALLYING_CRY_ROOT,
  RALLYING_CRY_SHEET_ASSETS,
  RALLYING_CRY_SPENT_FRAMES,
} from "./rallyingCryAssets";
import {
  WALL_SCORPION_BROKEN_FRAMES,
  WALL_SCORPION_FIRE_FRAMES,
  WALL_SCORPION_FRAME_SIZE,
  WALL_SCORPION_IDLE_FRAMES,
  WALL_SCORPION_ROOT,
  WALL_SCORPION_SHEET_ASSETS,
} from "./wallScorpionAssets";
import {
  WALL_SENTRY_BROKEN_FRAMES,
  WALL_SENTRY_DIRECTIONS,
  WALL_SENTRY_FIRE_FRAMES,
  WALL_SENTRY_FRAME_SIZE,
  WALL_SENTRY_IDLE_FRAMES,
  WALL_SENTRY_ROOT,
  WALL_SENTRY_SHEET_ASSETS,
  type WallSentryDirection,
  type WallSentryTier,
} from "./wallSentryAssets";
import {
  WARD_STONES_BROKEN_FRAMES,
  WARD_STONES_FRAME_SIZE,
  WARD_STONES_IDLE_FRAMES,
  WARD_STONES_PROC_FRAMES,
  WARD_STONES_ROOT,
  WARD_STONES_SHEET_ASSETS,
} from "./wardStonesAssets";
import {
  WITCHFIRE_BRAZIERS_BROKEN_FRAMES,
  WITCHFIRE_BRAZIERS_BURST_FRAMES,
  WITCHFIRE_BRAZIERS_FRAME_SIZE,
  WITCHFIRE_BRAZIERS_IDLE_FRAMES,
  WITCHFIRE_BRAZIERS_ROOT,
  WITCHFIRE_BRAZIERS_SHEET_ASSETS,
} from "./witchfireBraziersAssets";

type Sheet = {
  group: string;
  root: string;
  tiers?: string[];
  directions: string[];
  clips: Record<string, { frames: number; fps: number; loop: boolean }>;
  frameOverrides?: Record<string, number>;
  filePattern: string;
};

const index = JSON.parse(
  readFileSync("tools/wall-defense-art/sprite-sheet-index.json", "utf8"),
) as { frameSize: number; sheets: Sheet[] };

type ContentGroup = {
  root: string;
  frameSize: number;
  assets: ReadonlyArray<{ key: string; file: string }>;
  frames: (clip: string, tier: string | null, direction: string) => number;
};

const single = (
  clip: string,
  map: Record<string, number>,
  idle: number,
): number => map[clip] ?? idle;

const GROUPS: Record<string, ContentGroup> = {
  wall_sentry: {
    root: WALL_SENTRY_ROOT,
    frameSize: WALL_SENTRY_FRAME_SIZE,
    assets: WALL_SENTRY_SHEET_ASSETS,
    frames: (clip, tier, direction) =>
      clip === "fire"
        ? WALL_SENTRY_FIRE_FRAMES
        : clip === "broken"
          ? WALL_SENTRY_BROKEN_FRAMES
          : WALL_SENTRY_IDLE_FRAMES[tier as WallSentryTier][
              direction as WallSentryDirection
            ],
  },
  pitch_spouts: {
    root: PITCH_SPOUTS_ROOT,
    frameSize: PITCH_SPOUTS_FRAME_SIZE,
    assets: PITCH_SPOUTS_SHEET_ASSETS,
    frames: (clip) =>
      single(
        clip,
        {
          spray: PITCH_SPOUTS_SPRAY_FRAMES,
          broken: PITCH_SPOUTS_BROKEN_FRAMES,
        },
        PITCH_SPOUTS_IDLE_FRAMES,
      ),
  },
  wall_scorpion: {
    root: WALL_SCORPION_ROOT,
    frameSize: WALL_SCORPION_FRAME_SIZE,
    assets: WALL_SCORPION_SHEET_ASSETS,
    frames: (clip) =>
      single(
        clip,
        {
          fire: WALL_SCORPION_FIRE_FRAMES,
          broken: WALL_SCORPION_BROKEN_FRAMES,
        },
        WALL_SCORPION_IDLE_FRAMES,
      ),
  },
  ward_stones: {
    root: WARD_STONES_ROOT,
    frameSize: WARD_STONES_FRAME_SIZE,
    assets: WARD_STONES_SHEET_ASSETS,
    frames: (clip) =>
      single(
        clip,
        {
          proc: WARD_STONES_PROC_FRAMES,
          broken: WARD_STONES_BROKEN_FRAMES,
        },
        WARD_STONES_IDLE_FRAMES,
      ),
  },
  witchfire_braziers: {
    root: WITCHFIRE_BRAZIERS_ROOT,
    frameSize: WITCHFIRE_BRAZIERS_FRAME_SIZE,
    assets: WITCHFIRE_BRAZIERS_SHEET_ASSETS,
    frames: (clip) =>
      single(
        clip,
        {
          burst: WITCHFIRE_BRAZIERS_BURST_FRAMES,
          broken: WITCHFIRE_BRAZIERS_BROKEN_FRAMES,
        },
        WITCHFIRE_BRAZIERS_IDLE_FRAMES,
      ),
  },
  rallying_cry: {
    root: RALLYING_CRY_ROOT,
    frameSize: RALLYING_CRY_FRAME_SIZE,
    assets: RALLYING_CRY_SHEET_ASSETS,
    frames: (clip) =>
      single(
        clip,
        {
          rally: RALLYING_CRY_RALLY_FRAMES,
          spent: RALLYING_CRY_SPENT_FRAMES,
          broken: RALLYING_CRY_BROKEN_FRAMES,
        },
        RALLYING_CRY_IDLE_FRAMES,
      ),
  },
  beacon_flare: {
    root: BEACON_FLARE_ROOT,
    frameSize: BEACON_FLARE_FRAME_SIZE,
    assets: BEACON_FLARE_SHEET_ASSETS,
    frames: (clip) =>
      single(
        clip,
        {
          flare: BEACON_FLARE_FLARE_FRAMES,
          cooldown: BEACON_FLARE_COOLDOWN_FRAMES,
          broken: BEACON_FLARE_BROKEN_FRAMES,
        },
        BEACON_FLARE_IDLE_FRAMES,
      ),
  },
};

/** One index entry: runtime key, relative file and declared frame count. */
type Strip = { key: string; file: string; frames: number; overrideKey: string };

function expectedStrips(sheet: Sheet): Strip[] {
  const out: Strip[] = [];
  for (const tier of sheet.tiers ?? [null]) {
    for (const direction of sheet.directions) {
      for (const [clip, info] of Object.entries(sheet.clips)) {
        const overrideKey = tier
          ? `${tier}/${direction}_${clip}`
          : `${direction}_${clip}`;
        out.push({
          key: tier
            ? `${sheet.group}_${tier}_${direction}_${clip}`
            : `${sheet.group}_${direction}_${clip}`,
          file: sheet.filePattern
            .replace("{tier}", tier ?? "")
            .replace("{direction}", direction)
            .replace("{clip}", clip),
          frames: sheet.frameOverrides?.[overrideKey] ?? info.frames,
          overrideKey,
        });
      }
    }
  }
  return out;
}

function expectSheet(sheet: Sheet): void {
  const group = GROUPS[sheet.group]!;
  expect(sheet.root.replace(/^public\//, ""), sheet.group).toBe(group.root);
  expect(index.frameSize, sheet.group).toBe(group.frameSize);
  const strips = expectedStrips(sheet);
  for (const strip of strips) {
    expect(strip.frames, `${sheet.group} ${strip.overrideKey}`).toBe(
      group.frames(
        strip.key.slice(strip.key.lastIndexOf("_") + 1),
        sheet.tiers ? strip.overrideKey.split("/")[0]! : null,
        strip.overrideKey.split("/").length > 1
          ? strip.overrideKey.split("/")[1]!.split("_")[0]!
          : strip.overrideKey.split("_")[0]!,
      ),
    );
  }
  expect(
    group.assets.map(({ key, file }) => ({ key, file })),
    sheet.group,
  ).toEqual(strips.map(({ key, file }) => ({ key, file })));
}

describe("wall-defense sprite sheet index", () => {
  it("lists every runtime strip in the content modules, with the same files and frame counts", () => {
    expect(WALL_SENTRY_DIRECTIONS).toHaveLength(8);
    expect(index.sheets.map((s) => s.group).sort()).toEqual(
      Object.keys(GROUPS).sort(),
    );
    for (const sheet of index.sheets) expectSheet(sheet);
  });
});
