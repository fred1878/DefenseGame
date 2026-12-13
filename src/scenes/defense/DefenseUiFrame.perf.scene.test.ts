import Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { bootPublicConfigFixtures } from "../../test/bootPublicConfig";
import { bootHeadlessGame } from "../../test/scene/phaserHarness";
import {
  createEnemyNameplate,
  type EnemyNameplate,
} from "../../ui/hud/enemyNameplate";
import { syncDefenseEnemyNameplates } from "./DefenseEnemyTick";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { DamageNumberFx } from "./DamageNumberFx";
import { DefenseDebugOverlays } from "./DefenseDebugOverlays";
import { buildNavGrid } from "../../pathfinding/grid";
import { DEFENSE_MAP } from "../../config";
import type { EnemyInstance } from "../../entities/Enemy";
import { mockEnemyInstance } from "../../test/testEnemyInstance";

/**
 * Per-frame UI cost of the defense night with a real Phaser scene graph
 * (headless renderer): nameplate sync, damage-number poses and debug overlays.
 * Opt-in: `npm run perf` (PERF=1). Compare on the same machine only.
 *
 * Each row prints the median frame and the worst frame; a median hides the one
 * frame a player feels.
 *
 * What this does *not* cover: GPU/canvas batch upload and rasterisation of the
 * display list. HEADLESS still runs the expensive CPU parts — a canvas
 * Text.setText re-rasterises its own texture (plate labels are BitmapText and
 * skip that), Graphics rebuilds its command buffer — which is the work
 * `update()` does; the render pass is a separate budget.
 */
const enabled = process.env.PERF === "1";

/** Median and worst frame (ms) over the timed rounds; warm-up is not timed. */
function frameStats(
  run: (frame: number) => void,
  frames: number,
): { median: number; max: number } {
  const samples: number[] = [];
  for (let round = 0; round < 5; round++) {
    for (let f = 0; f < 10; f++) run(f); // warm-up
    for (let f = 0; f < frames; f++) {
      const t0 = performance.now();
      run(f);
      samples.push(performance.now() - t0);
    }
  }
  samples.sort((a, b) => a - b);
  return {
    median: Number(samples[Math.floor(samples.length / 2)]!.toFixed(4)),
    max: Number(samples[samples.length - 1]!.toFixed(4)),
  };
}

/**
 * Minimal enemy surface `syncDefenseEnemyNameplates` touches (sprite stays put).
 * Built through `mockEnemyInstance` so it carries the shipped `combatTuning`:
 * the facing pass reads `combatTuning.melee` for the swing-phased clips, and a
 * hand-built literal without it threw before the UI rows could be timed.
 */
function benchEnemy(
  scene: Phaser.Scene,
  x: number,
  y: number,
  plate: EnemyNameplate,
  hp: number,
): EnemyInstance {
  return mockEnemyInstance({
    behavior: "meleeChaser",
    defId: "grunt",
    id: `e${x}`,
    textureKey: "enemy_grunt",
    cardinalFacing: "s",
    sprite: {
      x,
      y,
      body: { velocity: { x: 0, y: 0 } },
      texture: { key: "enemy_grunt_s" },
      scene,
    } as unknown as EnemyInstance["sprite"],
    damageable: { id: `e${x}`, hp, maxHp: 100, alive: true, team: "enemy" },
    nameplate: plate,
  });
}

describe.skipIf(!enabled)("defense UI frame perf", () => {
  it("reports median ms per frame for nameplates, damage numbers and overlays", async () => {
    bootPublicConfigFixtures();
    const h = await bootHeadlessGame({ type: Phaser.HEADLESS });
    class BenchScene extends Phaser.Scene {
      constructor() {
        super("UiBench");
      }
    }
    h.game.scene.add("UiBench", BenchScene, true);
    for (let i = 0; i < 20 && !h.game.scene.isActive("UiBench"); i++) h.step(1);
    const scene = h.game.scene.getScene("UiBench") as Phaser.Scene;
    h.step(1);

    // 120 enemies: the night's worst case is ~113.
    const staticEnemies: EnemyInstance[] = [];
    const churningEnemies: EnemyInstance[] = [];
    for (let i = 0; i < 120; i++) {
      const x = (i % 12) * 40 - 240;
      const y = Math.floor(i / 12) * 40 - 200;
      const still = createEnemyNameplate(scene, x, y, "Grunt", 24);
      const churn = createEnemyNameplate(scene, x, y, "Grunt", 24);
      staticEnemies.push(benchEnemy(scene, x, y, still, 100));
      churningEnemies.push(benchEnemy(scene, x, y, churn, 100));
    }

    // Guarded path: HP never changes, so only the plate transform is written.
    const nameplatesStatic = frameStats(() => {
      for (const e of staticEnemies) e.sprite.x += 0.05;
      syncDefenseEnemyNameplates(staticEnemies, scene.registry);
    }, 120);

    // Unguarded path: HP moves every frame, which forces the Graphics repaint
    // and the HP text re-rasterisation the ratio guard now skips.
    const nameplatesChurning = frameStats((frame) => {
      for (const e of churningEnemies) {
        e.damageable.hp = 20 + ((frame * 7) % 80);
      }
      syncDefenseEnemyNameplates(churningEnemies, scene.registry);
    }, 120);

    // Damage numbers: shipped config has them on (maxActive 32). The clock is
    // frozen inside the timed loop, so every floater stays alive and each frame
    // pays the per-number pose work (`update`), not spawn/expiry.
    const damageCfg = damageNumbersConfig();
    const count = Math.min(damageCfg.maxActive, 20);
    const damage = new DamageNumberFx(scene);
    const floaters = Array.from({ length: count }, (_, i) => ({
      x: i * 10,
      y: 0,
      displayHeight: 24,
    }));
    for (let i = 0; i < floaters.length; i++) {
      damage.float(`e${i}`, floaters[i]!, 10 + i, "physical");
    }
    const damageOn = frameStats(() => damage.update(), 120);
    // A busy AoE frame: all numbers on screen take new damage and re-text.
    const damageRetext = frameStats((frame) => {
      for (let i = 0; i < floaters.length; i++) {
        damage.float(
          `e${i}`,
          floaters[i]!,
          10 + ((frame * 3 + i) % 40),
          "physical",
        );
      }
      damage.update();
    }, 120);
    // Same again at full maxActive to show how the per-frame pose cost scales.
    const damageFull = new DamageNumberFx(scene);
    for (let i = 0; i < damageCfg.maxActive; i++) {
      damageFull.float(`f${i}`, floaters[i % count]!, 10 + i, "physical");
    }
    const damageMax = frameStats(() => damageFull.update(), 120);
    damage.destroy();
    damageFull.destroy();

    // Feature gate off (`?dmgNum=0`), so update() is a no-op.
    window.history.replaceState({}, "", "/?dmgNum=0");
    const damageOff = new DamageNumberFx(scene);
    const damageDisabled = frameStats(() => damageOff.update(), 120);
    damageOff.destroy();
    window.history.replaceState({}, "", "/");

    // Debug overlays with every flag off (the shipping default).
    const overlays = new DefenseDebugOverlays({
      scene,
      run: {
        focusTapFlash: null,
        player: { sprite: { x: 0, y: 0 } },
        enemies: [],
        projectiles: [],
        enemyProjectiles: [],
        obstacleBlockers: [],
        enemyPathGoals: new Map(),
        stick: { getDirection: () => ({ x: 0, y: 0 }) },
        targeting: { isPointerOverUi: () => false },
      } as never,
      navGrid: () => buildNavGrid([], DEFENSE_MAP.cellSize),
      wu: (n) => n,
      registerWorldDraw: () => undefined,
      registerUiDraw: () => undefined,
    });
    overlays.draw(16);
    const overlaysOff = frameStats(() => overlays.draw(16), 120);

    const rows = {
      nameplatesStatic120: nameplatesStatic,
      nameplatesHpChange120: nameplatesChurning,
      damageNumbers20PoseOnly: damageOn,
      damageNumbers20Retext: damageRetext,
      damageNumbersMaxActive: damageMax,
      damageNumbersDisabled: damageDisabled,
      debugOverlaysOff: overlaysOff,
    };
    process.stdout.write(
      `\ndefense-ui perf (ms/frame): ${JSON.stringify(rows)}\n`,
    );
    for (const stats of Object.values(rows)) {
      expect(stats.median).toBeGreaterThanOrEqual(0);
      expect(stats.max).toBeGreaterThanOrEqual(stats.median);
    }
    h.destroy();
  }, 300_000);
});
