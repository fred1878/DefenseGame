import Phaser from "phaser";
import { DEFENSE_RENDER_DEPTH } from "../../config";
import {
  assertPvfxClipReady,
  PVFX_ANIM,
  PVFX_ICE_SHATTER_ASPECT,
  PVFX_TEXTURE,
  pvfxPackLoaded,
} from "../../content/combatPvfxAssets";
import { worldUnit } from "../../config/worldScale";
import { playConeOfFireIncinerateFx } from "./ConeOfFireIncinerateFx";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";

const SPELL_CONE_FX_DEPTH = DEFENSE_RENDER_DEPTH.playerCombatFx;

/**
 * Cold cone art: two arcs of `ice/ice-shatter` bursts. The near ring sits at
 * 45% of the range and the far ring at 82%, so the bursts fill the wedge from
 * the caster to its tip. Each ring fans three bursts across 70% of the arc.
 */
const COLD_RING_DISTANCE = [0.45, 0.82] as const;
const COLD_RING_SIZE = [0.62, 0.8] as const;
const COLD_RING_ALPHA = [0.95, 0.75] as const;
const COLD_FAN_BURSTS = 3;
const COLD_FAN_SPREAD = 0.7;

/** Fallback wedge, drawn only when the PVFX pack is not loaded. */
const CONE_FILL = 0xff6622;
const CONE_EDGE = 0xff4422;
const CONE_FX_HOLD_MS = 320;

export type SpellConeStyle = "fire" | "frost" | (string & {});

/**
 * Shape a spell cone with real art: three incinerate streams for fire and a
 * fan of ice shatter bursts for frost. Other damage types and builds without
 * the PVFX pack keep the procedural wedge.
 */
export function showSpellConeFx(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  coneArcDeg: number,
  style: SpellConeStyle = "frost",
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  if (!pvfxPackLoaded(scene)) {
    showConeWedge(scene, originX, originY, facingRad, coneRangeWu, coneArcDeg);
    return;
  }
  if (style === "fire") {
    playConeOfFireIncinerateFx(
      scene,
      originX,
      originY,
      facingRad,
      coneRangeWu,
      registerWorldDraw,
    );
    return;
  }
  if (style === "frost") {
    showColdConeArt(
      scene,
      originX,
      originY,
      facingRad,
      coneRangeWu,
      coneArcDeg,
      registerWorldDraw,
    );
    return;
  }
  showConeWedge(scene, originX, originY, facingRad, coneRangeWu, coneArcDeg);
}

function showColdConeArt(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  coneArcDeg: number,
  registerWorldDraw?: (go: Phaser.GameObjects.GameObject) => void,
): void {
  assertPvfxClipReady(
    scene,
    PVFX_TEXTURE.iceShatter,
    PVFX_ANIM.iceShatterRelease,
    "cone_of_cold",
  );
  const rangePx = worldUnit(coneRangeWu, scene.registry);
  const halfArc = Phaser.Math.DegToRad(coneArcDeg / 2) * COLD_FAN_SPREAD;
  for (let ring = 0; ring < COLD_RING_DISTANCE.length; ring++) {
    const distance = rangePx * COLD_RING_DISTANCE[ring]!;
    const size = rangePx * COLD_RING_SIZE[ring]!;
    for (let burst = 0; burst < COLD_FAN_BURSTS; burst++) {
      const offset = burst / (COLD_FAN_BURSTS - 1);
      const aim = facingRad + (offset * 2 - 1) * halfArc;
      spawnOneShotSpriteFx(
        scene,
        {
          texture: PVFX_TEXTURE.iceShatter,
          anim: PVFX_ANIM.iceShatterRelease,
          x: originX + Math.cos(aim) * distance,
          y: originY + Math.sin(aim) * distance,
          depth: SPELL_CONE_FX_DEPTH,
          alpha: COLD_RING_ALPHA[ring]!,
          width: size,
          height: size * PVFX_ICE_SHATTER_ASPECT,
          rotationRad: aim,
          blendMode: null,
        },
        registerWorldDraw,
      );
    }
  }
}

function showConeWedge(
  scene: Phaser.Scene,
  originX: number,
  originY: number,
  facingRad: number,
  coneRangeWu: number,
  coneArcDeg: number,
): void {
  const range = worldUnit(coneRangeWu, scene.registry);
  const half = Phaser.Math.DegToRad(coneArcDeg / 2);
  const start = facingRad - half;
  const end = facingRad + half;

  const gfx = scene.add.graphics();
  gfx.setDepth(SPELL_CONE_FX_DEPTH);
  gfx.fillStyle(CONE_FILL, 0.55);
  gfx.beginPath();
  gfx.moveTo(originX, originY);
  gfx.arc(originX, originY, range, start, end, false);
  gfx.closePath();
  gfx.fillPath();
  gfx.lineStyle(2, CONE_EDGE, 0.75);
  gfx.beginPath();
  gfx.moveTo(originX, originY);
  gfx.arc(originX, originY, range, start, end, false);
  gfx.closePath();
  gfx.strokePath();

  const fadeMs = Math.max(120, CONE_FX_HOLD_MS - 60);
  scene.tweens.add({
    targets: gfx,
    alpha: 0,
    duration: fadeMs,
    delay: 50,
    ease: "Quad.easeOut",
    onComplete: () => gfx.destroy(),
  });
}
