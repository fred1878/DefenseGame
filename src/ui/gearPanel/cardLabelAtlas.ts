/**
 * One glyph atlas for the panel labels (shop card name, meta, price and stat
 * runs; header, tabs, section headings, pager, footer and action buttons).
 *
 * A canvas Text measures and rasterises its glyph run and uploads a texture,
 * and every label owns one. A BitmapText lays out quads from one shared atlas
 * instead, so a panel uploads one texture per face/size/weight rather than one
 * per label.
 *
 * Glyphs are baked white at the render resolution and each label tints them, so
 * the rarity colours, the gold and the muted text all share a texture, and a
 * label that changes colour or text uploads nothing. Digits come from
 * "DG Digits" and the rest of the stack falls through to Pixelify Sans, as in a
 * canvas Text, because the atlas is baked from the same CSS font stack.
 *
 * Widths are summed from the atlas advances (what BitmapText lays out), not
 * read back from the object: its own width is inflated until it has drawn a
 * frame, which would trim names that fit and place the coin over the name.
 *
 * Kerning: a BitmapText advances glyph by glyph, so the atlas carries a pair
 * adjustment measured from the same font — lazily, for the pairs a label
 * actually shows — and written into the font data's `kerning` table, which is
 * what Phaser's layout applies. The widths add that table too, so a fitted
 * label and the glyphs it draws agree. A name that needs the top-5% affix halo
 * keeps a canvas Text, since only a canvas shadow can draw it: `createLabel`
 * returns null for `glow` and the caller falls back.
 *
 * The atlas is baked only after the web font it draws has loaded: baked
 * earlier, it would keep the fallback face and its advances for the life of
 * the panel. Until then `ensureCardLabelFont` returns null and the labels stay
 * canvas Texts, which re-render when the face arrives, and the next build
 * bakes the atlas for real.
 *
 * This module is the entry the panels import; the work lives in `labelAtlas/`:
 * `labelPaint` (colour, weight and glow), `labelFit` (fitting a canvas Text),
 * `cardFontAtlas` (the bake and its metrics) and `cardLabelText` (the label
 * object and its creation).
 */
export {
  rememberFreshPaint,
  setTextColor,
  setTextFontStyle,
  setTextGlow,
} from "./labelAtlas/labelPaint";
export { fitText, fitTextShrinking } from "./labelAtlas/labelFit";
export {
  cardAtlasHasGlyphs,
  cardFontKey,
} from "./labelAtlas/cardFontAtlas";
export {
  type CardLabel,
  type CardLabelStyle,
  canvasCardLabel,
  createCardLabel,
  createLabel,
  type LabelHost,
  textLabel,
} from "./labelAtlas/cardLabelText";
