import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, afterEach, describe, expect, it, vi } from "vitest";
import {
  defenseFieldTiles,
  defenseGateSpan,
  defenseGroundTileStep,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseWallBandLayout,
  defenseWallFootY,
  northWallAttackY,
} from "../../config/defense";
import { applyDefenseMaps } from "../../core/data/applyDefenseMaps";
import type { DefenseMapsFileInput } from "../../core/data/normalizeDefenseMaps";
import { normalizeWallDefenses } from "../../core/data/normalizeWallDefenses";
import { setWallDefensesConfig } from "../../wallDefenses/wallDefensesConfig";
import { asScene, fakeScene } from "../../test/fakeScene";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import type { EnemyInstance } from "../../entities/Enemy";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { WALL_DEFENSE_SFX_ASSETS } from "../../content/audioAssets";
import { beaconFlareTextureKey } from "../../content/beaconFlareAssets";
import { wallSentryTextureKey } from "../../content/wallSentryAssets";
import type { WallDefenseChoices } from "../../systems/wallDefenses";
import { DefenseWallDefenses } from "./DefenseWallDefenses";
const mapsFile = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "public/data/defense-maps.json"),
    "utf8",
  ),
) as DefenseMapsFileInput;
type WallDefensesRaw = Record<
  string,
  { count?: number; tiers: Record<string, unknown>[] }
>;
const wallDefensesRaw = JSON.parse(
  readFileSync(
    path.join(process.cwd(), "public/data/wall_defenses.json"),
    "utf8",
  ),
) as WallDefensesRaw;
const FIRE_CLIP_FRAMES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9];

function makeEnemy(
  id: string,
  x: number,
  y: number,
  overrides: Partial<EnemyInstance> = {},
): EnemyInstance {
  const enemy = mockEnemyInstance({
    id,
    behavior: "meleeChaser",
    damageable: { id, hp: 500, maxHp: 500, alive: true, team: "enemy" },
    ...overrides,
  });
  enemy.sprite.x = x;
  enemy.sprite.y = y;
  return enemy;
}

function withWallRanges(
  enemy: EnemyInstance,
  hitRangeWu: number,
  triggerRangeWu: number,
): EnemyInstance {
  enemy.combatTuning = {
    ...enemy.combatTuning,
    wall: { ...enemy.combatTuning.wall, hitRangeWu, triggerRangeWu },
  };
  return enemy;
}

function harness(
  level: number | undefined,
  enemies: EnemyInstance[],
  opts: { audio?: string[]; choices?: WallDefenseChoices } = {},
) {
  const scene = fakeScene({ audio: opts.audio ?? [] });
  const registry = scene.registry as unknown as Phaser.Data.DataManager;
  const status = new EnemySpellStatusMap();
  let wallHp = 100;
  const defenses = new DefenseWallDefenses({
    scene: asScene(scene),
    registry,
    enemies: () => enemies,
    enemySpellStatus: status,
    wallLevel: level,
    wallDefenseChoices: opts.choices,
    wallHp: () => wallHp,
    wallHpStart: 100,
    wu: (n) => n,
    registerWorldDraw: vi.fn(),
  });
  return {
    scene,
    registry,
    status,
    defenses,
    setWallHp: (v: number) => {
      wallHp = v;
    },
  };
}

/** Texture calls on the left sentry sprite; all calls must be fire frames. */
function expectSentryClips(
  scene: ReturnType<typeof fakeScene>,
  clips: number,
  tier: "tier2" | "tier3",
) {
  const calls = scene.made("sprite")[0]?.callsTo("setTexture") ?? [];
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.every(([key]) => String(key).endsWith("_fire"))).toBe(true);
  expect(
    calls.every(([key]) => String(key).includes(`wall_sentry_${tier}_`)),
  ).toBe(true);
  const expected = Array.from({ length: clips }, () => FIRE_CLIP_FRAMES).flat();
  expect(calls.slice(0, expected.length).map(([, frame]) => frame)).toEqual(
    expected,
  );
}

afterEach(() => {
  vi.restoreAllMocks();
  applyDefenseMaps(mapsFile);
  setWallDefensesConfig(normalizeWallDefenses(wallDefensesRaw));
});
afterAll(() => applyDefenseMaps(mapsFile));

describe("DefenseWallDefenses", () => {
  it("L1 Twin Sentries fire at an enemy near the wall", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", gate.centerX, face + 24);
    const enemies = [enemy];
    const { defenses, scene: s } = harness(1, enemies);
    defenses.tick(0);
    // Both sentries pick the same target.
    expect(enemy.damageable.hp).toBe(490);
    // Each shot line is torn down when its short timer runs out.
    const lines = s.made("line");
    expect(lines).toHaveLength(2);
    for (const timer of s.delayed) timer.fn(...timer.args);
    expect(lines.every((line) => line.destroyed)).toBe(true);
  });

  it("L2 Pitch Spouts slow enemies in the wall band and hit them", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 30);
    const enemies = [enemy];
    const { defenses, status } = harness(2, enemies);
    defenses.tick(0);
    expect(enemy.damageable.hp).toBeLessThan(500);
    expect(status.moveSpeedMultiplier("e1")).toBeCloseTo(0.6);
  });

  it("L2 Pitch Spouts draw sprites on both wings with no marker fallback", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 30);
    const { defenses, scene: s } = harness(2, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("pitchSpout_"),
      );
    expect(sprites).toHaveLength(2);
    expect(sprites.map((sprite) => sprite.last("setName"))).toEqual([
      ["pitchSpout_0"],
      ["pitchSpout_1"],
    ]);
    const gate = defenseGateSpan(registry);
    const band = defenseWallBandLayout(registry);
    expect(sprites[0]!.x).toBeLessThan(gate.leftX);
    expect(sprites[1]!.x).toBeGreaterThan(gate.rightX);
    expect(sprites[0]!.y).toBeCloseTo(band.topY + band.tileSize * 0.5);
    expect(sprites[1]!.y).toBeCloseTo(band.topY + band.tileSize * 0.5);
    // South strips face down into the field on this north wall.
    expect(sprites[0]!.args[2]).toBe("pitch_spouts_tier1_south_idle");
    defenses.tick(0);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "pitch_spouts_tier1_south_spray",
      0,
    ]);
    expect(sprites[1]!.last("setTexture")).toEqual([
      "pitch_spouts_tier1_south_spray",
      0,
    ]);
    // No drawn Graphics markers exist, even when sprites have no textures.
    expect(s.made("graphics")).toHaveLength(0);
  });

  it("L2 Pitch Spouts use the north strips on a south wall", () => {
    applyDefenseMaps(mapsFile, "night-crossroads");
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face - 30);
    const { defenses, scene: s } = harness(2, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("pitchSpout_"),
      );
    expect(sprites).toHaveLength(2);
    expect(sprites[0]!.args[2]).toBe("pitch_spouts_tier1_north_idle");
    defenses.tick(0);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "pitch_spouts_tier1_north_spray",
      0,
    ]);
  });

  it("L5 Pitch Spouts use tier 2 art and L9 Boiling Pitch uses tier 3 art", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const madeAt = (level: number) => {
      const h = harness(level, [makeEnemy("e1", 0, face + 24)]);
      h.defenses.tick(0);
      return h.scene
        .made("sprite")
        .filter((sprite) =>
          String(sprite.last("setName")?.[0]).startsWith("pitchSpout_"),
        )[0]!;
    };
    const tier2 = madeAt(5);
    expect(tier2.args[2]).toBe("pitch_spouts_tier2_south_idle");
    const tier3 = madeAt(9);
    expect(tier3.args[2]).toBe("pitch_spouts_tier3_south_idle");
    expect(tier3.last("setTexture")).toEqual([
      "pitch_spouts_tier3_south_spray",
      0,
    ]);
  });

  it("L3 Wall Scorpion draws sprites on both wings at slot 0 with no marker fallback", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const band = defenseWallBandLayout(registry);
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 400);
    const { defenses, scene: s } = harness(3, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("wallScorpion_"),
      );
    expect(sprites.map((sprite) => sprite.last("setName"))).toEqual([
      ["wallScorpion_0"],
      ["wallScorpion_1"],
    ]);
    expect(sprites[0]!.x).toBeLessThan(gate.leftX);
    expect(sprites[1]!.x).toBeGreaterThan(gate.rightX);
    expect(sprites[0]!.y).toBeCloseTo(band.topY + band.tileSize * 0.72);
    expect(sprites[1]!.y).toBeCloseTo(band.topY + band.tileSize * 0.72);
    // South strips face down into the field on this north wall; no flipY.
    expect(sprites[0]!.args[2]).toBe("wall_scorpion_tier1_south_idle");
    expect(sprites[0]!.last("setFlipY")).toBeUndefined();

    // Idle loops on 6 frames at 6 fps.
    defenses.tick(1000 / 6);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "wall_scorpion_tier1_south_idle",
      1,
    ]);

    // An enemy in range makes the scorpions fire: fire clip on both wings at
    // 12 fps, then back to idle.
    enemy.sprite.y = face + 24;
    defenses.tick(0);
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual([
        "wall_scorpion_tier1_south_fire",
        0,
      ]);
    }
    defenses.tick(1000 / 12);
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual([
        "wall_scorpion_tier1_south_fire",
        1,
      ]);
    }
    for (let i = 0; i < 4; i++) defenses.tick(1000 / 12);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "wall_scorpion_tier1_south_idle",
      0,
    ]);
    // The right wing returns to its half-loop idle frame.
    expect(sprites[1]!.last("setTexture")).toEqual([
      "wall_scorpion_tier1_south_idle",
      3,
    ]);

    expect(s.made("graphics")).toHaveLength(0);
  });

  it("L3 Wall Scorpion uses the north strips on a south wall", () => {
    applyDefenseMaps(mapsFile, "night-crossroads");
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face - 24);
    const { defenses, scene: s } = harness(3, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("wallScorpion_"),
      );
    expect(sprites).toHaveLength(2);
    expect(sprites[0]!.args[2]).toBe("wall_scorpion_tier1_north_idle");
    expect(sprites[0]!.last("setFlipY")).toBeUndefined();
    defenses.tick(0);
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual([
        "wall_scorpion_tier1_north_fire",
        0,
      ]);
    }
  });

  it("L6 Wall Scorpion uses tier 2 art and L10 tier 3 art", () => {
    const registry = fakeScene().registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const scorpionAt = (level: number) =>
      harness(level, [makeEnemy("e1", 0, face + 400)])
        .scene.made("sprite")
        .find((sprite) =>
          String(sprite.last("setName")?.[0]).startsWith("wallScorpion_"),
        )!;
    expect(scorpionAt(6).args[2]).toBe("wall_scorpion_tier2_south_idle");
    expect(scorpionAt(10).args[2]).toBe("wall_scorpion_tier3_south_idle");
  });

  it("uses the chosen tier art from save.wallDefenseChoices", () => {
    const registry = fakeScene().registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const { scene } = harness(10, [makeEnemy("e1", 0, face + 400)], {
      choices: { wall_sentry: 1, pitch_spouts: 2, wall_scorpion: 3 },
    });
    const textureOf = (prefix: string) =>
      scene
        .made("sprite")
        .find((sprite) =>
          String(sprite.last("setName")?.[0]).startsWith(prefix),
        )!.args[2];
    expect(textureOf("wallSentry_")).toBe("wall_sentry_tier1_south_idle");
    expect(textureOf("pitchSpout_")).toBe("pitch_spouts_tier1_south_idle");
    expect(textureOf("wallScorpion_")).toBe("wall_scorpion_tier1_south_idle");
  });

  it("L7 Rallying Cry draws one sprite at the gate center with no marker fallback", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const band = defenseWallBandLayout(registry);
    const face = northWallAttackY(registry);
    const enemies = [-8, 0, 8].map((dx, i) =>
      makeEnemy(`e${i}`, gate.centerX + dx, face + 400),
    );
    const { defenses, scene: s } = harness(7, enemies);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("rallyingCry_"),
      );
    expect(sprites.map((sprite) => sprite.last("setName"))).toEqual([
      ["rallyingCry_0"],
    ]);
    expect(sprites[0]!.x).toBeCloseTo(gate.centerX);
    expect(sprites[0]!.y).toBeCloseTo(band.topY + band.tileSize * 0.3);
    // South strips face down into the field on this north wall; no flipY.
    expect(sprites[0]!.args[2]).toBe("rallying_cry_south_idle");
    expect(sprites[0]!.last("setFlipY")).toBeUndefined();

    // Idle loops on 6 frames at 6 fps.
    defenses.tick(1000 / 6);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "rallying_cry_south_idle",
      1,
    ]);

    // Two bodies at the wall face trigger the rally clip on 8 frames at 10 fps.
    for (const enemy of enemies) enemy.sprite.y = face + 24;
    defenses.tick(0);
    expect(defenses.isRallyActive()).toBe(true);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "rallying_cry_south_rally",
      0,
    ]);
    defenses.tick(1000 / 10);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "rallying_cry_south_rally",
      1,
    ]);
    for (let i = 0; i < 7; i++) defenses.tick(1000 / 10);
    // Once used, the banner holds its spent frame for the rest of the night.
    expect(sprites[0]!.last("setTexture")).toEqual([
      "rallying_cry_south_spent",
      0,
    ]);

    expect(s.made("graphics")).toHaveLength(0);
  });

  it("L7 Rallying Cry uses the north strips on a south wall", () => {
    applyDefenseMaps(mapsFile, "night-crossroads");
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemies = [-8, 0, 8].map((dx, i) =>
      makeEnemy(`e${i}`, gate.centerX + dx, face - 24),
    );
    const { defenses, scene: s } = harness(7, enemies);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("rallyingCry_"),
      );
    expect(sprites).toHaveLength(1);
    expect(sprites[0]!.args[2]).toBe("rallying_cry_north_idle");
    expect(sprites[0]!.last("setFlipY")).toBeUndefined();
    defenses.tick(0);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "rallying_cry_north_rally",
      0,
    ]);
  });

  it("L5 Ward Stones draw sprites on both wings at slot 2 with no marker fallback", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const band = defenseWallBandLayout(registry);
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 24);
    const { defenses, scene: s } = harness(5, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("wardStone_"),
      );
    expect(sprites.map((sprite) => sprite.last("setName"))).toEqual([
      ["wardStone_0"],
      ["wardStone_1"],
    ]);
    expect(sprites[0]!.x).toBeLessThan(gate.leftX);
    expect(sprites[1]!.x).toBeGreaterThan(gate.rightX);
    expect(sprites[0]!.y).toBeCloseTo(band.topY + band.tileSize * 0.5);
    expect(sprites[1]!.y).toBeCloseTo(band.topY + band.tileSize * 0.5);
    // South strips face down into the field on this north wall; no flipY.
    expect(sprites[0]!.args[2]).toBe("ward_stones_south_idle");
    expect(sprites[0]!.last("setFlipY")).toBeUndefined();

    // Idle loops on 4 frames at 3 fps.
    defenses.tick(0);
    defenses.tick(1000 / 3);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "ward_stones_south_idle",
      1,
    ]);

    // A wall hit that procs plays the proc clip on both wings at 14 fps.
    defenses.onWallHit(enemy, { x: 0, y: face });
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual(["ward_stones_south_proc", 0]);
    }
    defenses.tick(1000 / 14);
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual(["ward_stones_south_proc", 1]);
    }
    for (let i = 0; i < 4; i++) defenses.tick(1000 / 14);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "ward_stones_south_idle",
      0,
    ]);
    // The right wing returns to its half-loop idle frame.
    expect(sprites[1]!.last("setTexture")).toEqual([
      "ward_stones_south_idle",
      2,
    ]);

    expect(s.made("graphics")).toHaveLength(0);
  });

  it("L5 Ward Stones use the north strips on a south wall", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    applyDefenseMaps(mapsFile, "night-crossroads");
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face - 24);
    const { defenses, scene: s } = harness(5, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("wardStone_"),
      );
    expect(sprites).toHaveLength(2);
    expect(sprites[0]!.args[2]).toBe("ward_stones_north_idle");
    expect(sprites[0]!.last("setFlipY")).toBeUndefined();
    defenses.onWallHit(enemy, { x: 0, y: face });
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual(["ward_stones_north_proc", 0]);
    }
  });

  it("L5 Ward Stones do not play proc when the roll misses", () => {
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 24);
    const { defenses, scene: s } = harness(5, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("wardStone_"),
      );
    defenses.onWallHit(enemy, { x: 0, y: face });
    for (const sprite of sprites) {
      expect(sprite.callsTo("setTexture")).toHaveLength(0);
    }
  });

  it("L6 Witchfire Braziers draw sprites on both wings at slot 3 with no marker fallback", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const band = defenseWallBandLayout(registry);
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 200);
    const { defenses, scene: s } = harness(6, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("witchfireBrazier_"),
      );
    expect(sprites.map((sprite) => sprite.last("setName"))).toEqual([
      ["witchfireBrazier_0"],
      ["witchfireBrazier_1"],
    ]);
    expect(sprites[0]!.x).toBeLessThan(gate.leftX);
    expect(sprites[1]!.x).toBeGreaterThan(gate.rightX);
    expect(sprites[0]!.y).toBeCloseTo(band.topY + band.tileSize * 0.5);
    expect(sprites[1]!.y).toBeCloseTo(band.topY + band.tileSize * 0.5);
    // South strips face down into the field on this north wall; no flipY.
    expect(sprites[0]!.args[2]).toBe("witchfire_braziers_south_idle");
    expect(sprites[0]!.last("setFlipY")).toBeUndefined();

    // Idle loops on 6 frames at 8 fps.
    defenses.tick(1000 / 8);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "witchfire_braziers_south_idle",
      1,
    ]);

    // An enemy inside the band fires a pulse: burst clip on both wings at
    // 12 fps, then back to idle.
    enemy.sprite.y = face + 30;
    defenses.tick(0);
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual([
        "witchfire_braziers_south_burst",
        0,
      ]);
    }
    defenses.tick(1000 / 12);
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual([
        "witchfire_braziers_south_burst",
        1,
      ]);
    }
    for (let i = 0; i < 5; i++) defenses.tick(1000 / 12);
    expect(sprites[0]!.last("setTexture")).toEqual([
      "witchfire_braziers_south_idle",
      0,
    ]);
    // The right wing returns to its half-loop idle frame.
    expect(sprites[1]!.last("setTexture")).toEqual([
      "witchfire_braziers_south_idle",
      3,
    ]);

    expect(s.made("graphics")).toHaveLength(0);
  });

  it("L6 Witchfire Braziers use the north strips on a south wall", () => {
    applyDefenseMaps(mapsFile, "night-crossroads");
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face - 30);
    const { defenses, scene: s } = harness(6, [enemy]);
    const sprites = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("witchfireBrazier_"),
      );
    expect(sprites).toHaveLength(2);
    expect(sprites[0]!.args[2]).toBe("witchfire_braziers_north_idle");
    defenses.tick(0);
    for (const sprite of sprites) {
      expect(sprite.last("setTexture")).toEqual([
        "witchfire_braziers_north_burst",
        0,
      ]);
    }
  });

  it("L8 Scorched Ground slows only enemies on its tile rows", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const step = defenseGroundTileStep(registry);
    const foot = defenseWallFootY(registry);
    const field = defenseFieldTiles();
    const onScorch = makeEnemy("hot", 0, foot + step * 0.5);
    const far = makeEnemy(
      "cold",
      0,
      -defenseHalfHeight(registry) + step * (field.rows - 1.5),
    );
    const enemies = [onScorch, far];
    const { defenses, scene: s } = harness(8, enemies);
    defenses.tick(0);
    expect(onScorch.terrainSlowPct).toBe(20);
    expect(far.terrainSlowPct).toBe(0);
    // The old Graphics overlay is gone: no char fill or ember flecks are drawn.
    const scorchedGraphics = s
      .made("graphics")
      .filter((g) =>
        g
          .callsTo("fillStyle")
          .some((args) => args[0] === 0x17120e || args[0] === 0xff7a2a),
      );
    expect(scorchedGraphics).toHaveLength(0);
  });

  it("L8 Scorched Ground draws floor tiles on grass and road tiles on road", () => {
    const { defenses, scene: s } = harness(8, []);
    const registry = s.registry as unknown as Phaser.Data.DataManager;
    const step = defenseGroundTileStep(registry);
    const field = defenseFieldTiles();
    const originX = -defenseHalfWidth(registry);
    const originY = -defenseHalfHeight(registry);
    const tiles = s
      .made("image")
      .filter((image) =>
        String(image.last("setName")?.[0]).startsWith("scorchedGroundTile_"),
      );
    // 4 scorched rows across the whole field width.
    expect(tiles).toHaveLength(field.cols * 4);
    const rows = new Set<number>();
    for (const tile of tiles) {
      const col = Math.round((tile.x - originX) / step - 0.5);
      const row = Math.round((tile.y - originY) / step - 0.5);
      rows.add(row);
      const key = String(tile.args[2]);
      // The night-road lane covers columns 2 to 6 (half-covered edges count).
      const road = col >= 2 && col <= 6;
      expect(key, `${col},${row}`).toMatch(
        road
          ? /^scorched_ground_tile_0[23](_edge)?$/
          : /^scorched_ground_tile_0[01](_edge)?$/,
      );
      expect(tile.last("setDisplaySize")).toEqual([step, step]);
      expect(tile.last("setDepth")).toEqual([-7]);
    }
    expect(rows.size).toBe(4);

    const embers = s
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("scorchedGroundEmber_"),
      );
    expect(embers).toHaveLength(field.cols * 4);
    for (const ember of embers) {
      expect(ember.args[2]).toBe("scorched_ground_ember");
      expect(ember.last("setDepth")).toEqual([-7]);
    }
    // The ember overlay loops on 4 frames at 4 fps with a phase per cell.
    defenses.tick(250);
    for (const ember of embers) {
      expect(ember.last("setFrame")).toEqual([(1 + Number(ember.args[3])) % 4]);
    }
    defenses.tick(750);
    for (const ember of embers) {
      expect(ember.last("setFrame")).toEqual([Number(ember.args[3])]);
    }
  });

  it("L8 Scorched Ground uses road tiles on the south-wall road columns", () => {
    applyDefenseMaps(mapsFile, "night-crossroads");
    const { scene: s } = harness(8, []);
    const registry = s.registry as unknown as Phaser.Data.DataManager;
    const step = defenseGroundTileStep(registry);
    const field = defenseFieldTiles();
    const originX = -defenseHalfWidth(registry);
    const originY = -defenseHalfHeight(registry);
    const tiles = s
      .made("image")
      .filter((image) =>
        String(image.last("setName")?.[0]).startsWith("scorchedGroundTile_"),
      );
    expect(tiles).toHaveLength(field.cols * 4);
    const scorchedRows = new Set<number>();
    for (const tile of tiles) {
      const col = Math.round((tile.x - originX) / step - 0.5);
      const row = Math.round((tile.y - originY) / step - 0.5);
      scorchedRows.add(row);
      // The crossroads vertical lane covers columns 4 to 8.
      const road = col >= 4 && col <= 8;
      expect(String(tile.args[2]), `${col},${row}`).toMatch(
        road
          ? /^scorched_ground_tile_0[23](_edge)?$/
          : /^scorched_ground_tile_0[01](_edge)?$/,
      );
    }
    // The south wall scorches the four rows directly above the wall foot.
    const sorted = [...scorchedRows].sort((a, b) => a - b);
    expect(sorted).toHaveLength(4);
    for (let i = 1; i < sorted.length; i++) {
      expect(sorted[i]).toBe(sorted[i - 1]! + 1);
    }
    const foot = defenseWallFootY(registry);
    const bottom = originY + (sorted[3]! + 1) * step;
    expect(bottom).toBeLessThanOrEqual(foot);
    expect(foot - bottom).toBeLessThan(step);
  });

  it.each([
    [4, "tier2"],
    [8, "tier3"],
  ] as const)(
    "L%i sentry fire clips finish before the next shot",
    (level, tier) => {
      const scene = fakeScene();
      const registry = scene.registry as unknown as Phaser.Data.DataManager;
      const gate = defenseGateSpan(registry);
      const face = northWallAttackY(registry);
      const target = makeEnemy("target", gate.centerX, face + 24, {
        damageable: {
          id: "target",
          hp: 1e9,
          maxHp: 1e9,
          alive: true,
          team: "enemy",
        },
      });
      const { defenses, scene: s } = harness(level, [target]);
      for (let t = 0; t < 2000; t += 20) defenses.tick(20);
      const calls = s.made("sprite")[0]?.callsTo("setTexture") ?? [];
      const fire = calls.filter(([key]) => String(key).endsWith("_fire"));
      expect(
        fire.every(([key]) => String(key).includes(`wall_sentry_${tier}_`)),
      ).toBe(true);
      // Two full 10-frame clips play back to back with no cut.
      const expected = Array.from({ length: 20 }, (_, i) => i % 10);
      expect(fire.slice(0, 20).map(([, frame]) => frame)).toEqual(expected);
      // The clip ends before the next shot, so idle resumes between shots.
      expect(calls.some(([key]) => String(key).endsWith("_idle"))).toBe(true);
    },
  );

  it("Rallying Cry at L8 queues sentry shots behind the fire clip", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemies = [-8, 0, 8].map((dx, i) =>
      makeEnemy(`e${i}`, gate.centerX + dx, face + 24, {
        damageable: {
          id: `e${i}`,
          hp: 1e9,
          maxHp: 1e9,
          alive: true,
          team: "enemy",
        },
      }),
    );
    const { defenses, scene: s } = harness(8, enemies);
    for (let t = 0; t < 1800; t += 20) defenses.tick(20);
    expect(defenses.isRallyActive()).toBe(true);
    expectSentryClips(s, 2, "tier3");
  });

  it("Rallying Cry fires once per night and cuts cooldowns while it holds", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemies: EnemyInstance[] = [];
    const { defenses } = harness(7, enemies);
    const addCrowd = () => {
      for (let i = 0; i < 3; i++) {
        enemies.push(makeEnemy(`e${i}`, gate.centerX + (i - 1) * 8, face + 24));
      }
    };
    addCrowd();
    defenses.tick(0);
    expect(defenses.isRallyActive()).toBe(true);

    // Lone target outside pitch/brazier reach but inside sentry range (200).
    enemies.length = 0;
    const lone = makeEnemy("lone", gate.centerX, face + 100);
    enemies.push(lone);
    const hp0 = lone.damageable.hp;
    // Sentry cooldown 800 ms; rally (+40%) turns 500 ms of real time into 700 ms.
    defenses.tick(500);
    expect(lone.damageable.hp).toBe(hp0);
    defenses.tick(80);
    expect(lone.damageable.hp).toBeLessThan(hp0);

    // Let the 20 s rally expire with the field empty, then bring a new crowd:
    // rally must not fire again.
    enemies.length = 0;
    defenses.tick(20000);
    expect(defenses.isRallyActive()).toBe(false);
    addCrowd();
    defenses.tick(1);
    expect(defenses.isRallyActive()).toBe(false);

    // Without the buff, a fresh sentry target needs the full 800 ms.
    enemies.length = 0;
    const late = makeEnemy("late", gate.centerX, face + 100);
    enemies.push(late);
    defenses.tick(1);
    const lateHp = late.damageable.hp;
    defenses.tick(600);
    expect(late.damageable.hp).toBe(lateHp);
    defenses.tick(200);
    expect(late.damageable.hp).toBeLessThan(lateHp);
  });

  it("Rallying Cry counts wall-face bodies, not ranged bodies standing back", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemies = [
      makeEnemy("a", 0, face + 24),
      withWallRanges(
        makeEnemy("archer", 24, face + 120, {
          behavior: "arrowRainArcher",
        }),
        34,
        42,
      ),
    ];
    const { defenses } = harness(7, enemies);
    defenses.tick(0);
    expect(defenses.isRallyActive()).toBe(false);
    enemies.pop();
    enemies.push(makeEnemy("c", 24, face + 24));
    defenses.tick(1);
    expect(defenses.isRallyActive()).toBe(true);
  });

  it("L5 Ward Stones stun ranged shooters and shove melee attackers", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const shooter = makeEnemy("archer", 0, face + 24, {
      behavior: "arrowRainArcher",
    });
    const brute = makeEnemy("brute", 0, face + 24);
    const enemies = [shooter, brute];
    const { defenses, status } = harness(5, enemies);
    defenses.onWallHit(shooter, { x: 0, y: face });
    expect(status.isStunned("archer")).toBe(true);
    defenses.onWallHit(brute, { x: 0, y: face });
    expect(Math.hypot(brute.knockbackVx, brute.knockbackVy)).toBeGreaterThan(0);
    // A roll above the 25% chance does nothing.
    vi.spyOn(Math, "random").mockReturnValue(0.99);
    const missed = makeEnemy("miss", 0, face + 24, {
      behavior: "arrowRainArcher",
    });
    enemies.push(missed);
    defenses.onWallHit(missed, { x: 0, y: face });
    expect(status.isStunned("miss")).toBe(false);
  });

  it("L10 Beacon Flare stuns wall-face enemies once below 25% wall HP", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const grunt = makeEnemy("grunt", 0, face + 24);
    const boss = makeEnemy("boss", 50, face + 24, { elite: true });
    const enemies = [grunt, boss];
    const { defenses, status, setWallHp } = harness(10, enemies);
    defenses.tick(1);
    expect(status.isStunned("grunt")).toBe(false);
    expect(status.isStunned("boss")).toBe(false);
    const bossKbBefore = Math.hypot(boss.knockbackVx, boss.knockbackVy);
    // Fresh bodies that took no earlier scorpion knockback: a normal heavy
    // unit (Artillery weight 630) and an elite boss.
    const heavy = makeEnemy("heavy", -40, face + 24, { weight: 630 });
    const freshBoss = makeEnemy("freshBoss", 90, face + 24, {
      elite: true,
    });
    enemies.push(heavy, freshBoss);
    setWallHp(20);
    defenses.tick(1);
    expect(status.isStunned("grunt")).toBe(true);
    expect(status.isStunned("boss")).toBe(true);
    expect(Math.hypot(heavy.knockbackVx, heavy.knockbackVy)).toBeGreaterThan(0);
    expect(Math.hypot(freshBoss.knockbackVx, freshBoss.knockbackVy)).toBe(0);
    // Bosses are stunned for 0.8 s; normal bodies for 2 s.
    status.tick(810);
    expect(status.isStunned("boss")).toBe(false);
    expect(status.isStunned("grunt")).toBe(true);
    // Bosses take no Beacon knockback.
    expect(Math.hypot(boss.knockbackVx, boss.knockbackVy)).toBe(bossKbBefore);
  });

  it("wall-face contact follows each body's wall standoff", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    // Slow Siege t5 has hitRange 62 / triggerRange 72 -> standoff 60 + 8.
    const siege = withWallRanges(
      makeEnemy("siege", 0, face + 68, { behavior: "wallSiege" }),
      62,
      72,
    );
    const archer = withWallRanges(
      makeEnemy("archer", 0, face + 120, {
        behavior: "arrowRainArcher",
      }),
      34,
      42,
    );
    const enemies = [siege, archer];
    const { defenses, status, setWallHp } = harness(10, enemies);
    setWallHp(20);
    defenses.tick(1);
    expect(status.isStunned("siege")).toBe(true);
    expect(status.isStunned("archer")).toBe(false);
  });

  it("L6 Wall Scorpion roots and knocks back targets", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("rooted", gate.centerX, face + 24);
    const enemies = [enemy];
    const { defenses, status } = harness(6, enemies);
    defenses.tick(0);
    expect(status.isRooted("rooted")).toBe(true);
    expect(Math.hypot(enemy.knockbackVx, enemy.knockbackVy)).toBeGreaterThan(0);
  });

  it("L5 pitch burn and L6 brazier burn tick damage after the pulse", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemy5 = makeEnemy("burn5", gate.centerX, face + 24);
    const hit5 = harness(5, [enemy5]);
    hit5.defenses.tick(0);
    const afterPulse = enemy5.damageable.hp;
    hit5.defenses.tick(500);
    expect(enemy5.damageable.hp).toBeLessThan(afterPulse);

    const enemy6 = makeEnemy("burn6", gate.centerX, face + 24);
    const hit6 = harness(6, [enemy6]);
    hit6.defenses.tick(0);
    const afterBrazier = enemy6.damageable.hp;
    hit6.defenses.tick(250);
    hit6.defenses.tick(250);
    expect(enemy6.damageable.hp).toBeLessThan(afterBrazier);
  });

  it("L9 Boiling Pitch marks targets for bonus Sentry damage", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("marked", gate.centerX, face + 24);
    const { defenses } = harness(9, [enemy]);
    defenses.tick(0);
    const beforeVolley = enemy.damageable.hp;
    defenses.tick(700);
    expect(enemy.damageable.hp).toBeLessThan(beforeVolley);
  });

  it("treats a save with no wall level as level 0", () => {
    const { defenses, scene } = harness(undefined, []);
    defenses.tick(0);
    expect(scene.made("sprite")).toHaveLength(0);
    expect(defenses.isRallyActive()).toBe(false);
  });

  it("fires a scorpion bolt at a target standing on its emitter", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const step = defenseGroundTileStep(registry);
    const enemy = makeEnemy(
      "point",
      gate.leftX - step * 0.5,
      face - step * 0.25,
    );
    const { defenses } = harness(3, [enemy]);
    defenses.tick(0);
    expect(enemy.damageable.hp).toBeLessThan(500);
  });

  it("skips burn ticks on an enemy that is already dead", () => {
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("burned", 0, face + 24);
    const { defenses } = harness(6, [enemy]);
    defenses.tick(0);
    enemy.damageable.alive = false;
    const hp = enemy.damageable.hp;
    defenses.tick(250);
    expect(enemy.damageable.hp).toBe(hp);
  });

  it("guards zero rows, zero damage, zero burn and zero knockback", () => {
    const raw = structuredClone(wallDefensesRaw);
    raw.scorched_ground!.tiers[0]!.rows = 0;
    raw.pitch_spouts!.tiers[1]!.damage = 0;
    raw.pitch_spouts!.tiers[1]!.burnTickDamage = 0;
    raw.pitch_spouts!.tiers[1]!.burnMs = 1000;
    raw.witchfire_braziers!.tiers[0]!.burnDps = 0;
    raw.ward_stones!.tiers[0]!.knockbackWu = 0;
    raw.ward_stones!.tiers[0]!.bossKnockbackWu = 0;
    setWallDefensesConfig(normalizeWallDefenses(raw));
    vi.spyOn(Math, "random").mockReturnValue(0);
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("guarded", 0, face + 24);
    const { defenses, scene: s } = harness(8, [enemy]);
    // No scorched rows means no scorched tile images are drawn.
    const tiles = s
      .made("image")
      .filter((image) =>
        String(image.last("setName")?.[0]).startsWith("scorchedGroundTile_"),
      );
    expect(tiles).toHaveLength(0);
    // Zero-damage pitch pulse, zero burn tick damage and a zero-DPS burn.
    defenses.tick(0);
    defenses.tick(500);
    // A melee wall hit with zero knockback does not shove the attacker.
    enemy.knockbackVx = 0;
    enemy.knockbackVy = 0;
    defenses.onWallHit(enemy, { x: 0, y: face });
    expect(Math.hypot(enemy.knockbackVx, enemy.knockbackVy)).toBe(0);
    expect(enemy.damageable.alive).toBe(true);
  });

  it("Ward Stones use reduced boss stun and knockback only for elites", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const scene = fakeScene();
    const registry = scene.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const bossArcher = makeEnemy("bossArcher", 0, face + 24, {
      behavior: "arrowRainArcher",
      elite: true,
      weight: 320,
    });
    const heavyArcher = makeEnemy("heavyArcher", 0, face + 24, {
      behavior: "stationaryRanged",
      weight: 630,
    });
    const bossMelee = makeEnemy("bossMelee", 0, face + 24, {
      elite: true,
      weight: 320,
    });
    const heavyMelee = makeEnemy("heavyMelee", 0, face + 24, { weight: 630 });
    const hybridArcher = makeEnemy("hybridArcher", 0, face + 24, {
      behavior: "rangedHybrid",
    });
    const enemies = [
      bossArcher,
      heavyArcher,
      bossMelee,
      heavyMelee,
      hybridArcher,
    ];
    const { defenses, status } = harness(5, enemies);
    defenses.onWallHit(bossArcher, { x: 0, y: face });
    defenses.onWallHit(heavyArcher, { x: 0, y: face });
    defenses.onWallHit(hybridArcher, { x: 0, y: face });
    expect(status.isStunned("bossArcher")).toBe(true);
    expect(status.isStunned("heavyArcher")).toBe(true);
    expect(status.isStunned("hybridArcher")).toBe(true);
    status.tick(760);
    expect(status.isStunned("bossArcher")).toBe(false);
    expect(status.isStunned("heavyArcher")).toBe(true);
    expect(status.isStunned("hybridArcher")).toBe(true);
    defenses.onWallHit(bossMelee, { x: 0, y: face });
    defenses.onWallHit(heavyMelee, { x: 0, y: face });
    const bossKb = Math.hypot(bossMelee.knockbackVx, bossMelee.knockbackVy);
    const heavyKb = Math.hypot(heavyMelee.knockbackVx, heavyMelee.knockbackVy);
    expect(bossKb).toBeGreaterThan(0);
    expect(heavyKb).toBeGreaterThan(bossKb);
  });

  it("L1 Twin Sentries create both sprites even when textures are missing", () => {
    const { scene } = harness(1, []);
    const sprites = scene
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("wallSentry_"),
      );
    expect(sprites.map((sprite) => sprite.last("setName"))).toEqual([
      ["wallSentry_0"],
      ["wallSentry_1"],
    ]);
    expect(sprites[0]!.args[2]).toBe("wall_sentry_tier1_south_idle");
  });

  it("switches the sentries to the broken clip while the wall is down", () => {
    const registry = fakeScene().registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 24);
    const { defenses, setWallHp, scene } = harness(1, [enemy]);
    const left = scene.made("sprite")[0]!;
    setWallHp(0);
    defenses.tick(0);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "south", "broken"),
      0,
    ]);
    // A fallen wall keeps the sentries from firing.
    expect(enemy.damageable.hp).toBe(500);
    enemy.sprite.x = 5000;
    enemy.sprite.y = 5000;
    setWallHp(100);
    defenses.tick(0);
    expect(left.last("setTexture")).toEqual([
      wallSentryTextureKey("tier1", "south", "idle"),
      0,
    ]);
  });

  it("a wall fall with no defense unlocked does nothing", () => {
    const { defenses, setWallHp } = harness(0, []);
    setWallHp(0);
    defenses.tick(0);
  });

  it("switches every unlocked defense and the scorched ground to the broken state", () => {
    const probe = fakeScene();
    const registry = probe.registry as unknown as Phaser.Data.DataManager;
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("e1", 0, face + 24);
    const { defenses, setWallHp, scene } = harness(10, [enemy]);
    const byName = (prefix: string) =>
      scene
        .made("sprite")
        .filter((sprite) =>
          String(sprite.last("setName")?.[0]).startsWith(prefix),
        );
    const one = (prefix: string) => {
      const found = byName(prefix)[0];
      if (!found) {
        throw new Error(
          `missing ${prefix}; sprites: ${scene
            .made("sprite")
            .map((sprite) => String(sprite.last("setName")?.[0]))
            .join(", ")}`,
        );
      }
      return found;
    };
    const sentry = one("wallSentry_");
    const scorpion = one("wallScorpion_");
    const pitch = one("pitchSpout_");
    const ward = one("wardStone_");
    const brazier = one("witchfireBrazier_");
    const rally = one("rallyingCry_");
    const beacon = one("beaconFlare_");
    const tiles = scene
      .made("image")
      .filter((image) =>
        String(image.last("setName")?.[0]).startsWith("scorchedGroundTile_"),
      );
    const embers = byName("scorchedGroundEmber_");
    // A wall hit procs Ward Stones so the rally/spent and proc states exist.
    vi.spyOn(Math, "random").mockReturnValue(0);
    defenses.onWallHit(enemy, { x: 0, y: face });
    defenses.tick(0);
    setWallHp(0);
    defenses.tick(0);
    for (const [sprite, ending] of [
      [sentry, "_broken"],
      [scorpion, "_broken"],
      [pitch, "_broken"],
      [ward, "_broken"],
      [brazier, "_broken"],
      [rally, "_broken"],
      [beacon, "_broken"],
    ] as const) {
      expect(String(sprite.last("setTexture")?.[0]).endsWith(ending)).toBe(
        true,
      );
    }
    for (const tile of tiles) {
      expect(tile.last("setTint")).toEqual([0x6b6b6b]);
    }
    for (const ember of embers) {
      expect(ember.last("setVisible")).toEqual([false]);
    }
    const frameBefore = embers[0]!.last("setFrame");
    defenses.tick(250);
    expect(embers[0]!.last("setFrame")).toEqual(frameBefore);
    // A standing wall restores the threats and the embers.
    setWallHp(100);
    defenses.tick(0);
    // The sentry goes back to its last idle direction, not the broken frame.
    expect(
      String(sentry.last("setTexture")?.[0]).startsWith("wall_sentry_tier3_"),
    ).toBe(true);
    expect(String(sentry.last("setTexture")?.[0]).endsWith("_idle")).toBe(true);
    for (const tile of tiles) {
      expect(tile.last("clearTint")).toBeDefined();
    }
    for (const ember of embers) {
      expect(ember.last("setVisible")).toEqual([true]);
    }
  });

  it("L10 Beacon Flare draws one gate-center sprite and flares when it triggers", () => {
    const probe = fakeScene();
    const registry = probe.registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const band = defenseWallBandLayout(registry);
    const face = northWallAttackY(registry);
    const enemy = makeEnemy("grunt", gate.centerX, face + 24);
    const { defenses, setWallHp, scene } = harness(10, [enemy], {
      audio: ["sfx_beacon_flare_01"],
    });
    const sprites = scene
      .made("sprite")
      .filter((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("beaconFlare_"),
      );
    expect(sprites.map((sprite) => sprite.last("setName"))).toEqual([
      ["beaconFlare_0"],
    ]);
    const flare = sprites[0]!;
    expect(flare.x).toBeCloseTo(gate.centerX);
    expect(flare.y).toBeCloseTo(band.topY + band.tileSize * 0.72);
    // South strips face down into the field on this north wall; no flipY.
    expect(flare.args[2]).toBe(beaconFlareTextureKey("south", "idle"));
    expect(flare.last("setFlipY")).toBeUndefined();

    // Idle loops on 6 frames at 5 fps.
    defenses.tick(1000 / 5);
    expect(flare.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "idle"),
      1,
    ]);

    // Below 25% wall HP the flare clip plays once on 8 frames at 12 fps.
    setWallHp(20);
    defenses.tick(0);
    expect(flare.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "flare"),
      0,
    ]);
    expect(scene.sound.play).toHaveBeenCalledWith(
      "sfx_beacon_flare_01",
      expect.anything(),
    );
    defenses.tick(1000 / 12);
    expect(flare.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "flare"),
      1,
    ]);
    for (let i = 0; i < 7; i++) defenses.tick(1000 / 12);
    // After the flare, the dimmed cooldown clip plays before idle returns.
    expect(flare.last("setTexture")?.[0]).toBe(
      beaconFlareTextureKey("south", "cooldown"),
    );
    for (let i = 0; i < 3; i++) defenses.tick(1000 / 6);
    // The dim cooldown frame holds for the rest of the night (spent).
    expect(flare.last("setTexture")).toEqual([
      beaconFlareTextureKey("south", "cooldown"),
      3,
    ]);
    // The flash FX washes the wall face and draws a stun ring at the gate.
    const flash = scene
      .made("rectangle")
      .find((go) => go.last("setName")?.[0] === "beaconFlareFlash");
    const ring = scene
      .made("ellipse")
      .find((go) => go.last("setName")?.[0] === "beaconFlareRing");
    expect(flash).toBeDefined();
    expect(ring).toBeDefined();
    expect(flash!.x).toBeCloseTo(gate.centerX);
    expect(ring!.x).toBeCloseTo(gate.centerX);
    const ringStroke = ring!.last("setStrokeStyle");
    expect(ringStroke?.[0]).toBe(3);
    // Both FX are destroyed by short delayed calls (other timers are 90 ms).
    const fxTimers = scene.delayed.filter(
      (d) => d.delay === 160 || d.delay === 240,
    );
    expect(fxTimers.map((d) => d.delay)).toEqual([160, 240]);
    for (const timer of fxTimers) timer.fn();
    expect(flash!.destroyed).toBe(true);
    expect(ring!.destroyed).toBe(true);
  });

  it("L10 Beacon Flare uses the north strips on a south wall", () => {
    applyDefenseMaps(mapsFile, "night-crossroads");
    const { scene } = harness(10, []);
    const flare = scene
      .made("sprite")
      .find((sprite) =>
        String(sprite.last("setName")?.[0]).startsWith("beaconFlare_"),
      );
    expect(flare).toBeDefined();
    expect(flare!.args[2]).toBe(beaconFlareTextureKey("north", "idle"));
    expect(flare!.last("setFlipY")).toBeUndefined();
  });

  it("plays one sound cue for each wall-defense clip start", () => {
    vi.spyOn(Math, "random").mockReturnValue(0);
    const audio = WALL_DEFENSE_SFX_ASSETS.map((asset) => asset.key);
    const registry = fakeScene().registry as unknown as Phaser.Data.DataManager;
    const gate = defenseGateSpan(registry);
    const face = northWallAttackY(registry);
    const enemies = [-8, 0, 8].map((dx, i) =>
      makeEnemy(`cue${i}`, gate.centerX + dx, face + 24, {
        damageable: {
          id: `cue${i}`,
          hp: 1e9,
          maxHp: 1e9,
          alive: true,
          team: "enemy",
        },
      }),
    );
    const { defenses, scene, setWallHp } = harness(10, enemies, { audio });
    defenses.tick(1);
    defenses.onWallHit(enemies[0]!, { x: 0, y: face });
    setWallHp(20);
    defenses.tick(1);
    const played = scene.sound.play.mock.calls.map(([key]) => key);
    for (const asset of WALL_DEFENSE_SFX_ASSETS) {
      expect(
        played.filter((key) => key === asset.key),
        asset.key,
      ).toHaveLength(1);
    }
  });
});
