/**
 * Defense field world-space draw order (higher depth = drawn on top).
 *
 * | Depth | Layer |
 * |-------|-------|
 * | -10 | ground |
 * | -9 | ground decor |
 * | -8 | permanent blast decals (enemy area attacks) |
 * | 1–2 | obstacle colliders (invisible gameplay blockers) |
 * | 2 | floor structures (traps, tar pits) |
 * | 3 | obstacleBlock + floor AoE telegraphs (arrow rain, spell windup) |
 * | 3.5 | caster windup flare (behind the hero) |
 * | 4 | player sprite + spell ground windup |
 * | 5 | enemy sprites |
 * | 6 | obstacle cosmetic sprites (v2 art above entities) |
 * | 7 | projectiles |
 * | 8 | enemy-attached combat FX (swipes, telegraph particles) |
 * | 12 | player attack / spell cone FX |
 * | 13 | wall band on a south wall (drawn over the bodies and player FX behind it) |
 * | 18–19 | player cast bar (world) |
 * | 20 | enemy nameplate + HP bar |
 * | 20.5 | wall / structure hit impact (flash + debris) |
 * | 21 | floating damage numbers |
 */
export const DEFENSE_RENDER_DEPTH = {
  /** Blast scars on the ground: above ground decor, under every entity. */
  groundDecal: -8,
  /** Cosmetic obstacle art — above player/enemy sprites, below projectiles. */
  obstacleRock: 6,
  obstacleBlock: 3,
  /** Solid structures (palisades, turrets): same layer as rocks. */
  structure: 6,
  /** Floor structures (traps, tar): under entities. */
  structureFloor: 2,
  floorTelegraph: 3,
  /** Caster windup flare: behind the hero so his body stays readable. */
  casterWindupFx: 3.5,
  spellGroundTelegraph: 4,
  player: 4,
  enemy: 5,
  projectile: 7,
  enemyCombatFx: 8,
  /**
   * Wall band of a south wall: the wall stands between the camera and the
   * field, so a body at its foot must go behind it, not float on its top face.
   * Kept above `playerCombatFx` so the hero's slashes and cones stay behind the
   * masonry too. A north wall keeps the default depth under the bodies.
   */
  wallBandFront: 13,
  /**
   * Wall / structure impact flash and material debris. Above the enemy
   * nameplates on purpose: attackers stand at the wall, so their plates sit
   * exactly on the impact point and hid the whole effect.
   */
  impactFx: 20.5,
  playerCombatFx: 12,
  castBarBg: 18,
  castBarFill: 19,
  enemyNameplate: 20,
  /** Risen ally HP bar and leash-disposition icon (just above the enemy plate). */
  allyNameplate: 20.02,
  damageNumber: 21,
} as const;

/** Screen-space UI layers in the defense scene (above the world, below modals at 400+). */
export const DEFENSE_UI_DEPTH = {
  /** HUD bar, spell bar and touch controls. */
  hud: 200,
  /** Buttons layered over the HUD (leave endless, return to town). */
  hudOverlayButton: 210,
  /** Night-end buttons and floating consumable messages. */
  nightEnd: 260,
} as const;
