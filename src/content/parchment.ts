/**
 * Parchment 9-slice UI art under `public/assets/ui/parchment/` — "Parchment GUI"
 * by zwonky (OpenGameArt, CC0), cut into a tiling paper sheet and slot frames,
 * then baked once more for the aged-paper palette the spell-bar mockup uses
 * (`mockups/spell-bar-menu/index.html`, `body.aged`). Every piece is drawn as a
 * nine-slice, so one 32–48 px texture covers a slot or a full-width card.
 */
export const PARCHMENT_ASSET_ROOT = "assets/ui/parchment";

export const PARCHMENT_TEXTURE = {
  /** Tiling paper sheet: the page, the bar plate, cards and the pool box. */
  paper: "ui_parch_paper",
  /** Paper sheet with a drawn edge, for panels that need a visible border. */
  panel: "ui_parch_panel",
  /** Empty/filled spell slot frame. */
  slot: "ui_parch_slot",
  /** The same slot frame, wax-red, for the selected slot. */
  slotSelected: "ui_parch_slot_selected",
} as const;

export type ParchmentTexture =
  (typeof PARCHMENT_TEXTURE)[keyof typeof PARCHMENT_TEXTURE];

export const PARCHMENT_ASSETS = [
  { key: PARCHMENT_TEXTURE.paper, file: "parch-paper-aged.png" },
  { key: PARCHMENT_TEXTURE.panel, file: "parch-panel-aged.png" },
  { key: PARCHMENT_TEXTURE.slot, file: "parch-slot-frame-aged.png" },
  {
    key: PARCHMENT_TEXTURE.slotSelected,
    file: "parch-slot-frame-sel-aged.png",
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
  [PARCHMENT_TEXTURE.panel]: { inset: 4, scale: 2 },
  [PARCHMENT_TEXTURE.slot]: { inset: 10, scale: 1 },
  [PARCHMENT_TEXTURE.slotSelected]: { inset: 10, scale: 1 },
};
