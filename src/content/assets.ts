/** Texture keys committed under `public/assets/`. */

export type PlayerCardinal = "s" | "e" | "n" | "w";

/** 8-direction facing for the hero sheets (diagonals included). */
export type PlayerDirection = "s" | "se" | "e" | "ne" | "n" | "nw" | "w" | "sw";

export const PLAYER_TEXTURE: Record<PlayerCardinal, string> = {
  s: "player_s",
  e: "player_e",
  n: "player_n",
  w: "player_w",
};

/** `enemies.json` ids with 4-dir art under `public/assets/sprites/enemies/<id>/`. */
export const ENEMY_SPRITE_IDS = [
  "grunt",
  "bruiser",
  "skirmisher",
  "arrow_rain_archer",
  "sentry_archer",
  "javelineer",
  "slow_siege",
  "fast_sapper",
  "charger",
  "lobber",
  "caster",
  "artillery",
  "ward",
  "reaver",
] as const;

const ENEMY_CARDINALS: PlayerCardinal[] = ["n", "e", "s", "w"];

export const enemyTextureKey = (
  baseKey: string,
  card: PlayerCardinal,
): string => `${baseKey}_${card}`;

/** Enemy field sprites (`public/assets/sprites/enemies/`, 64×64, nearest in Boot). */
export const ENEMY_SPRITE_ASSETS = ENEMY_SPRITE_IDS.flatMap((enemyId) =>
  ENEMY_CARDINALS.map((card) => ({
    key: enemyTextureKey(`enemy_${enemyId}`, card),
    file: `${card}.png`,
    enemyId,
  })),
);

/** Bone Choir's risen allies (`public/assets/sprites/allies/<kind>/<card>.png`). */
export const ALLY_SPRITE_IDS = ["zombie", "wraith"] as const;

export const allyTextureKey = (
  kind: (typeof ALLY_SPRITE_IDS)[number],
  card: PlayerCardinal,
): string => `ally_${kind}_${card}`;

export const ALLY_SPRITE_ASSETS = ALLY_SPRITE_IDS.flatMap((kind) =>
  ENEMY_CARDINALS.map((card) => ({
    key: allyTextureKey(kind, card),
    file: `${card}.png`,
    kind,
  })),
);

/** Combat ground fill (`tile_00.png` — `ground-sparse-grass-night` wang_15). */
export const GROUND_TILE_TEXTURE = "ground_0";

/** Night-road map floor: four CC0 grass tiles, each with its own tuft layout. */
export const GROUND_NIGHT_GRASS_TEXTURE = "ground_night_grass";
export const GROUND_NIGHT_GRASS_B_TEXTURE = "ground_night_grass_b";
export const GROUND_NIGHT_GRASS_C_TEXTURE = "ground_night_grass_c";
export const GROUND_NIGHT_GRASS_D_TEXTURE = "ground_night_grass_d";

/** All four night grass variants, for maps that want a scattered floor. */
export const GROUND_NIGHT_GRASS_TEXTURES = [
  GROUND_NIGHT_GRASS_TEXTURE,
  GROUND_NIGHT_GRASS_B_TEXTURE,
  GROUND_NIGHT_GRASS_C_TEXTURE,
  GROUND_NIGHT_GRASS_D_TEXTURE,
] as const;

/** Night-road map lane: DCSS dirt tile, palette-graded for the night field. */
export const GROUND_NIGHT_ROAD_TEXTURE = "ground_night_road";
export const GROUND_NIGHT_ROAD_B_TEXTURE = "ground_night_road_b";
export const GROUND_NIGHT_ROAD_C_TEXTURE = "ground_night_road_c";
export const GROUND_NIGHT_ROAD_D_TEXTURE = "ground_night_road_d";

/**
 * Night-road shoulder variants: dirt fading through a dithered grass fringe.
 * The fringe is cut deeper in some variants, so hashing one per row makes the
 * lane's width wander by up to part of a tile; the right side draws each
 * mirrored, so the edges are not ruled straight.
 */
export const GROUND_NIGHT_ROAD_EDGE_TEXTURE = "ground_night_road_edge";
export const GROUND_NIGHT_ROAD_EDGE_B_TEXTURE = "ground_night_road_edge_b";
export const GROUND_NIGHT_ROAD_EDGE_C_TEXTURE = "ground_night_road_edge_c";
export const GROUND_NIGHT_ROAD_EDGE_D_TEXTURE = "ground_night_road_edge_d";
export const GROUND_NIGHT_ROAD_EDGE_E_TEXTURE = "ground_night_road_edge_e";

/** Full-lane transparent wheel ruts and hoof marks, drawn once per lane. */
export const GROUND_NIGHT_ROAD_TRACKS_TEXTURE = "ground_night_road_tracks";
/** Deeper, tighter ruts for the crossroads lanes. */
export const GROUND_NIGHT_ROAD_TRACKS_B_TEXTURE = "ground_night_road_tracks_b";
/** Shallow, sweeping ruts for the plaza lanes. */
export const GROUND_NIGHT_ROAD_TRACKS_C_TEXTURE = "ground_night_road_tracks_c";

/** A broken line of field stones in the roadside ditch (48 px wide). */
export const GROUND_NIGHT_ROAD_GUTTER_TEXTURE = "ground_night_road_gutter";

/** Quarter-turn rut arcs where vehicles cut a junction corner (5x5 tiles). */
export const GROUND_NIGHT_CORNER_TRACKS_TEXTURE = "ground_night_corner_tracks";
/** Second churned junction sweep, with its own ruts and mud clumps. */
export const GROUND_NIGHT_CORNER_TRACKS_B_TEXTURE =
  "ground_night_corner_tracks_b";

/**
 * Ragged disc of lane surface that rounds a junction's concave road corner,
 * blending out through a dithered grass fringe (2x2 tiles, placed on the cell
 * corner).
 */
export const GROUND_NIGHT_ROAD_CORNER_TEXTURE = "ground_night_road_corner";
/** Second corner bay, with a wider sweep and its own rim, so turns differ. */
export const GROUND_NIGHT_ROAD_CORNER_B_TEXTURE = "ground_night_road_corner_b";

/** Daytime town market street (reverse siege). ArtGenerationPipeline + build.mjs. */
export const GROUND_TOWN_STREET_TEXTURE = "ground_town_street";
export const GROUND_TOWN_STREET_B_TEXTURE = "ground_town_street_b";
export const GROUND_TOWN_STREET_C_TEXTURE = "ground_town_street_c";
export const GROUND_TOWN_STREET_D_TEXTURE = "ground_town_street_d";
export const GROUND_TOWN_STREET_EDGE_TEXTURE = "ground_town_street_edge";
export const GROUND_TOWN_STREET_EDGE_B_TEXTURE = "ground_town_street_edge_b";
export const GROUND_TOWN_STREET_EDGE_C_TEXTURE = "ground_town_street_edge_c";
export const GROUND_TOWN_STREET_EDGE_D_TEXTURE = "ground_town_street_edge_d";
export const GROUND_TOWN_PLAZA_TEXTURE = "ground_town_plaza";
export const GROUND_TOWN_PLAZA_B_TEXTURE = "ground_town_plaza_b";
export const GROUND_TOWN_PLAZA_C_TEXTURE = "ground_town_plaza_c";
export const GROUND_TOWN_PLAZA_D_TEXTURE = "ground_town_plaza_d";
export const GROUND_TOWN_STREET_AWNING_TEXTURE = "ground_town_street_awning";

/** Daytime lantern lane (street press). tools/street-press-art/build.mjs. */
export const GROUND_TOWN_LANE_TEXTURE = "ground_town_lane";
export const GROUND_TOWN_LANE_B_TEXTURE = "ground_town_lane_b";
export const GROUND_TOWN_LANE_C_TEXTURE = "ground_town_lane_c";
export const GROUND_TOWN_LANE_D_TEXTURE = "ground_town_lane_d";
export const GROUND_TOWN_LANE_EDGE_TEXTURE = "ground_town_lane_edge";
export const GROUND_TOWN_LANE_EDGE_B_TEXTURE = "ground_town_lane_edge_b";
export const GROUND_TOWN_LANE_EDGE_C_TEXTURE = "ground_town_lane_edge_c";
export const GROUND_TOWN_LANE_EDGE_D_TEXTURE = "ground_town_lane_edge_d";
export const GROUND_TOWN_LANE_YARD_TEXTURE = "ground_town_lane_yard";
export const GROUND_TOWN_LANE_YARD_B_TEXTURE = "ground_town_lane_yard_b";
export const GROUND_TOWN_LANE_YARD_C_TEXTURE = "ground_town_lane_yard_c";
export const GROUND_TOWN_LANE_YARD_D_TEXTURE = "ground_town_lane_yard_d";
export const GROUND_TOWN_LANE_AWNING_TEXTURE = "ground_town_lane_awning";

export const GROUND_TILE_SIZE = 64;

/** Ground tiles loaded in Boot; `GROUND_TILE_TEXTURE` is the fallback floor. */
export const GROUND_TILE_ASSETS = [
  { key: GROUND_TILE_TEXTURE, file: "tile_00.png" },
  { key: GROUND_NIGHT_GRASS_TEXTURE, file: "night_grass_64.png" },
  { key: GROUND_NIGHT_GRASS_B_TEXTURE, file: "night_grass_b_64.png" },
  { key: GROUND_NIGHT_GRASS_C_TEXTURE, file: "night_grass_c_64.png" },
  { key: GROUND_NIGHT_GRASS_D_TEXTURE, file: "night_grass_d_64.png" },
  { key: GROUND_NIGHT_ROAD_TEXTURE, file: "night_road_64.png" },
  { key: GROUND_NIGHT_ROAD_B_TEXTURE, file: "night_road_b_64.png" },
  { key: GROUND_NIGHT_ROAD_C_TEXTURE, file: "night_road_c_64.png" },
  { key: GROUND_NIGHT_ROAD_D_TEXTURE, file: "night_road_d_64.png" },
  { key: GROUND_NIGHT_ROAD_EDGE_TEXTURE, file: "night_road_edge_64.png" },
  { key: GROUND_NIGHT_ROAD_EDGE_B_TEXTURE, file: "night_road_edge_b_64.png" },
  { key: GROUND_NIGHT_ROAD_EDGE_C_TEXTURE, file: "night_road_edge_c_64.png" },
  { key: GROUND_NIGHT_ROAD_EDGE_D_TEXTURE, file: "night_road_edge_d_64.png" },
  { key: GROUND_NIGHT_ROAD_EDGE_E_TEXTURE, file: "night_road_edge_e_64.png" },
  {
    key: GROUND_NIGHT_ROAD_TRACKS_TEXTURE,
    file: "night_road_tracks_1408.png",
  },
  {
    key: GROUND_NIGHT_ROAD_TRACKS_B_TEXTURE,
    file: "night_road_tracks_b_1408.png",
  },
  {
    key: GROUND_NIGHT_ROAD_TRACKS_C_TEXTURE,
    file: "night_road_tracks_c_1408.png",
  },
  {
    key: GROUND_NIGHT_ROAD_GUTTER_TEXTURE,
    file: "night_road_gutter_1408.png",
  },
  {
    key: GROUND_NIGHT_CORNER_TRACKS_TEXTURE,
    file: "night_corner_tracks_320.png",
  },
  {
    key: GROUND_NIGHT_ROAD_CORNER_TEXTURE,
    file: "night_road_corner_128.png",
  },
  {
    key: GROUND_NIGHT_ROAD_CORNER_B_TEXTURE,
    file: "night_road_corner_b_128.png",
  },
  {
    key: GROUND_NIGHT_CORNER_TRACKS_B_TEXTURE,
    file: "night_corner_tracks_b_320.png",
  },
  { key: GROUND_TOWN_STREET_TEXTURE, file: "town_street_64.png" },
  { key: GROUND_TOWN_STREET_B_TEXTURE, file: "town_street_b_64.png" },
  { key: GROUND_TOWN_STREET_C_TEXTURE, file: "town_street_c_64.png" },
  { key: GROUND_TOWN_STREET_D_TEXTURE, file: "town_street_d_64.png" },
  { key: GROUND_TOWN_STREET_EDGE_TEXTURE, file: "town_street_edge_64.png" },
  { key: GROUND_TOWN_STREET_EDGE_B_TEXTURE, file: "town_street_edge_b_64.png" },
  { key: GROUND_TOWN_STREET_EDGE_C_TEXTURE, file: "town_street_edge_c_64.png" },
  { key: GROUND_TOWN_STREET_EDGE_D_TEXTURE, file: "town_street_edge_d_64.png" },
  { key: GROUND_TOWN_PLAZA_TEXTURE, file: "town_plaza_64.png" },
  { key: GROUND_TOWN_PLAZA_B_TEXTURE, file: "town_plaza_b_64.png" },
  { key: GROUND_TOWN_PLAZA_C_TEXTURE, file: "town_plaza_c_64.png" },
  { key: GROUND_TOWN_PLAZA_D_TEXTURE, file: "town_plaza_d_64.png" },
  {
    key: GROUND_TOWN_STREET_AWNING_TEXTURE,
    file: "town_street_awning_128.png",
  },
  { key: GROUND_TOWN_LANE_TEXTURE, file: "town_lane_64.png" },
  { key: GROUND_TOWN_LANE_B_TEXTURE, file: "town_lane_b_64.png" },
  { key: GROUND_TOWN_LANE_C_TEXTURE, file: "town_lane_c_64.png" },
  { key: GROUND_TOWN_LANE_D_TEXTURE, file: "town_lane_d_64.png" },
  { key: GROUND_TOWN_LANE_EDGE_TEXTURE, file: "town_lane_edge_64.png" },
  { key: GROUND_TOWN_LANE_EDGE_B_TEXTURE, file: "town_lane_edge_b_64.png" },
  { key: GROUND_TOWN_LANE_EDGE_C_TEXTURE, file: "town_lane_edge_c_64.png" },
  { key: GROUND_TOWN_LANE_EDGE_D_TEXTURE, file: "town_lane_edge_d_64.png" },
  { key: GROUND_TOWN_LANE_YARD_TEXTURE, file: "town_lane_yard_64.png" },
  { key: GROUND_TOWN_LANE_YARD_B_TEXTURE, file: "town_lane_yard_b_64.png" },
  { key: GROUND_TOWN_LANE_YARD_C_TEXTURE, file: "town_lane_yard_c_64.png" },
  { key: GROUND_TOWN_LANE_YARD_D_TEXTURE, file: "town_lane_yard_d_64.png" },
  {
    key: GROUND_TOWN_LANE_AWNING_TEXTURE,
    file: "town_lane_awning_128.png",
  },
] as const;

/** Expected image size for ground keys that are ruts or decals, not 64 px tiles. */
export const GROUND_TILE_KEY_SIZES: Partial<
  Record<GroundTextureKey, [number, number]>
> = {
  [GROUND_NIGHT_ROAD_TRACKS_TEXTURE]: [128, 1408],
  [GROUND_NIGHT_ROAD_TRACKS_B_TEXTURE]: [128, 1408],
  [GROUND_NIGHT_ROAD_TRACKS_C_TEXTURE]: [128, 1408],
  [GROUND_NIGHT_ROAD_GUTTER_TEXTURE]: [48, 1408],
  [GROUND_NIGHT_CORNER_TRACKS_TEXTURE]: [320, 320],
  [GROUND_NIGHT_ROAD_CORNER_TEXTURE]: [128, 128],
  [GROUND_NIGHT_ROAD_CORNER_B_TEXTURE]: [128, 128],
  [GROUND_NIGHT_CORNER_TRACKS_B_TEXTURE]: [320, 320],
  [GROUND_TOWN_STREET_AWNING_TEXTURE]: [128, 128],
  [GROUND_TOWN_LANE_AWNING_TEXTURE]: [128, 128],
};

export type GroundTextureKey = (typeof GROUND_TILE_ASSETS)[number]["key"];

/** Sparse transparent 16×16 props over `ground_0` (no nav blocking). */
export const GROUND_DECOR_ASSETS = [
  { key: "ground_decor_pebble_a", file: "ground_decor_pebble_a_16.png" },
  { key: "ground_decor_pebble_b", file: "ground_decor_pebble_b_16.png" },
  { key: "ground_decor_rock_sm", file: "ground_decor_rock_sm_16.png" },
  { key: "ground_decor_shrub_low", file: "ground_decor_shrub_low_16.png" },
  { key: "ground_decor_dry_tuft", file: "ground_decor_dry_tuft_16.png" },
  { key: "ground_decor_twigs", file: "ground_decor_twigs_16.png" },
] as const;

/** 1:1 source px on field (16×16 art). */
export const GROUND_DECOR_DISPLAY: Record<
  (typeof GROUND_DECOR_ASSETS)[number]["key"],
  number
> = {
  ground_decor_pebble_a: 16,
  ground_decor_pebble_b: 16,
  ground_decor_rock_sm: 16,
  ground_decor_shrub_low: 16,
  ground_decor_dry_tuft: 16,
  ground_decor_twigs: 16,
};

/** Generic combat FX (`public/assets/combat/fx/`) — not used for spell bar or spell projectiles. */
export const COMBAT_FX_ASSETS = [
  {
    key: "fx_fire_bolt",
    file: "fire-bolt-v5-02-16x16.png",
  },
  {
    key: "fx_stone_throw",
    file: "stone-throw-v5-03-16x16.png",
  },
  {
    key: "fx_player_melee",
    file: "slash-arc-v2-48x48.png",
  },
  {
    key: "fx_grunt_melee",
    file: "slash-arc-v2-32x32.png",
  },
] as const;

/** Spell combat art re-sliced from MobileRPG atlas (`public/assets/spells/fx/`). */
export const SPELL_FX_ASSETS = [
  {
    key: "fx_spell_fire_bolt",
    file: "fire-bolt-mrpg-16.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_ice_bolt",
    file: "ice-bolt-mrpg-16.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_lightning_bolt",
    file: "lightning-bolt-mrpg-16.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_shadow_bolt",
    file: "shadow-bolt-mrpg-16.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_water_bolt",
    file: "water-bolt-mrpg-16.png",
    root: "assets/spells/fx",
  },
  {
    // Water Totem: CC0 "Totem" by nicubunu (OpenGameArt), cut and given the
    // water ramp by `scripts/assets/build-totem-art.mjs`. The same silhouette
    // makes every other element's totem from a different ramp.
    key: "fx_spell_water_totem",
    file: "water-totem-nicubunu-48.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_arc_bomb",
    file: "arc-bomb-mrpg-16.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_fire_nova",
    file: "fire-nova-mrpg-64.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_shockwave",
    file: "shockwave-mrpg-64.png",
    root: "assets/spells/fx",
  },
  {
    key: "fx_spell_blizzard",
    file: "blizzard-mrpg-32.png",
    root: "assets/spells/fx",
  },
  {
    // Powder Keg (Destruction IV). CC0 barrel by manenwolf (OpenGameArt), cut to 48 px.
    key: "fx_spell_powder_keg",
    file: "powder-keg-manenwolf-48.png",
    root: "assets/spells/fx",
  },
] as const;

export const COMBAT_FX_TEXTURE = {
  fireBolt: "fx_fire_bolt",
  stoneThrow: "fx_stone_throw",
  spellFireBolt: "fx_spell_fire_bolt",
  spellIceBolt: "fx_spell_ice_bolt",
  spellLightningBolt: "fx_spell_lightning_bolt",
  spellShadowBolt: "fx_spell_shadow_bolt",
  spellWaterBolt: "fx_spell_water_bolt",
  spellWaterTotem: "fx_spell_water_totem",
  spellArcBomb: "fx_spell_arc_bomb",
  spellFireNova: "fx_spell_fire_nova",
  spellShockwave: "fx_spell_shockwave",
  spellBlizzard: "fx_spell_blizzard",
  spellPowderKeg: "fx_spell_powder_keg",
  playerMelee: "fx_player_melee",
  gruntMelee: "fx_grunt_melee",
} as const;

/** Hotbar icons under `public/assets/spells/icons/` (MobileRPG atlas slices, 64×64). */
export const SPELL_ICON_ASSETS = [
  { key: "spell_icon_fire_bolt", file: "fire_bolt.png" },
  { key: "spell_icon_ice_bolt", file: "ice_bolt.png" },
  { key: "spell_icon_lightning_bolt", file: "lightning_bolt.png" },
  { key: "spell_icon_shadow_bolt", file: "shadow_bolt.png" },
  { key: "spell_icon_water_totem", file: "water_bolt.png" },
  { key: "spell_icon_arc_bomb", file: "arc_bomb.png" },
  { key: "spell_icon_swing", file: "swing.png" },
  { key: "spell_icon_rend", file: "rend.png" },
  { key: "spell_icon_cone_of_cold", file: "cone_of_cold.png" },
  { key: "spell_icon_cone_of_fire", file: "cone_of_fire.png" },
  { key: "spell_icon_fire_blast", file: "fire_blast.png" },
  { key: "spell_icon_fire_nova", file: "fire_nova.png" },
  { key: "spell_icon_blizzard", file: "blizzard.png" },
  { key: "spell_icon_meteor", file: "meteor.png" },
  { key: "spell_icon_frost_nova", file: "frost_nova.png" },
  { key: "spell_icon_ice_wall", file: "ice_wall.png" },
  { key: "spell_icon_flamestrike", file: "flamestrike.png" },
  { key: "spell_icon_shadowform", file: "shadowform.png" },
  { key: "spell_icon_frost_armor", file: "frost_armor.png" },
  { key: "spell_icon_deep_freeze", file: "deep_freeze.png" },
  { key: "spell_icon_chain_lightning", file: "chain_lightning.png" },
  { key: "spell_icon_blink", file: "blink.png" },
  { key: "spell_icon_dash", file: "dash.png" },
  { key: "spell_icon_combustion", file: "combustion.png" },
  { key: "spell_icon_heal", file: "heal.png" },
  { key: "spell_icon_flash_heal", file: "flash_heal.png" },
  { key: "spell_icon_drain", file: "drain.png" },
  { key: "spell_icon_curse", file: "curse.png" },
  { key: "spell_icon_lightning_shield", file: "lightning_shield.png" },
] as const;

export const SPELL_ICON_ROOT = "assets/spells/icons";

export const spellIconTextureKey = (spellId: string): string =>
  `spell_icon_${spellId}`;

/** Summoned totem art for a `totem` spell row (`fx_spell_<spellId>`). */
export const spellTotemTextureKey = (spellId: string): string =>
  `fx_spell_${spellId}`;

/** On-screen size in world units (2× source pixels, nearest-neighbor filtered in Boot). */
export const SPRITE_DISPLAY = {
  player: 64,
  enemy: 64,
  ally: 64,
  fireBolt: 16,
  stoneThrow: 16,
  /** World display px; +40% vs 68px baseline. */
  playerMeleeSlash: 93,
  gruntMeleeSlash: 38,
} as const;

/** Gothic fantasy HUD under `public/assets/ui/gothic/` (UI-REVIEW v01 picks). */
export const UI_ASSETS = [
  {
    key: "ui_atk_circle",
    file: "buttons/action-attack-circle-v01-64x64.png",
  },
  {
    key: "ui_flee_plaque",
    file: "buttons/action-flee-plaque-v01-92x40.png",
  },
  {
    key: "ui_mode_rect_v01",
    file: "buttons/action-mode-rect-v01-64x64.png",
  },
  {
    key: "ui_mode_rect_v02",
    file: "buttons/action-mode-rect-v02-64x64.png",
  },
  {
    key: "ui_spell_slot",
    file: "frames/spell-slot-frame-v01-64x64.png",
  },
  {
    key: "ui_icon_backing",
    file: "frames/icon-backing-v01-48x48.png",
  },
  {
    key: "ui_hud_bottom_strip",
    file: "panels/hud-bottom-strip-v01-512x192.png",
  },
  {
    key: "ui_hud_panel_compact",
    file: "panels/hud-panel-compact-v01-384x192.png",
  },
  {
    key: "ui_hud_panel_square",
    file: "panels/hud-panel-square-v01-256x256.png",
  },
  {
    key: "ui_hud_panel_tall",
    file: "panels/hud-panel-tall-v01-256x384.png",
  },
] as const;

export const UI_TEXTURE = {
  atkCircle: "ui_atk_circle",
  fleePlaque: "ui_flee_plaque",
  /** Ashlar slab — no baked labels (v01 pill had sample text). */
  modeRect: "ui_mode_rect_v02",
  autoRect: "ui_mode_rect_v02",
  spellSlot: "ui_spell_slot",
  iconBacking: "ui_icon_backing",
  bottomStrip: "ui_hud_bottom_strip",
  panelCompact: "ui_hud_panel_compact",
  panelSquare: "ui_hud_panel_square",
  panelTall: "ui_hud_panel_tall",
} as const;

/**
 * North settlement wall band (`public/assets/structures/`). 32×32 orthogonal
 * cobble wall segments: a lit top face over a stone block front, drawn in the
 * same 3/4 view as the rest of the world instead of a flat wall texture. Tiles
 * horizontally. `stoneB` is the same segment with its cobble courses shifted, so
 * the two can be mixed along the band and one tile does not repeat across the
 * field. CC0 — Dungeon Crawl Stone Soup textures orthogonally re-rendered by
 * LukeMS; "desolation" wall tileset
 * (opengameart.org/content/2d-dungeon-walls-set-32px).
 */
export const WALL_BAND_TEXTURE = {
  stone: "wall_band_stone",
  stoneB: "wall_band_stone_b",
} as const;

export const WALL_BAND_ASSETS = [
  { key: WALL_BAND_TEXTURE.stone, file: "wall_band_stone.png" },
  { key: WALL_BAND_TEXTURE.stoneB, file: "wall_band_stone_b.png" },
] as const;

/**
 * North-wall gate sets (`public/assets/structures/`). One set is left + middle
 * + right segments from Dungeon Crawl Stone Soup's CC0 closed portcullis, so a
 * gate can span four wall tiles as left / middle / middle / right.
 */
export const WALL_GATE_SETS = {
  wall_gate_night: {
    left: "wall_gate_night_left",
    middle: "wall_gate_night_middle",
    right: "wall_gate_night_right",
  },
} as const;

export type WallGateSetKey = keyof typeof WALL_GATE_SETS;

export const WALL_GATE_ASSETS = [
  {
    key: WALL_GATE_SETS.wall_gate_night.left,
    file: "wall_gate_night_left.png",
  },
  {
    key: WALL_GATE_SETS.wall_gate_night.middle,
    file: "wall_gate_night_middle.png",
  },
  {
    key: WALL_GATE_SETS.wall_gate_night.right,
    file: "wall_gate_night_right.png",
  },
] as const;

export const UI_ASSET_ROOT = "assets/ui/gothic";

/** Gothic defense field obstacles (`public/assets/sprites/obstacles/`). */
export const DEFENSE_OBSTACLE_ASSETS = [
  { key: "obstacle_wide_slab", file: "obstacle_wide_slab.png" },
  { key: "obstacle_tall_rock", file: "obstacle_tall_rock.png" },
  { key: "obstacle_boulder_med", file: "obstacle_boulder_med.png" },
  { key: "obstacle_rubble_low", file: "obstacle_rubble_low.png" },
  { key: "obstacle_boulder_sm", file: "obstacle_boulder_sm.png" },
  { key: "obstacle_dead_tree", file: "obstacle_dead_tree.png" },
  { key: "obstacle_stump", file: "obstacle_stump.png" },
  { key: "obstacle_mossy_boulder", file: "obstacle_mossy_boulder.png" },
] as const;

export const OBSTACLE_TEXTURE = {
  wideSlab: "obstacle_wide_slab",
  tallRock: "obstacle_tall_rock",
  boulderMed: "obstacle_boulder_med",
  rubbleLow: "obstacle_rubble_low",
  boulderSm: "obstacle_boulder_sm",
  deadTree: "obstacle_dead_tree",
  stump: "obstacle_stump",
  mossyBoulder: "obstacle_mossy_boulder",
} as const;

export type ObstacleTextureKey =
  (typeof OBSTACLE_TEXTURE)[keyof typeof OBSTACLE_TEXTURE];

/** Opaque art bounds in source pixels — sprite display crop (1:1 world px). */
export const OBSTACLE_SPRITE_CROP: Record<
  (typeof OBSTACLE_TEXTURE)[keyof typeof OBSTACLE_TEXTURE],
  { x: number; y: number; w: number; h: number }
> = {
  obstacle_wide_slab: { x: 8, y: 14, w: 75, h: 32 },
  obstacle_tall_rock: { x: 2, y: 6, w: 66, h: 75 },
  obstacle_boulder_med: { x: 14, y: 11, w: 36, h: 35 },
  obstacle_rubble_low: { x: 32, y: 12, w: 36, h: 26 },
  obstacle_boulder_sm: { x: 13, y: 16, w: 28, h: 24 },
  obstacle_dead_tree: { x: 0, y: 0, w: 48, h: 54 },
  obstacle_stump: { x: 0, y: 0, w: 50, h: 49 },
  obstacle_mossy_boulder: { x: 0, y: 0, w: 50, h: 42 },
};

/** Tighter gameplay blockers — opaque stone mass only (≤ crop), not transparent halo. */
export const OBSTACLE_BLOCKER_FOOTPRINT: Record<
  (typeof OBSTACLE_TEXTURE)[keyof typeof OBSTACLE_TEXTURE],
  { w: number; h: number }
> = {
  obstacle_wide_slab: { w: 58, h: 22 },
  obstacle_tall_rock: { w: 52, h: 62 },
  obstacle_boulder_med: { w: 30, h: 28 },
  obstacle_rubble_low: { w: 28, h: 18 },
  obstacle_boulder_sm: { w: 22, h: 18 },
  obstacle_dead_tree: { w: 14, h: 12 },
  obstacle_stump: { w: 34, h: 20 },
  obstacle_mossy_boulder: { w: 34, h: 26 },
};
