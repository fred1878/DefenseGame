/**
 * Parchment 9-slice UI art under `public/assets/ui/parchment/` — "Parchment GUI"
 * by zwonky (OpenGameArt, CC0), cut into a paper sheet and slot frames,
 * then baked once more for the aged-paper palette the spell-bar mockup uses
 * (`mockups/spell-bar-menu/index.html`, `body.aged`). Every piece is drawn as a
 * nine-slice, so one 32–48 px texture covers a slot or a full-width card.
 */
export const PARCHMENT_ASSET_ROOT = "assets/ui/parchment";

export const PARCHMENT_TEXTURE = {
  /** Tiling paper sheet: the page and the pool box. */
  paper: "ui_parch_paper",
  /**
   * The same sheet re-based to `#f3e8c9`: the bar plate and the spell card, so
   * the spell bar and the spell details read as a lighter sheet on the page.
   */
  paperLight: "ui_parch_paper_light",
  /** Empty/filled spell slot frame. */
  slot: "ui_parch_slot",
  /**
   * The same slot frame with wax ink, for the selected slot. The centre stays
   * opaque paper, so an empty slot does not open a hole through the frame.
   */
  slotSelected: "ui_parch_slot_selected",
  /**
   * The same slot frame in gilt, for a slot whose spell auto-casts. The border
   * is the frame itself, not a second box drawn over the icon.
   */
  slotAuto: "ui_parch_slot_auto",
} as const;

export type ParchmentTexture =
  (typeof PARCHMENT_TEXTURE)[keyof typeof PARCHMENT_TEXTURE];

/**
 * Seamless grain tiles. A 9-slice sheet stretches its 32–48 px middle into one
 * flat tone however large the surface is, so the paper's fibre and age spots are
 * tiled separately instead. One tile per kind of surface keeps a chip, a pool
 * cell and a tab from sharing the same splotches.
 */
export const PARCHMENT_GRAIN = {
  /** Page, bar plate and the detail cards. */
  paper: { key: "ui_parch_paper_tile", file: "parch-paper-tile-aged.png" },
  /** School filter chips: fine and pale, so their 9 px labels still read. */
  chip: { key: "ui_parch_chip_tile", file: "parch-chip-tile-aged.png" },
  /** Pool cells: coarser blocks and dots, read at 44 px. */
  pool: { key: "ui_parch_pool_tile", file: "parch-pool-tile-aged.png" },
  /** Loadout page tabs: fibre-heavy, blotch-light. */
  tab: { key: "ui_parch_tab_tile", file: "parch-tab-tile-aged.png" },
  /** The light sheet: its grain has to carry the lighter paper tone too. */
  light: { key: "ui_parch_light_tile", file: "parch-paper-tile-light.png" },
} as const;

export type ParchmentGrain = keyof typeof PARCHMENT_GRAIN;

export const PARCHMENT_GRAIN_ASSETS = Object.values(PARCHMENT_GRAIN);

/** Game px per texture px: chunky blocks, not a photo's fine grain. */
export const PARCHMENT_GRAIN_SCALE = 3;

/**
 * Baked grain textures kept at once. Each surface size is baked once and reused,
 * but a long session (every spell brings its own card height) would keep adding
 * textures, so the oldest unused bakes are dropped past this cap.
 */
export const PARCHMENT_GRAIN_CACHE_LIMIT = 16;

export const PARCHMENT_ASSETS = [
  { key: PARCHMENT_TEXTURE.paper, file: "parch-paper-aged.png" },
  { key: PARCHMENT_TEXTURE.paperLight, file: "parch-paper-light-aged.png" },
  { key: PARCHMENT_TEXTURE.slot, file: "parch-slot-frame-aged.png" },
  {
    key: PARCHMENT_TEXTURE.slotSelected,
    file: "parch-slot-frame-sel-aged.png",
  },
  {
    key: PARCHMENT_TEXTURE.slotAuto,
    file: "parch-slot-frame-auto-aged.png",
  },
] as const;

/**
 * Nine-slice insets (source px) and display scale, matching the mockup's CSS:
 * `border-image: … 4 / 8px stretch` for the paper and `10 / 10px` for the slot
 * frames. The inset is the opaque border width, so the stretched middle keeps
 * the paper tone instead of smearing the torn edge.
 */
export const PARCHMENT_SLICE: Record<
  ParchmentTexture,
  { inset: number; scale: number }
> = {
  [PARCHMENT_TEXTURE.paper]: { inset: 4, scale: 2 },
  [PARCHMENT_TEXTURE.paperLight]: { inset: 4, scale: 2 },
  [PARCHMENT_TEXTURE.slot]: { inset: 10, scale: 1 },
  [PARCHMENT_TEXTURE.slotSelected]: { inset: 10, scale: 1 },
  [PARCHMENT_TEXTURE.slotAuto]: { inset: 10, scale: 1 },
};
