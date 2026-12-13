/**
 * Page for `scripts/perf/damage-number-glyphs.mjs`: the floating damage-number
 * labels in both backends, side by side, with the shipped fonts. The runner
 * serves it on the Vite dev server, reads `window.__WIDTHS__` and screenshots
 * the page.
 *
 * The left column is the canvas `Text` a floater used to be; the right column
 * is the baked glyph atlas `DamageNumberFx` now draws (`damageNumberFont.ts`).
 * Both use the styles from `public/data/damage-numbers.json`.
 */
import Phaser from "phaser";
import {
  applyDamageNumbers,
  damageNumbersConfig,
} from "/src/config/damageNumbers";
import { scaleUiX } from "/src/config/uiScale";
import { uiTextResolution } from "/src/core/render/displayScale";
import { damageNumberFont } from "/src/scenes/defense/damageNumberFont";

/** One row per label shape a night can show. */
const ROWS = [
  { label: "18", kind: "physical", crit: false, incoming: false },
  { label: "347", kind: "physical", crit: false, incoming: false },
  { label: "1234", kind: "physical", crit: false, incoming: false },
  { label: "18", kind: "physical", crit: true, incoming: false },
  { label: "-25", kind: "physical", crit: false, incoming: true },
  { label: "+40", kind: "heal", crit: false, incoming: false },
  { label: "BLOCKED", kind: "blocked", crit: false, incoming: false },
];

/** The style `DamageNumberFx` builds for the same variant. */
function textStyle(scene, kind, crit, incoming) {
  const cfg = damageNumbersConfig();
  const style = cfg.styles[kind];
  return {
    fontFamily: cfg.fontFamily,
    fontSize: `${scaleUiX(crit ? style.critFontSize : style.fontSize)}px`,
    color: incoming ? cfg.incomingFill : crit ? cfg.critFill : style.fill,
    stroke: style.stroke,
    strokeThickness: Math.max(2, scaleUiX(style.strokeThickness)),
    resolution: uiTextResolution(scene),
    align: "center",
    fontStyle: "bold",
  };
}

class CompareScene extends Phaser.Scene {
  constructor() {
    super("Compare");
  }

  create() {
    const caption = { fontSize: "13px", color: "#9aa4b2" };
    this.add.text(40, 14, "canvas Text", caption).setOrigin(0, 0.5);
    this.add.text(320, 14, "glyph atlas", caption).setOrigin(0, 0.5);

    const cfg = damageNumbersConfig();
    const widths = ROWS.map((row, i) => {
      const y = 55 + i * 72;
      const stroke = Math.max(
        2,
        scaleUiX(cfg.styles[row.kind].strokeThickness),
      );
      // A canvas box is the glyph run plus one stroke width of overhang (half
      // on each side); the atlas run is bare advances. Both keep a 0.5 origin,
      // so the stroke cancels when the label is centred.
      const canvas = this.add
        .text(
          40,
          y,
          row.label,
          textStyle(this, row.kind, row.crit, row.incoming),
        )
        .setOrigin(0, 0.5);
      const font = damageNumberFont(this, row.kind, row.crit, row.incoming);
      const atlas = this.add
        .bitmapText(320, y, font.key, row.label, font.size)
        .setOrigin(0, 0.5);
      return {
        label: row.label,
        kind: row.kind,
        canvas: Number(canvas.width.toFixed(2)),
        atlas: Number(atlas.width.toFixed(2)),
        atlasPlusStroke: Number((atlas.width + stroke).toFixed(2)),
      };
    });
    window.__WIDTHS__ = widths;
  }
}

async function main() {
  const res = await fetch("/data/damage-numbers.json");
  applyDamageNumbers(await res.json());
  // Both faces must be ready before the first draw, or the labels would be
  // measured in a fallback face.
  await document.fonts.load('700 25px "Pixelify Sans"');
  await document.fonts.load('700 25px "DG Digits"');
  new Phaser.Game({
    type: Phaser.CANVAS,
    parent: "game",
    width: 540,
    height: 560,
    backgroundColor: "#2a2f3a",
    banner: false,
    audio: { noAudio: true },
    scene: CompareScene,
  });
}

void main();
