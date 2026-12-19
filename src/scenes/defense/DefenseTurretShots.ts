import type Phaser from "phaser";
import { attachPvfxProjectileFx } from "../../combat/fx/SpellPvfxProjectileFx";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import {
  type PlayerProjectile,
  spawnPlayerProjectile,
} from "../../entities/Projectile";
import type { TurretShot } from "../../structures/structureCombat";
import { getStructuresConfig } from "../../structures/structuresConfig";

export type TurretShotHost = {
  scene: Phaser.Scene;
  /** The run's live projectile list (replaced every frame, so read it at fire time). */
  projectiles: () => PlayerProjectile[];
  wu: (atDefault2x: number) => number;
  registerWorldDraw: (go: Phaser.GameObjects.GameObject) => void;
  nextId: () => string;
};

/**
 * Launch a turret bolt as a player-side projectile: it reuses the shared flight
 * and hit code, but carries `sourceStructureId` so damage uses the "structure"
 * source (no crit, no gear modifiers), skips on-hit procs, flies at the
 * structures' own `turretBoltSpeedWu` and never knocks back.
 */
export function fireTurretShot(
  host: TurretShotHost,
  uid: string,
  shot: TurretShot,
  rangePx: number,
): PlayerProjectile {
  const { scene } = host;
  const arrow = scene.textures.exists(PVFX_TEXTURE.arrowFlight);
  const key = COMBAT_FX_TEXTURE.stoneThrow;
  const p = spawnPlayerProjectile(
    scene,
    shot.fromX,
    shot.fromY,
    shot.angle,
    host.wu(getStructuresConfig().turretBoltSpeedWu),
    shot.damage,
    rangePx * 1.15,
    host.nextId(),
    arrow ? PVFX_TEXTURE.arrowFlight : key,
    "impact",
  );
  p.sourceStructureId = uid;
  if (shot.hits > 1) {
    p.spellBehavior = "pierce";
    p.pierceRemaining = shot.hits - 1;
  }
  // A catapult stone bursts where it lands; the blast is structure-sourced.
  if (shot.blastRadiusWu) {
    p.spellBehavior = "aoe_on_hit";
    p.blastRadiusWu = shot.blastRadiusWu;
  }
  if (arrow) {
    attachPvfxProjectileFx(
      scene,
      p,
      PVFX_TEXTURE.arrowFlight,
      host.registerWorldDraw,
    );
  }
  host.registerWorldDraw(p.sprite);
  host.projectiles().push(p);
  return p;
}
