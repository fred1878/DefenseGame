/**
 * The shop mockup's upgrade sheet (`mockups/shop-redesign.html`, plate II/III):
 * what the next shop level buys, one row per benefit with its value today
 * beside what it becomes, a confirm that pays for the level and a "Not now"
 * that leaves the belt alone. At the top level the same sheet reads as
 * "Fully upgraded", listing every benefit with the value it is in force at.
 *
 * The sheet is built on each open and torn down on close, so a panel that never
 * upgrades pays nothing for it; its tap zones are then always the newest on the
 * scene, so a tap on the sheet can never also reach a card or the belt behind.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import type { ShopSkin } from "../theme/shopTheme";
import { DgKit, type Tap, type TapEvent } from "./dgPanelKit";
import type { ShopUpgradeView, UpgradeRow } from "./shopPanelLogic";

const SHEET_W = 464;
const SHEET_X = Math.round((GAME.width - SHEET_W) / 2);
/** The sheet's top edge; it grows downward to fit the rows it carries. */
const SHEET_TOP = 330;
const PAD = 18;
/** Kicker, title and the column headings, down to the first row. */
const HEAD_H = 104;
const ROW_H = 32;
/** Right edges of the "today" and "next level" columns. */
const NOW_R = SHEET_X + 306;
const NEXT_R = SHEET_X + SHEET_W - PAD;
/** Widest a benefit label, and each value column, may run. */
const LABEL_W = 176;
const NOW_W = 100;
const NEXT_W = 130;
const ROW_PX = 11;
/** Room under the rows for the shopkeeper's line, wrapped over two at most. */
const ROAST_H = 30;
/** And the ledger line under it: paid so far, this level, the bill to the cap. */
const LEDGER_H = 20;
/** Above the shop panel (depth 500), below the item info card (560). */
const DEPTH = 545;

export type ShopUpgradeSheet = {
  open(view: ShopUpgradeView): void;
  close(): void;
  destroy(): void;
  /** The sheet's live zones for the panel's e2e map; null while it is closed. */
  taps(): { confirm: Tap | null; close: Tap } | null;
};

type SheetHooks = { confirm: () => void; close: () => void };

type Built = {
  open(view: ShopUpgradeView): void;
  close(): void;
  destroy(): void;
  taps(): { confirm: Tap | null; close: Tap } | null;
};

/**
 * A lazily built upgrade sheet: the first `open` builds it, `close` hides it and
 * `destroy` tears the whole overlay down with its panel.
 */
export function createShopUpgradeSheet(
  scene: Phaser.Scene,
  skin: ShopSkin,
  hooks: SheetHooks,
): ShopUpgradeSheet {
  let built: Built | null = null;
  return {
    open: (view) => {
      built ??= buildSheet(scene, skin, hooks);
      built.open(view);
    },
    close: () => built?.close(),
    destroy: () => {
      built?.destroy();
      built = null;
    },
    taps: () => built?.taps() ?? null,
  };
}

/** The whole path priced: paid, this level (or the one just bought), to the cap. */
function ledgerLine(view: ShopUpgradeView): string {
  const bought = view.bought;
  const parts = [`PAID ${view.ledger.spent}g`];
  if (bought) parts.push(`LEVEL ${bought.level} COST ${bought.gold}g`);
  else if (!view.maxed) parts.push(`THIS LEVEL ${view.cost ?? 0}g`);
  parts.push(
    view.maxed
      ? "TOP LEVEL"
      : `${view.ledger.toMax}g TO MAX (${view.ledger.levelsLeft} MORE)`,
  );
  return parts.join(" · ");
}

function buildSheet(
  scene: Phaser.Scene,
  skin: ShopSkin,
  hooks: SheetHooks,
): Built {
  const root = scene.add
    .container(0, 0)
    .setDepth(DEPTH)
    .setScrollFactor(0)
    .setVisible(false);
  const kit = new DgKit(scene, root, skin);
  // Dim behind the sheet; visual only, the backdrop tap below takes the input.
  root.add(
    scene.add.rectangle(
      GAME.width / 2,
      GAME.height / 2,
      GAME.width,
      GAME.height,
      0x000000,
      0.66,
    ),
  );
  /** Everything above the backdrop is a build; closing destroys it again. */
  const base = root.list.length;
  let taps: { confirm: Tap | null; close: Tap } | null = null;

  /** The scene runs with `topOnly` off: stop the panel under the sheet acting. */
  const stop = (fn: () => void) => (event?: TapEvent) => {
    event?.stopPropagation?.();
    fn();
  };

  function clear(): void {
    for (const child of root.list.slice(base)) child.destroy();
    taps = null;
  }

  function close(): void {
    clear();
    root.setVisible(false);
  }

  function paint(view: ShopUpgradeView): void {
    // A bought level reports what it changed; the shop's next level is only
    // worth showing once the player asks for it again.
    const bought = view.bought;
    const listed = bought ? bought.rows : view.rows;
    const rows: UpgradeRow[] = listed.length
      ? listed
      : [{ label: "This level changes nothing", now: "", next: "" }];
    const rowsTop = SHEET_TOP + HEAD_H;
    const roastY = rowsTop + rows.length * ROW_H + 8;
    const ledgerY = roastY + ROAST_H;
    const footY = ledgerY + LEDGER_H + 2;
    const sheetH = footY + 44 + PAD - SHEET_TOP;
    // The broad zones come first: a tap outside closes the sheet, a tap on its
    // face does nothing, and the content's own zones (newer) run before both.
    kit.tap(
      0,
      0,
      GAME.width,
      GAME.height,
      stop(() => hooks.close()),
    );
    kit.tap(
      SHEET_X,
      SHEET_TOP,
      SHEET_W,
      sheetH,
      stop(() => {}),
    );

    paintHead(view, bought, sheetH);
    paintRows(rows, rowsTop, view.maxed && !bought);

    // The shopkeeper's line: the sheet's purchase feedback, and its answer to a
    // purse that cannot reach the price.
    kit.label(SHEET_X + PAD, roastY, bought ? bought.roast : view.roast, {
      size: 11,
      color: skin.inkSoft,
      wrap: SHEET_W - PAD * 2,
      lineSpacing: 2,
    });
    kit.label(SHEET_X + PAD, ledgerY, ledgerLine(view), {
      size: 8,
      bold: true,
      color: skin.inkFaint,
      letterSpacing: 1,
    });
    const confirmTap = paintFooter(view, footY);

    // The content's zones, newest last so they run before the panel's.
    const closeTap = kit.tap(
      SHEET_X + SHEET_W - 50,
      SHEET_TOP + 6,
      40,
      40,
      stop(() => hooks.close()),
    );
    taps = { confirm: confirmTap, close: closeTap };
  }

  /**
   * The sheet's face and title, then the column headings: which level the two
   * value columns belong to, and what they mean for this state.
   */
  function paintHead(
    view: ShopUpgradeView,
    bought: ShopUpgradeView["bought"],
    sheetH: number,
  ): void {
    const level = bought ? bought.level : view.level;
    kit.box(SHEET_X, SHEET_TOP, SHEET_W, sheetH, {
      fill: skin.plate,
      stroke: skin.plateEdge,
      strokeWidth: 2,
      radius: 0,
      rim: skin.plateRim,
    });
    kit.label(
      SHEET_X + PAD,
      SHEET_TOP + 16,
      `${view.title.toUpperCase()} · SHOP LEVEL ${level} OF ${view.maxLevel}`,
      { size: 9, bold: true, color: skin.inkSoft, letterSpacing: 1 },
    );
    kit.label(
      SHEET_X + PAD,
      SHEET_TOP + 34,
      bought
        ? `Level ${bought.level} bought`
        : view.maxed
          ? "Fully upgraded"
          : "What the next level buys",
      { size: 17, title: true, color: skin.titleInk },
    );
    kit.box(SHEET_X + PAD, SHEET_TOP + 76, SHEET_W - PAD * 2, 2, {
      fill: skin.plateEdge,
      radius: 0,
    });
    paintColumns(view);
  }

  /** Column headings, right-aligned over the value columns. */
  function paintColumns(view: ShopUpgradeView): void {
    const y = SHEET_TOP + 82;
    const colStyle = {
      size: 8,
      bold: true,
      color: skin.inkFaint,
      letterSpacing: 1,
      originX: 1,
    } as const;
    kit.label(SHEET_X + PAD, y, "BENEFIT", { ...colStyle, originX: 0 });
    const bought = view.bought;
    if (bought) {
      kit.label(NOW_R, y, `Before · LV ${bought.level - 1}`, colStyle);
      kit.label(NEXT_R, y, `Now · LV ${bought.level}`, colStyle);
      return;
    }
    if (view.maxed) {
      kit.label(NEXT_R, y, "In force", colStyle);
      return;
    }
    kit.label(NOW_R, y, `Today · LV ${view.level}`, colStyle);
    kit.label(NEXT_R, y, `At LV ${view.level + 1}`, colStyle);
  }

  /**
   * The benefit rows: the label, then today's value against the level's, or the
   * single value a top-level sheet reads in force.
   */
  function paintRows(
    rows: readonly UpgradeRow[],
    rowsTop: number,
    single: boolean,
  ): void {
    rows.forEach((row, i) => {
      const y = rowsTop + i * ROW_H + ROW_H / 2;
      kit
        .label(SHEET_X + PAD, y, row.label, {
          size: ROW_PX,
          color: skin.ink,
          originY: 0.5,
        })
        .fit(row.label, LABEL_W);
      if (single) {
        kit
          .label(NEXT_R, y, row.now, {
            size: ROW_PX,
            bold: true,
            color: skin.accentHi,
            originX: 1,
            originY: 0.5,
          })
          .fit(row.now, NEXT_W);
        return;
      }
      // Today's value is quiet; what the level becomes is the sheet's gold.
      kit
        .label(NOW_R, y, row.now, {
          size: ROW_PX,
          color: skin.inkSoft,
          originX: 1,
          originY: 0.5,
        })
        .fit(row.now, NOW_W);
      kit
        .label(NEXT_R, y, row.next, {
          size: ROW_PX,
          bold: true,
          color: skin.accentHi,
          originX: 1,
          originY: 0.5,
        })
        .fit(row.next, NEXT_W);
    });
  }

  /**
   * The close mark and the buttons: confirm pays, "Not now" leaves, and a level
   * just bought offers only the way back to the grid. Returns the confirm zone,
   * which is null exactly when there is nothing left to buy.
   */
  function paintFooter(view: ShopUpgradeView, footY: number): Tap | null {
    kit.box(SHEET_X + SHEET_W - 44, SHEET_TOP + 12, 28, 28, {
      fill: skin.btnNeutral,
      stroke: skin.btnNeutralEdge,
      strokeWidth: 2,
      radius: 0,
    });
    kit.label(SHEET_X + SHEET_W - 30, SHEET_TOP + 26, "×", {
      size: 18,
      bold: true,
      color: skin.btnNeutralInk,
      originX: 0.5,
      originY: 0.5,
    });
    if (view.bought) {
      kit.button(
        SHEET_X + PAD,
        footY,
        SHEET_W - PAD * 2,
        44,
        "DONE",
        "neutral",
        null,
        () => {},
        { size: 13 },
      );
      return null;
    }
    const confirmW = 250;
    const dismissX = SHEET_X + PAD + confirmW + 12;
    const dismissW = SHEET_W - PAD * 2 - confirmW - 12;
    kit
      .button(
        SHEET_X + PAD,
        footY,
        confirmW,
        44,
        view.maxed ? "MAX LEVEL" : `UPGRADE · ${view.cost ?? 0}g`,
        "buy",
        "coins",
        () => {},
        { size: 13 },
      )
      .set({ enabled: !view.maxed && view.affordable });
    kit.button(
      dismissX,
      footY,
      dismissW,
      44,
      view.maxed ? "CLOSE" : "NOT NOW",
      "neutral",
      null,
      () => {},
      { size: 13 },
    );
    const confirmTap = kit.tap(
      SHEET_X + PAD,
      footY,
      confirmW,
      44,
      stop(() => hooks.confirm()),
    );
    confirmTap.setEnabled(!view.maxed && view.affordable);
    kit.tap(
      dismissX,
      footY,
      dismissW,
      44,
      stop(() => hooks.close()),
    );
    return confirmTap;
  }

  function open(view: ShopUpgradeView): void {
    clear();
    root.setVisible(true);
    paint(view);
  }

  return {
    open,
    close,
    destroy: () => {
      close();
      root.destroy();
    },
    taps: () => taps,
  };
}
