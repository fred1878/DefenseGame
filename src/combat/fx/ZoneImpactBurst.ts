import type Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import type { ArrowRainTelegraphPalette } from "./ArrowRainTelegraph";
import { worldDisplayPx } from "../../config/worldScale";

/** How long the landing flash lives after the zone resolves. */
const ZONE_IMPACT_BURST_MS = 260;

/** Core flash radius as a share of the zone radius. */
const ZONE_IMPACT_CORE_SHARE = 0.55;

/** Radial shards that make the flash read as a burst, not just a bright ring. */
const ZONE_IMPACT_SHARDS = 8;

const DEPTH = DEFENSE_RENDER_DEPTH.enemyCombatFx;

type BurstState = { t: number };

/**
 * Short, cheap landing flash for an area zone: one Graphics redrawn by one
 * tween, no textures, no particles. The zone ring has already shown the area,
 * so this only needs to say the blast went off.
 *
 * Same idea as the arrow-rain telegraph's raining frame — brighten the zone
 * and let it go — but drawn as a separate object so it can outlive the
 * telegraph that spawned it.
 */
export function spawnZoneImpactBurst(
  scene: Phaser.Scene,
  zoneX: number,
  zoneY: number,
  zoneRadiusPx: number,
  palette: ArrowRainTelegraphPalette,
): void {
  const gfx = scene.add.graphics();
  gfx.setDepth(DEPTH);

  const state: BurstState = { t: 0 };
  const draw = (): void => {
    drawBurst(gfx, zoneX, zoneY, zoneRadiusPx, palette, state.t);
  };
  draw();

  scene.tweens.add({
    targets: state,
    t: 1,
    duration: ZONE_IMPACT_BURST_MS,
    ease: "Quad.easeOut",
    onUpdate: draw,
    onComplete: () => {
      gfx.clear();
      gfx.destroy();
    },
  });
}

/**
 * One frame of the flash: a fading core, a shock ring that grows a little past
 * the zone edge, and shards between them.
 */
function drawBurst(
  gfx: Phaser.GameObjects.Graphics,
  zoneX: number,
  zoneY: number,
  zoneRadiusPx: number,
  palette: ArrowRainTelegraphPalette,
  t: number,
): void {
  const eased = 1 - (1 - t) * (1 - t);
  const fade = 1 - t;
  gfx.clear();
  gfx.fillStyle(palette.inner, 0.34 * fade);
  gfx.fillCircle(
    zoneX,
    zoneY,
    zoneRadiusPx * ZONE_IMPACT_CORE_SHARE * (1 - 0.2 * eased),
  );
  const actor = worldDisplayPx(1, gfx.scene.registry);
  gfx.lineStyle(4 * actor, palette.stroke, 0.9 * fade);
  gfx.strokeCircle(zoneX, zoneY, zoneRadiusPx * (0.95 + 0.3 * eased));

  const inner = zoneRadiusPx * (0.35 + 0.25 * eased);
  const outer = zoneRadiusPx * (0.85 + 0.3 * eased);
  gfx.lineStyle(3 * actor, palette.stroke, 0.7 * fade);
  for (let i = 0; i < ZONE_IMPACT_SHARDS; i++) {
    const angle = (Math.PI * 2 * i) / ZONE_IMPACT_SHARDS + 0.2;
    gfx.lineBetween(
      zoneX + Math.cos(angle) * inner,
      zoneY + Math.sin(angle) * inner,
      zoneX + Math.cos(angle) * outer,
      zoneY + Math.sin(angle) * outer,
    );
  }
}
