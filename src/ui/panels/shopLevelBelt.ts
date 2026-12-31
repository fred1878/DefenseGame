import type { CardLabel } from "../gearPanel/cardLabelAtlas";
import {
  buttonMarkWidth,
  type Box,
  type DgKit,
  paintLevelPlate,
  type Tap,
} from "../gearPanel/dgPanelKit";
import type { ShopHeaderView } from "../gearPanel/shopPanelView";
import { hexToInt } from "../theme/dgTheme";
import type { ShopSkin } from "../theme/shopTheme";

/** The belt's controls: each hugs its own text, laid out from the right. */
const BELT_GAP = 6;
/** Pad inside the mockup's `.lv` (6px) and `.upbtn` (7px). */
const BELT_RANK_PAD = 6;
const BELT_BTN_PAD = 7;
/**
 * A belt control's mark: the mockup draws its `.upbtn` icons at 10px, and 12 in
 * the same 22px plate still leaves air above and below it.
 */
const BELT_BTN_MARK = 12;
/**
 * A belt control's caps: the mockup sets the level bar at 8.5px, and 10 in the
 * same 22px plate still leaves air above and below the line.
 */
const BELT_BTN_TEXT = 11;

/** A button the kit built, as the belt holds the header's two. */
type BeltButton = ReturnType<DgKit["button"]>;

/** Where the belt sits, in panel space. */
type ShopBeltRow = { x: number; y: number; w: number; h: number };

/** What the belt shows: the shop's level and what the next one costs. */
type ShopLevelView = ShopHeaderView["level"];

/**
 * The header's level belt: the shop's rank, then what the next level (and a
 * stall's reroll) costs, flush right against the plate the kit opened for it.
 *
 * The upgrade control opens the upgrade sheet instead of buying; the reroll
 * buys a stall's new stock.
 */
export class ShopLevelBelt {
  private readonly levelBox: Box;
  private readonly levelText: CardLabel;
  private readonly upgradeBtn: BeltButton;
  private readonly rerollBtn: BeltButton;

  constructor(
    kit: DgKit,
    private readonly skin: ShopSkin,
    private readonly row: ShopBeltRow,
    handlers: { upgrade: () => void; reroll: () => void },
  ) {
    const belt = row;
    const mid = belt.y + belt.h / 2;
    // Nominal widths, replaced by `fitButtons` on the first refresh.
    const btnW = buttonMarkWidth(BELT_BTN_MARK) + BELT_BTN_PAD * 2;
    const upgradeX = belt.x + belt.w - btnW;
    const rerollX = upgradeX - BELT_GAP - btnW;
    // The rank chip hugs its text like the mockup's `.lv`; `show` resizes it.
    this.levelBox = kit.box(belt.x, belt.y, BELT_RANK_PAD * 2, belt.h, {
      fill: skin.levelPlate.face,
      radius: 0,
    });
    this.levelText = kit.label(belt.x + BELT_RANK_PAD, mid, "", {
      size: 10,
      color: skin.levelPlate.ink,
      originY: 0.5,
    });
    this.upgradeBtn = kit.button(
      upgradeX,
      belt.y,
      btnW,
      belt.h,
      "",
      "neutral",
      "arrowUp",
      handlers.upgrade,
      { size: BELT_BTN_TEXT, iconPx: BELT_BTN_MARK },
    );
    this.rerollBtn = kit.button(
      rerollX,
      belt.y,
      btnW,
      belt.h,
      "",
      "neutral",
      "refresh",
      handlers.reroll,
      { size: BELT_BTN_TEXT, iconPx: BELT_BTN_MARK },
    );
  }

  /** The upgrade control's tap: the sheet, never a purchase. */
  get upgradeTap(): Tap {
    return this.upgradeBtn.tap;
  }

  /** The reroll's tap while the stall offers one, else null. */
  get rerollTap(): Tap | null {
    return this.rerollBtn.visible ? this.rerollBtn.tap : null;
  }

  /**
   * Lay the belt's two buttons out from the plate's right edge, each one only as
   * wide as its own mark and label: the mockup's `.upbtn` hugs its text.
   */
  private fitButtons(): void {
    const belt = this.row;
    const width = (label: CardLabel): number =>
      label.width() + buttonMarkWidth(BELT_BTN_MARK) + BELT_BTN_PAD * 2;
    const upgradeW = width(this.upgradeBtn.label);
    const upgradeX = belt.x + belt.w - upgradeW;
    this.upgradeBtn.set({ x: upgradeX, w: upgradeW });
    if (!this.rerollBtn.visible) return;
    const rerollW = width(this.rerollBtn.label);
    this.rerollBtn.set({ x: upgradeX - BELT_GAP - rerollW, w: rerollW });
  }

  /** A belt control on the skin's lit plate, its name and mark in the plate ink. */
  private paintPlate(btn: BeltButton): void {
    const plate = this.skin.levelPlate;
    paintLevelPlate(btn.box, plate);
    btn.label.setColor(plate.ink);
    btn.icon?.setTint(hexToInt(plate.ink));
  }

  /** The reroll: the skin's lit chip while it is affordable, else a plate. */
  private paintRerollChip(affordable: boolean): void {
    const btn = this.rerollBtn;
    if (!affordable) {
      this.paintPlate(btn);
      btn.label.setFontStyle("normal");
      return;
    }
    const skin = this.skin;
    btn.box.paint({
      fill: skin.chipOn,
      stroke: skin.chipEdge,
      strokeWidth: 2,
      radius: 0,
    });
    btn.label.setColor(skin.chipOnInk).setFontStyle("bold");
    btn.icon?.setTint(hexToInt(skin.chipOnInk));
  }

  /** The rank, then what the next level (and a reroll) costs. */
  show(lv: ShopLevelView): void {
    const skin = this.skin;
    this.levelText.setText(`LV ${lv.level} / ${lv.maxLevel}`);
    const rankW = BELT_RANK_PAD * 2 + this.levelText.width();
    this.levelBox.move(this.row.x, this.row.y, rankW, this.row.h);
    paintLevelPlate(this.levelBox, skin.levelPlate);
    // The mockup's belt controls: uppercase, their price in the purse's own
    // lowercase `g`, and the same lit plate under the rank chip and both.
    // Even at the cap the belt opens the sheet, which then reads "Fully
    // upgraded" — the mockup keeps its maxed control tappable for that.
    this.upgradeBtn.set({
      label: lv.cost !== null ? `UPGRADE · ${lv.cost}g` : "MAX LEVEL",
      enabled: lv.maxLevel > 0,
    });
    const showsReroll = lv.reroll > 0 || lv.canReroll;
    this.rerollBtn.set({
      label: lv.reroll > 0 ? `REROLL · ${lv.reroll}g` : "REROLL · free",
      visible: showsReroll,
      enabled: showsReroll,
    });
    // Widths come from the labels just written, so fit before the faces paint.
    this.fitButtons();
    // Keep the drawn buttons at 22px, but give their tap zones a little more
    // room above and below (and a touch to each side) for easier tapping.
    const tapPadX = 6;
    const tapPadTop = 8;
    const tapPadBottom = 8;
    for (const btn of [this.upgradeBtn, this.rerollBtn]) {
      btn.tap.move(
        btn.box.x - tapPadX,
        btn.box.y - tapPadTop,
        btn.box.w + tapPadX * 2,
        btn.box.h + tapPadTop + tapPadBottom,
      );
    }
    this.paintPlate(this.upgradeBtn);
    this.paintRerollChip(lv.canReroll);
  }
}
