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
import type { CardLabel } from "./cardLabelAtlas";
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
    const rows: UpgradeRow[] = view.rows.length
      ? view.rows
      : [{ label: "This level changes nothing", now: "", next: "" }];
    const rowsTop = SHEET_TOP + HEAD_H;
    const footY = rowsTop + rows.length * ROW_H + 14;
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

    kit.box(SHEET_X, SHEET_TOP, SHEET_W, sheetH, {
      fill: skin.plate,
      stroke: skin.plateEdge,
      strokeWidth: 2,
      radius: 0,
      rim: skin.plateRim,
    });
    // Header: the shop and its rank, then the sheet's own title.
    kit.label(
      SHEET_X + PAD,
      SHEET_TOP + 16,
      `${view.title.toUpperCase()} · SHOP LEVEL ${view.level} OF ${view.maxLevel}`,
      { size: 9, bold: true, color: skin.inkSoft, letterSpacing: 1 },
    );
    kit.label(
      SHEET_X + PAD,
      SHEET_TOP + 34,
      view.maxed ? "Fully upgraded" : "What the next level buys",
      { size: 17, title: true, color: skin.titleInk },
    );
    kit.box(SHEET_X + PAD, SHEET_TOP + 76, SHEET_W - PAD * 2, 2, {
      fill: skin.plateEdge,
      radius: 0,
    });
    // Column headings, right-aligned over the value columns.
    const colsY = SHEET_TOP + 82;
    const colStyle = {
      size: 8,
      bold: true,
      color: skin.inkFaint,
      letterSpacing: 1,
    } as const;
    kit.label(SHEET_X + PAD, colsY, "Benefit".toUpperCase(), colStyle);
    if (view.maxed) {
      kit.label(NEXT_R, colsY, "In force", {
        ...colStyle,
        originX: 1,
      });
    } else {
      kit.label(NOW_R, colsY, `Today · LV ${view.level}`, {
        ...colStyle,
        originX: 1,
      });
      kit.label(NEXT_R, colsY, `At LV ${view.level + 1}`, {
        ...colStyle,
        originX: 1,
      });
    }

    const rowLabels: CardLabel[] = [];
    rows.forEach((row, i) => {
      const y = rowsTop + i * ROW_H + ROW_H / 2;
      const label = kit.label(SHEET_X + PAD, y, row.label, {
        size: ROW_PX,
        color: skin.ink,
        originY: 0.5,
      });
      label.fit(row.label, LABEL_W);
      rowLabels.push(label);
      if (view.maxed) {
        const value = kit.label(NEXT_R, y, row.now, {
          size: ROW_PX,
          bold: true,
          color: skin.accentHi,
          originX: 1,
          originY: 0.5,
        });
        value.fit(row.now, NEXT_W);
        rowLabels.push(value);
        return;
      }
      // Today's value is quiet; what the level becomes is the sheet's gold.
      const now = kit.label(NOW_R, y, row.now, {
        size: ROW_PX,
        color: skin.inkSoft,
        originX: 1,
        originY: 0.5,
      });
      now.fit(row.now, NOW_W);
      const next = kit.label(NEXT_R, y, row.next, {
        size: ROW_PX,
        bold: true,
        color: skin.accentHi,
        originX: 1,
        originY: 0.5,
      });
      next.fit(row.next, NEXT_W);
      rowLabels.push(now, next);
    });

    // Close mark, then the two buttons: confirm pays, "Not now" leaves.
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

    // The content's zones, newest last so they run before the panel's.
    const closeTap = kit.tap(
      SHEET_X + SHEET_W - 50,
      SHEET_TOP + 6,
      40,
      40,
      stop(() => hooks.close()),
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
    taps = { confirm: confirmTap, close: closeTap };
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
