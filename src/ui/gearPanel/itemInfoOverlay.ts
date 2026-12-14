/**
 * Full-screen "expanded info" card over the gear panels: every under-the-hood
 * number for one item (affix roll ranges, raw rolls, rarity data, base row and
 * the unrounded gameplay values). Sits above the panel in its own depth band and
 * pages through the rows, so a long unique never gets cut off.
 */
import type Phaser from "phaser";
import { GAME } from "../../config";
import type { ItemInfoView } from "../../gear/itemInfo";
import { holdInputIn } from "../../input/modalBackdrop";
import { DG_THEME } from "../theme/dgTheme";
import type { CardLabel } from "./cardLabelAtlas";
import { DgKit, type TapEvent } from "./dgPanelKit";

/* Covers the whole gear panel (header and action bar included), so the card
 * reads as one modal with a single close button. */
const PANEL_X = 12;
const PANEL_Y = 20;
const PANEL_W = 516;
const PANEL_H = 1160;
const PAD = 20;
const LINE_H = 18;
const BODY_TOP = PANEL_Y + 96;
const BODY_BOTTOM = PANEL_Y + PANEL_H - 56;
const LINES_PER_PAGE = Math.floor((BODY_BOTTOM - BODY_TOP) / LINE_H);
const LABEL_W = 168;
const VALUE_W = 292;
/** Above the gear panels (depth 500); `occludeBelow` hides only what is under 500. */
const DEPTH = 560;

/** One rendered line: a section heading, a label/value row, or a blank gap. */
type Line =
  | { kind: "gap" }
  | { kind: "section"; text: string }
  | { kind: "row"; label: string; value: string };

export type ItemInfoOverlay = {
  open(view: ItemInfoView): void;
  close(): void;
  destroy(): void;
};

/**
 * The expanded-info card, built on the first `open` and then kept hidden
 * between uses. A panel that never shows one therefore pays for nothing: the
 * card's frame, labels and tap zones are a full overlay's worth of textures.
 * `panelRoot` is the panel the card covers: its hit targets are held while the
 * card is up, so nothing behind it answers a tap.
 */
export function createItemInfoOverlay(
  scene: Phaser.Scene,
  panelRoot: Phaser.GameObjects.Container,
): ItemInfoOverlay {
  let built: ItemInfoOverlay | null = null;
  return {
    open: (view) => {
      built ??= buildItemInfoOverlay(scene, panelRoot);
      built.open(view);
    },
    close: () => built?.close(),
    destroy: () => {
      built?.destroy();
      built = null;
    },
  };
}

/** Build the (hidden) overlay; it is shown with `open` and hidden with `close`. */
function buildItemInfoOverlay(
  scene: Phaser.Scene,
  panelRoot: Phaser.GameObjects.Container,
): ItemInfoOverlay {
  const root = scene.add
    .container(0, 0)
    .setDepth(DEPTH)
    .setScrollFactor(0)
    .setVisible(false);
  const kit = new DgKit(scene, root);

  // Dim behind the card; visual only (the tap zones below handle input).
  const backdrop = scene.add.rectangle(
    GAME.width / 2,
    GAME.height / 2,
    GAME.width,
    GAME.height,
    0x000000,
    0.7,
  );
  root.add(backdrop);

  const panel = kit.box(PANEL_X, PANEL_Y, PANEL_W, PANEL_H, {
    fill: DG_THEME.bgPanel,
    stroke: DG_THEME.accentGold,
    strokeWidth: 1.5,
    radius: 14,
    frame: "dark",
  });
  const title = kit.label(PANEL_X + PAD, PANEL_Y + 20, "", {
    size: 22,
    title: true,
  });
  const subtitle = kit.label(PANEL_X + PAD, PANEL_Y + 52, "", {
    size: 12,
    color: DG_THEME.textSecondary,
  });
  kit.box(PANEL_X + PAD, PANEL_Y + 76, PANEL_W - PAD * 2, 1, {
    fill: DG_THEME.borderIron,
    radius: 0,
  });

  const closeBox = kit.box(PANEL_X + PANEL_W - 48, PANEL_Y + 16, 34, 34, {
    fill: DG_THEME.buttonNeutral,
    stroke: DG_THEME.borderSteel,
    strokeWidth: 1,
    radius: 10,
    frame: "btn",
  });
  const closeGlyph = kit.label(PANEL_X + PANEL_W - 31, PANEL_Y + 32, "×", {
    size: 20,
    bold: true,
    color: DG_THEME.textPrimary,
    originX: 0.5,
    originY: 0.5,
  });

  const prevBox = kit.box(
    PANEL_X + PANEL_W - 108,
    PANEL_Y + PANEL_H - 44,
    32,
    28,
    {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      radius: 6,
    },
  );
  const prevGlyph = kit.label(
    PANEL_X + PANEL_W - 92,
    PANEL_Y + PANEL_H - 29,
    "‹",
    {
      size: 18,
      bold: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
    },
  );
  const nextBox = kit.box(
    PANEL_X + PANEL_W - 70,
    PANEL_Y + PANEL_H - 44,
    32,
    28,
    {
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      radius: 6,
    },
  );
  const nextGlyph = kit.label(
    PANEL_X + PANEL_W - 54,
    PANEL_Y + PANEL_H - 29,
    "›",
    {
      size: 18,
      bold: true,
      color: DG_THEME.accentGold,
      originX: 0.5,
      originY: 0.5,
    },
  );
  const pageLabel = kit.label(
    PANEL_X + PANEL_W - 128,
    PANEL_Y + PANEL_H - 29,
    "",
    {
      size: 12,
      color: DG_THEME.textSecondary,
      originX: 1,
      originY: 0.5,
    },
  );

  let view: ItemInfoView | null = null;
  let page = 0;
  let pagesCache: Line[][] = [];
  /** Body labels of the page on screen, destroyed with it. */
  let bodyTexts: CardLabel[] = [];
  /** Undo of the panel's held hit targets; null while the card is closed. */
  let heldPanelInput: (() => void) | null = null;

  const releasePanelInput = (): void => {
    heldPanelInput?.();
    heldPanelInput = null;
  };

  /**
   * Split the sections into pages, keeping each section whole where it fits so
   * a page never starts with the tail of the previous section's rows.
   */
  const paginate = (sections: ItemInfoView["sections"]): Line[][] => {
    const out: Line[][] = [];
    let cur: Line[] = [];
    for (const section of sections) {
      const block: Line[] = [
        { kind: "section", text: section.title },
        ...section.fields.map((f) => ({
          kind: "row" as const,
          label: f.label,
          value: f.value,
        })),
      ];
      if (cur.length && cur.length + 1 + block.length > LINES_PER_PAGE) {
        out.push(cur);
        cur = [];
      }
      if (cur.length) cur.push({ kind: "gap" });
      cur.push(...block);
      // Only an oversized section (not seen in the catalogue) splits here.
      while (cur.length > LINES_PER_PAGE) {
        out.push(cur.slice(0, LINES_PER_PAGE));
        cur = cur.slice(LINES_PER_PAGE);
      }
    }
    if (cur.length) out.push(cur);
    return out.length ? out : [[]];
  };

  const clearBody = () => {
    for (const t of bodyTexts) t.obj.destroy();
    bodyTexts = [];
  };

  const render = () => {
    /* v8 ignore next -- render only runs from open() and an armed pager */
    if (!view) return;
    clearBody();
    const total = pagesCache.length;
    page = Math.max(0, Math.min(page, total - 1));
    /* v8 ignore next -- open() always caches at least one page */
    const slice = pagesCache[page] ?? [];
    let y = BODY_TOP;
    for (const line of slice) {
      if (line.kind === "section") {
        const t = kit.label(PANEL_X + PAD, y, line.text.toUpperCase(), {
          size: 11,
          bold: true,
          color: DG_THEME.accentGold,
          originY: 0,
          letterSpacing: 1.5,
        });
        bodyTexts.push(t);
      } else if (line.kind === "row") {
        const label = kit.label(PANEL_X + PAD, y, "", {
          size: 12,
          color: DG_THEME.textSecondary,
        });
        label.fit(line.label, LABEL_W);
        const value = kit.label(PANEL_X + PANEL_W - PAD, y, "", {
          size: 12,
          color: DG_THEME.textPrimary,
          originX: 1,
        });
        value.fit(line.value, VALUE_W);
        bodyTexts.push(label, value);
      }
      y += LINE_H;
    }
    const paged = total > 1;
    for (const go of [prevBox.g, prevGlyph, nextBox.g, nextGlyph]) {
      go.setVisible(paged);
    }
    prevGlyph.setAlpha(page > 0 ? 1 : 0.35);
    nextGlyph.setAlpha(page < total - 1 ? 1 : 0.35);
    prevTap.setEnabled(paged && page > 0);
    nextTap.setEnabled(paged && page < total - 1);
    pageLabel.setVisible(paged).setText(`${page + 1}/${total}`);
  };

  const showPage = (delta: number) => {
    page += delta;
    render();
  };

  const close = () => {
    view = null;
    pagesCache = [];
    page = 0;
    clearBody();
    setTaps(false);
    releasePanelInput();
    root.setVisible(false);
  };

  /**
   * The scene runs with `topOnly` off, so every overlapping zone receives the
   * event: each overlay zone stops propagation, or the panel's buttons under
   * the card would fire too. The plugin hands events to the newest zone first,
   * so the broad zones are created before the card's own buttons.
   */
  const stop = (fn: () => void) => (event?: TapEvent) => {
    event?.stopPropagation?.();
    fn();
  };
  const backdropTap = kit.tap(
    0,
    0,
    GAME.width,
    GAME.height,
    stop(() => close()),
  );
  const blockTap = kit.tap(
    PANEL_X,
    PANEL_Y,
    PANEL_W,
    PANEL_H,
    stop(() => {}),
  );
  const closeTap = kit.tap(
    PANEL_X + PANEL_W - 52,
    PANEL_Y + 12,
    42,
    42,
    stop(() => close()),
  );
  const prevTap = kit.tap(
    PANEL_X + PANEL_W - 112,
    PANEL_Y + PANEL_H - 48,
    40,
    36,
    stop(() => showPage(-1)),
  );
  const nextTap = kit.tap(
    PANEL_X + PANEL_W - 74,
    PANEL_Y + PANEL_H - 48,
    40,
    36,
    stop(() => showPage(1)),
  );

  // Hidden zones would still swallow panel taps, so only arm them while open.
  const setTaps = (on: boolean) => {
    backdropTap.setEnabled(on);
    blockTap.setEnabled(on);
    closeTap.setEnabled(on);
    if (!on) {
      prevTap.setEnabled(false);
      nextTap.setEnabled(false);
    }
  };
  setTaps(false);

  const open = (next: ItemInfoView) => {
    view = next;
    page = 0;
    pagesCache = paginate(next.sections);
    root.setVisible(true);
    // The card still shows the panel through its dim, but it answers every tap
    // itself: hold the panel's zones so nothing behind it stays hittable.
    releasePanelInput();
    heldPanelInput = holdInputIn(panelRoot);
    panel.paint({
      fill: DG_THEME.bgPanel,
      stroke: next.color,
      strokeWidth: 1.5,
      radius: 14,
      frame: "dark",
    });
    title.setText(next.title).setColor(next.color);
    title.fit(next.title, PANEL_W - PAD * 2 - 80);
    subtitle.setText(next.subtitle);
    subtitle.fit(next.subtitle, PANEL_W - PAD * 2 - 80);
    closeBox.paint({
      fill: DG_THEME.buttonNeutral,
      stroke: DG_THEME.borderSteel,
      strokeWidth: 1,
      radius: 10,
      frame: "btn",
    });
    closeGlyph.setColor(DG_THEME.textPrimary);
    setTaps(true);
    render();
  };

  return {
    open,
    close,
    destroy: () => {
      close();
      root.destroy();
    },
  };
}
