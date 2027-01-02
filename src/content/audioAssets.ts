/**
 * One-shots under `public/assets/audio/sfx/`.
 * Melee slash, coin economy, and spell clips: Zapsplat (Standard License; https://www.zapsplat.com).
 * Wall-defense clips (`wall_sentry_*`, `pitch_*`, `ward_*`, `brazier_*`,
 * `rally_*`, `beacon_*`): synthesized locally for this project, CC0; see CREDITS.md.
 * Town menu `ui_*` clips: CC0 (Kenney RPG Audio, artisticdude RPG Sound Pack, vishwajai
 * Blacksmith's Hammer); see CREDITS.md.
 */
export const COMBAT_SFX_ASSETS = [
  { key: "sfx_player_melee_slash_01", file: "player_melee_slash_01.mp3" },
  { key: "sfx_player_melee_slash_02", file: "player_melee_slash_02.mp3" },
  { key: "sfx_enemy_melee_slash_01", file: "enemy_melee_slash_01.mp3" },
  { key: "sfx_enemy_melee_slash_02", file: "enemy_melee_slash_02.mp3" },
] as const;

export const ECONOMY_SFX_ASSETS = [
  { key: "sfx_coin_spend_01", file: "coin_spend_01.mp3" },
  { key: "sfx_coin_gain_01", file: "coin_gain_01.mp3" },
] as const;

export const SPELL_SFX_ASSETS = [
  { key: "sfx_fire_whoosh_01", file: "fire_whoosh_01.mp3" },
] as const;

export const WALL_DEFENSE_SFX_ASSETS = [
  { key: "sfx_wall_sentry_shot_01", file: "wall_sentry_shot_01.wav" },
  { key: "sfx_pitch_spray_01", file: "pitch_spray_01.wav" },
  { key: "sfx_wall_scorpion_fire_01", file: "wall_scorpion_fire_01.wav" },
  { key: "sfx_ward_proc_01", file: "ward_proc_01.wav" },
  { key: "sfx_brazier_burst_01", file: "brazier_burst_01.wav" },
  { key: "sfx_rally_cry_01", file: "rally_cry_01.wav" },
  { key: "sfx_beacon_flare_01", file: "beacon_flare_01.wav" },
] as const;

/** Structure hit, wear stage-drop and destruction cues per material (synthesized locally, CC0). */
export const STRUCTURE_MATERIAL_SFX_ASSETS = [
  { key: "sfx_structure_stone_hit", file: "structure_stone_hit_01.wav" },
  { key: "sfx_structure_stone_stage", file: "structure_stone_stage_01.wav" },
  {
    key: "sfx_structure_stone_destroy",
    file: "structure_stone_destroy_01.wav",
  },
  { key: "sfx_structure_wood_hit", file: "structure_wood_hit_01.wav" },
  { key: "sfx_structure_wood_stage", file: "structure_wood_stage_01.wav" },
  { key: "sfx_structure_wood_destroy", file: "structure_wood_destroy_01.wav" },
  { key: "sfx_structure_metal_hit", file: "structure_metal_hit_01.wav" },
  { key: "sfx_structure_metal_stage", file: "structure_metal_stage_01.wav" },
  {
    key: "sfx_structure_metal_destroy",
    file: "structure_metal_destroy_01.wav",
  },
] as const;

export const UI_SFX_ASSETS = [
  { key: "sfx_ui_panel_open", file: "ui_panel_open_01.mp3" },
  { key: "sfx_ui_panel_close", file: "ui_panel_close_01.mp3" },
  { key: "sfx_ui_click", file: "ui_click_01.mp3" },
  { key: "sfx_ui_tab", file: "ui_tab_01.mp3" },
  { key: "sfx_ui_sell", file: "ui_sell_coins_01.mp3" },
  { key: "sfx_ui_equip", file: "ui_equip_armour_01.mp3" },
  { key: "sfx_ui_upgrade", file: "ui_upgrade_01.mp3" },
  { key: "sfx_ui_error", file: "ui_error_01.mp3" },
] as const;

/** Looping screen music under `public/assets/audio/music/` (generated for the project). */
export const MUSIC_ASSETS = [
  {
    key: "music_day_planner",
    file: "day_planner_theme.mp3",
    root: "assets/audio/music",
  },
  {
    key: "music_adventure",
    file: "adventure_theme.mp3",
    root: "assets/audio/music",
  },
  {
    key: "music_town",
    file: "town_theme.mp3",
    root: "assets/audio/music",
  },
  {
    key: "music_defense",
    file: "defense_theme.mp3",
    root: "assets/audio/music",
  },
] as const;

export const SFX_ASSETS = [
  ...COMBAT_SFX_ASSETS,
  ...ECONOMY_SFX_ASSETS,
  ...SPELL_SFX_ASSETS,
  ...WALL_DEFENSE_SFX_ASSETS,
  ...STRUCTURE_MATERIAL_SFX_ASSETS,
  ...UI_SFX_ASSETS,
  ...MUSIC_ASSETS,
] as const;

export const SFX_ASSET_ROOT = "assets/audio/sfx";
