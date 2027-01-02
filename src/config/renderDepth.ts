/**
 * Defense field world-space draw order (higher depth = drawn on top).
 *
 * | Depth | Layer |
 * |-------|-------|
 * | -10 | ground |
 * | -9 | ground decor |
 * | -8 | permanent blast decals (enemy area attacks) |
 * | 1–2 | obstacle colliders (invisible gameplay blockers) |
 * | 2 | floor structures (traps, tar pits) and see-through props |
 * | 3 | obstacleBlock + floor AoE telegraphs (arrow rain, spell windup) |
 * | 3.3–6.7 | foot-y band: obstacles, standing structures, hero, enemies, allies |
 * | 3.5 | caster windup flare (behind the hero) |
 * | 4 | hero reference layer (spell ground windup, FX offsets) |
 * | 5 | enemy reference layer (aura, FX offsets) |
 * | 6 | nominal layer of the solid props (structure wear overlays, FX) |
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
  /**
   * Nominal layer of the solid props, for the offsets that ride on them (a
   * structure's wear overlay at `+0.01`, its invisible collider at `-1`). The props
   * themselves — rocks, palisades, turrets — and the bodies sort by the y of
   * their foot inside {@link footSortFar}–{@link footSortNear}; see
   * `src/world/worldDepth.ts`.
   */
  obstacleRock: 6,
  obstacleBlock: 3,
  /** Solid structures' nominal layer; see {@link obstacleRock}. */
  structure: 6,
  /** Floor structures (traps, tar) and fully transparent props: under bodies. */
  structureFloor: 2,
  /** North (far) end of the foot-y band that sorts the field's props and bodies. */
  footSortFar: 3.3,
  /** South (near) end of that band: still under the projectiles. */
  footSortNear: 6.7,
  floorTelegraph: 3,
  /** Caster windup flare: behind the hero so his body stays readable. */
  casterWindupFx: 3.5,
  spellGroundTelegraph: 4,
  /** The hero's reference layer for FX offsets (its art sorts by foot). */
  player: 4,
  /** The enemies' reference layer for FX offsets (their art sorts by foot). */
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
