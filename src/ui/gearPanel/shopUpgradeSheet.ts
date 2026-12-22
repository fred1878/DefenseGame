/**
 * The shop mockup's upgrade sheet (`mockups/shop-redesign.html`, plate II/III):
 * the shop and its level in one title, one row per benefit with its value
 * today beside what it becomes, a confirm that pays for the level and a "Not
 * now" that leaves the belt alone. A level just bought is reported on the same
 * sheet as before-and-after rows with the shopkeeper's line; at the top level
 * every benefit is listed with the value it is in force at.
 *
 * The sheet is built on each open and torn down on close, so a panel that never
 * upgrades pays nothing for it. The panel under it keeps its look but not its
 * input: while the sheet is up it holds the panel's hit targets, so no tap can
 * also reach a card or the belt behind. The wall's upgrade confirmation reuses
 * the same sheet (with no panel behind it, so `panelRoot` is null).
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import { holdInputIn } from "../../input/modalBackdrop";
import type { ShopSkin } from "../theme/shopTheme";
import { DgKit, type Tap, type TapEvent, type TapPointer } from "./dgPanelKit";
import type { UpgradeRow, UpgradeSheetView } from "./upgradeSheetTypes";

const SHEET_W = 464;
const SHEET_X = Math.round((GAME.width - SHEET_W) / 2);
/** The sheet's top edge; it grows downward to fit the rows it carries. */
const SHEET_TOP = 330;
const PAD = 18;
/** The title and the column headings, down to the first row. */
const HEAD_H = 84;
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
/** Above the shop panel (depth 500), below the item info card (560). */
const DEPTH = 545;

export type ShopUpgradeSheet = {
  open(view: UpgradeSheetView): void;
  close(): void;
  destroy(): void;
  /** The sheet's live zones for the panel's e2e map; null while it is closed. */
  taps(): { confirm: Tap | null; close: Tap; done?: Tap } | null;
};

type SheetHooks = { confirm: () => void; close: () => void };

type Built = {
  open(view: UpgradeSheetView): void;
  close(): void;
  destroy(): void;
  taps(): { confirm: Tap | null; close: Tap; done?: Tap } | null;
};

/**
 * A lazily built upgrade sheet: the first `open` builds it, `close` hides it and
 * `destroy` tears the whole overlay down with its panel.
 */
export function createShopUpgradeSheet(
  scene: Phaser.Scene,
  skin: ShopSkin,
  hooks: SheetHooks,
  panelRoot: Phaser.GameObjects.Container | null = null,
): ShopUpgradeSheet {
  let built: Built | null = null;
  return {
    open: (view) => {
      built ??= buildSheet(scene, skin, hooks, panelRoot);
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

/** The sheet's title: the shop's name and the level it stands at, out of its cap. */
function headLine(view: UpgradeSheetView, level: number): string {
  return `${view.title} · Level ${level} of ${view.maxLevel}`;
}

function buildSheet(
  scene: Phaser.Scene,
  skin: ShopSkin,
  hooks: SheetHooks,
  panelRoot: Phaser.GameObjects.Container | null,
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
  let taps: { confirm: Tap | null; close: Tap; done?: Tap } | null = null;
  /** Undo of the panel's held hit targets; null while the sheet is closed. */
  let heldPanelInput: (() => void) | null = null;

  const releasePanelInput = (): void => {
    heldPanelInput?.();
    heldPanelInput = null;
  };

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
    releasePanelInput();
    root.setVisible(false);
  }

  function paint(view: UpgradeSheetView): void {
    // A bought level reports what it changed; the shop's next level is only
    // worth showing once the player asks for it again.
    const bought = view.bought;
    const listed = bought ? bought.rows : view.rows;
    const rows: UpgradeRow[] = listed.length
      ? listed
      : [{ label: "This level changes nothing", now: "", next: "" }];
    const rowsTop = SHEET_TOP + HEAD_H;
    const roastY = rowsTop + rows.length * ROW_H + 8;
    const footY = roastY + ROAST_H + 2;
    const sheetH = footY + 44 + PAD - SHEET_TOP;
    /** True when a real pointer lies on the sheet's face rather than around it. */
    const onFace = (pointer?: TapPointer): boolean =>
      pointer !== undefined &&
      pointer.x >= SHEET_X &&
      pointer.x <= SHEET_X + SHEET_W &&
      pointer.y >= SHEET_TOP &&
      pointer.y <= SHEET_TOP + sheetH;
    // The backdrop comes first: it closes only on a tap around the face, so a
    // tap on the face itself is left to the content's own zones (newer) and is
    // safe whatever order the input plugin tests them in.
    kit.tap(0, 0, GAME.width, GAME.height, (event, pointer) => {
      if (onFace(pointer)) return;
      event?.stopPropagation?.();
      hooks.close();
    });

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
    const footer = paintFooter(view, footY);

    // The content's zones, newest last so they run before the panel's.
    const closeTap = kit.tap(
      SHEET_X + SHEET_W - 50,
      SHEET_TOP + 6,
      40,
      40,
      stop(() => hooks.close()),
    );
    taps = {
      confirm: footer.confirm,
      close: closeTap,
      ...(footer.done !== undefined ? { done: footer.done } : {}),
    };
  }

  /**
   * The sheet's face, its one title (the shop and the level it stands at), then
   * the column headings: which level the two value columns belong to.
   */
  function paintHead(
    view: UpgradeSheetView,
    bought: UpgradeSheetView["bought"],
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
    const title = headLine(view, level);
    kit
      .label(SHEET_X + PAD, SHEET_TOP + 18, title, {
        size: 17,
        title: true,
        color: skin.titleInk,
      })
      // The close mark owns the sheet's top right corner.
      .fit(title, SHEET_W - PAD * 2 - 60);
    kit.box(SHEET_X + PAD, SHEET_TOP + 56, SHEET_W - PAD * 2, 2, {
      fill: skin.plateEdge,
      radius: 0,
    });
    paintColumns(view);
  }

  /** Column headings, right-aligned over the value columns. */
  function paintColumns(view: UpgradeSheetView): void {
    const y = SHEET_TOP + 62;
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
  function paintFooter(
    view: UpgradeSheetView,
    footY: number,
  ): { confirm: Tap | null; done?: Tap } {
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
      const doneW = SHEET_W - PAD * 2;
      kit.button(
        SHEET_X + PAD,
        footY,
        doneW,
        44,
        "DONE",
        "neutral",
        null,
        () => {},
        { size: 13 },
      );
      const doneTap = kit.tap(
        SHEET_X + PAD,
        footY,
        doneW,
        44,
        stop(() => hooks.close()),
      );
      return { confirm: null, done: doneTap };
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
    return { confirm: confirmTap };
  }

  function open(view: UpgradeSheetView): void {
    clear();
    root.setVisible(true);
    // The dim still shows the panel, but the sheet answers every tap itself:
    // hold the panel's zones so nothing behind it stays hittable.
    releasePanelInput();
    heldPanelInput = panelRoot ? holdInputIn(panelRoot) : null;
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
