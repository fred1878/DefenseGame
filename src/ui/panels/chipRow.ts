/**
 * One centred row of pill chips, shared by the codex group chips and the
 * Inventory Gear filter chips. Each chip keeps the width its label measures,
 * so a count like `98/98` is never trimmed; its label is centred in that width,
 * so the ink has the same room on both sides. Labels stay normal weight: a
 * 10 px bold chip is drawn from the 18 px bold atlas, scaled down, and looks
 * thick and soft. Each chip is a raised pill with a hard foot shadow; the
 * active one adds a gold rim, a faint warm halo, the selected fill and
 * gold-bright text. The spare room goes evenly into the gaps, and the row is
 * centred whatever the labels leave.
 */
import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import type { Box, DgKit, Tap } from "../gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../theme/dgTheme";

/** Room for the last glyph's ink, which spills past its advance. */
export const CHIP_INK = 3;
const CHIP_PAD = 8;
const CHIP_MIN_PAD = 4;

export type ChipRowItem<Id extends string> = {
  id: Id;
  label: string;
  active: boolean;
};

export type ChipRowConfig<Id extends string> = {
  x: number;
  width: number;
  y: number;
  height: number;
  gapMin: number;
  gapMax: number;
  tapTop: number;
  tapH: number;
  onTap: (id: Id) => void;
};

type Chip<Id extends string> = {
  id: Id | null;
  box: Box;
  label: CardLabel;
  tap: Tap;
};

export class ChipRow<Id extends string> {
  private readonly chips: Chip<Id>[] = [];
  /** What the row last drew, so an unchanged refresh paints nothing. */
  private paintKey = "";

  constructor(
    kit: DgKit,
    count: number,
    private readonly config: ChipRowConfig<Id>,
  ) {
    for (let i = 0; i < count; i++) {
      const box = kit.box(config.x, config.y, 0, config.height, {
        fill: DG_THEME.bgRaised,
        stroke: DG_THEME.borderIron,
        radius: config.height / 2,
      });
      const label = kit.label(config.x, config.y + config.height / 2, "", {
        size: 10,
        color: DG_THEME.textSecondary,
        originY: 0.5,
      });
      const chip: Chip<Id> = {
        id: null,
        box,
        label,
        tap: kit.tap(config.x, config.tapTop, 0, config.tapH, () =>
          config.onTap(chip.id!),
        ),
      };
      box.g.setVisible(false);
      label.obj.setVisible(false);
      chip.tap.zone.setVisible(false);
      chip.tap.setEnabled(false);
      this.chips.push(chip);
    }
  }

  /**
   * Paint the next `show()` even if the chips match. The pills are sized from
   * their labels, so a face that arrived after the first measure needs one.
   */
  relayout(): void {
    this.paintKey = "";
  }

  /** Show the row, or hide it when `items` is empty (another tab or view). */
  show(items: readonly ChipRowItem<Id>[]): void {
    if (items.length === 0) {
      this.hide();
      return;
    }
    const key = items
      .map((item) => `${item.id}:${item.label}:${item.active ? 1 : 0}`)
      .join(",");
    if (key === this.paintKey) return;
    this.paintKey = key;
    const widths = this.chips.map((chip, i) => {
      const view = items[i]!;
      chip.id = view.id;
      chip.label.setText(view.label);
      return chip.label.width();
    });
    const gaps = this.chips.length - 1;
    const rowWidth = (pad: number) =>
      widths.reduce(
        (w, width) => w + Math.round(width) + pad * 2 + CHIP_INK,
        0,
      );
    // Padding gives way before the gaps do, so a full codex (`ALL 98/98`)
    // still reads as one row.
    let pad = CHIP_PAD;
    while (
      pad > CHIP_MIN_PAD &&
      rowWidth(pad) + this.config.gapMin * gaps > this.config.width
    ) {
      pad -= 1;
    }
    const rowW = rowWidth(pad);
    const gap = Math.min(
      this.config.gapMax,
      Math.max(
        this.config.gapMin,
        Math.floor((this.config.width - rowW) / gaps),
      ),
    );
    const used = rowW + gap * gaps;
    let cx =
      this.config.x + Math.max(0, Math.round((this.config.width - used) / 2));
    this.chips.forEach((chip, i) => {
      const view = items[i]!;
      const w = Math.round(widths[i]!) + pad * 2 + CHIP_INK;
      chip.label
        .setColor(
          view.active ? DG_THEME.accentGoldBright : DG_THEME.textSecondary,
        )
        // Centred by a whole-pixel offset, not an origin: a half-pixel start
        // blurs the atlas glyphs. The ink reserve is split between the two
        // sides, so the last glyph has the same room as the first.
        .setPosition(
          cx + Math.round((w - widths[i]!) / 2) - Math.round(CHIP_INK / 2),
          this.config.y + this.config.height / 2,
        );
      chip.box.move(cx, this.config.y, w, this.config.height);
      chip.box.paint({
        fill: view.active ? DG_THEME.bgSelected : DG_THEME.bgRaised,
        stroke: view.active ? DG_THEME.accentGold : DG_THEME.borderIron,
        strokeWidth: view.active ? 2 : 1,
        radius: this.config.height / 2,
        // A hard foot shadow lifts the chip off the dark ground.
        drop: {
          color: "#000000",
          height: 2,
          alpha: view.active ? 0.55 : 0.4,
        },
      });
      // A faint warm halo marks the chosen chip without a second border.
      if (view.active) {
        chip.box.g.lineStyle(3, hexToInt(DG_THEME.accentGold), 0.25);
        chip.box.g.strokeRoundedRect(
          cx - 2,
          this.config.y - 2,
          w + 4,
          this.config.height + 4,
          this.config.height / 2 + 2,
        );
      }
      chip.box.g.setVisible(true);
      chip.label.obj.setVisible(true);
      chip.tap.zone.setVisible(true);
      chip.tap.move(cx, this.config.tapTop, w, this.config.tapH);
      chip.tap.setEnabled(true);
      cx += w + gap;
    });
  }

  /** Hide every chip and drop its tap target. */
  hide(): void {
    this.paintKey = "";
    for (const chip of this.chips) {
      chip.id = null;
      chip.box.g.setVisible(false);
      chip.label.obj.setVisible(false);
      chip.tap.zone.setVisible(false);
      chip.tap.setEnabled(false);
    }
  }

  /** The shown chips as tap targets, in row order. */
  taps(): Array<{ id: Id; tap: Tap }> {
    return this.chips.flatMap((chip) =>
      chip.id ? [{ id: chip.id, tap: chip.tap }] : [],
    );
  }
}
