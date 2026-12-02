import type Phaser from "phaser";
import { GAME } from "../../config";
import { DgKit, type Button, type Tap } from "../../ui/gearPanel/dgPanelKit";
import { DG_THEME, hexToInt } from "../../ui/theme/dgTheme";

/** One saved layout as the manager shows it. */
export type LayoutsPanelRow = {
  id: string;
  name: string;
  count: number;
  /** Footprints for the thumbnail (field tiles). */
  dots: ReadonlyArray<{ tileX: number; tileY: number; w: number; h: number }>;
};

export type LayoutsPanelView = {
  rows: readonly LayoutsPanelRow[];
  max: number;
  /** Layout open in the Sandbox editor. */
  activeId: string | null;
  /** Row the buttons act on. */
  selectedId: string | null;
  /** Delete was pressed once: the next press confirms. */
  confirmDelete: boolean;
  message: string;
};

export type LayoutsPanelHandlers = {
  onSelect(id: string): void;
  onEdit(): void;
  onNew(): void;
  onRename(): void;
  onDuplicate(): void;
  onDelete(): void;
  onClearAll(): void;
  onClose(): void;
};

const DEPTH = 400;
const PAD = 16;
const LIST_Y = 170;
const ROW_H = 64;
const ROW_GAP = 6;
/** Field size in tiles (thumbnail grid). */
const THUMB_COLS = 9;
const THUMB_ROWS = 22;
const THUMB_PX = 2;

/**
 * Saved-layouts manager of the Fortify Sandbox: list with name, structure
 * count and a tiny dot map; Edit / New / Rename / Copy / Delete (press twice) /
 * Clear all. Layouts are debug-mode data for Endless and Wave Planner. Drawn
 * with the DG kit (ornate card, dark rows, enamel buttons) like the gear panels.
 */
export class FortifyLayoutsPanel {
  private readonly root: Phaser.GameObjects.Container;
  private readonly kit: DgKit;
  private readonly rowLayer: Phaser.GameObjects.Container;
  private rowKit: DgKit;
  private rowTargets: Array<{ id: string; tap: Tap }> = [];
  private readonly head: ReturnType<DgKit["header"]>;
  private readonly message: Phaser.GameObjects.Text;
  private readonly buttons: Record<string, Button> = {};

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly handlers: LayoutsPanelHandlers,
    registerUi: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    const { width, height } = GAME;
    this.root = scene.add.container(0, 0).setDepth(DEPTH).setScrollFactor(0);
    registerUi(this.root);
    // Swallows taps so the field below never sees them.
    const block = scene.add
      .rectangle(width / 2, height / 2, width, height, 0x0c0a09, 1)
      .setInteractive();
    this.root.add(block);
    this.kit = new DgKit(scene, this.root);
    const kit = this.kit;
    this.head = kit.header("Layouts", () => handlers.onClose(), "sort", {
      pill: false,
    });
    // Canvas: a wrapped, centre-aligned message line.
    this.message = kit.text(width / 2, 126, "", {
      size: 13,
      color: DG_THEME.textSecondary,
      originX: 0.5,
      originY: 0.5,
      wrap: width - 2 * PAD - 16,
    });
    this.message.setAlign("center");
    this.rowLayer = scene.add.container(0, 0);
    this.root.add(this.rowLayer);
    this.rowKit = new DgKit(scene, this.rowLayer);

    const gap = 8;
    const w3 = (width - 2 * PAD - 2 * gap) / 3;
    const y1 = height - 190;
    const y2 = height - 130;
    const add = (
      id: string,
      label: string,
      slot: number,
      y: number,
      style: "equip" | "neutral" | "sell",
      icon: "hammer" | "sparkles" | "sort" | "refresh" | "close" | null,
      onTap: () => void,
    ): void => {
      this.buttons[id] = kit.button(
        PAD + slot * (w3 + gap),
        y,
        w3,
        46,
        label,
        style,
        icon,
        onTap,
        { size: 15 },
      );
    };
    add("edit", "Edit", 0, y1, "equip", "hammer", () => handlers.onEdit());
    add("new", "New", 1, y1, "neutral", "sparkles", () => handlers.onNew());
    add("rename", "Rename", 2, y1, "neutral", "sort", () =>
      handlers.onRename(),
    );
    add("copy", "Copy", 0, y2, "neutral", "refresh", () =>
      handlers.onDuplicate(),
    );
    add("delete", "Delete", 1, y2, "sell", "close", () => handlers.onDelete());
    add("clear-all", "Clear all", 2, y2, "sell", "close", () =>
      handlers.onClearAll(),
    );
    this.buttons.close = kit.button(
      PAD,
      height - 70,
      width - 2 * PAD,
      46,
      "Back to editor",
      "neutral",
      null,
      () => handlers.onClose(),
      { size: 16 },
    );
  }

  update(view: LayoutsPanelView): void {
    this.head.subtitle.setText(`Saved layouts ${view.rows.length}/${view.max}`);
    this.message.setText(
      view.message || "Used by Endless and Wave Planner. Not your base.",
    );
    this.rowLayer.removeAll(true);
    this.rowTargets = [];
    const kit = this.rowKit;
    const thumb = this.scene.add.graphics();
    this.rowLayer.add(thumb);
    view.rows.forEach((row, i) => {
      const y = LIST_Y + i * (ROW_H + ROW_GAP);
      const selected = row.id === view.selectedId;
      kit.box(PAD, y, GAME.width - 2 * PAD, ROW_H, {
        fill: selected ? DG_THEME.bgSelected : DG_THEME.bgRaised,
        stroke: selected ? DG_THEME.accentGoldBright : DG_THEME.borderIron,
        strokeWidth: selected ? 2 : 1,
        radius: 10,
        frame: "dark",
      });
      this.drawThumb(thumb, PAD + 14, y + ROW_H / 2, row);
      kit.label(PAD + 52, y + 12, row.name, {
        size: 16,
        bold: true,
        color: selected ? DG_THEME.accentGoldBright : DG_THEME.textPrimary,
      });
      kit.label(
        PAD + 52,
        y + 38,
        `${row.count} structure${row.count === 1 ? "" : "s"}`,
        { size: 13, color: DG_THEME.textSecondary },
      );
      if (row.id === view.activeId) {
        kit.label(GAME.width - PAD - 18, y + ROW_H / 2, "OPEN", {
          size: 12,
          bold: true,
          color: DG_THEME.statePositive,
          originX: 1,
          originY: 0.5,
          letterSpacing: 1.5,
        });
      }
      const tap = kit.tap(PAD, y, GAME.width - 2 * PAD, ROW_H, () =>
        this.handlers.onSelect(row.id),
      );
      this.rowTargets.push({ id: row.id, tap });
    });
    const sel = view.selectedId !== null;
    const canAdd = view.rows.length < view.max;
    this.enable("edit", sel);
    this.enable("rename", sel);
    this.enable("copy", sel && canAdd);
    this.enable("delete", sel);
    this.enable("new", canAdd);
    this.enable("clear-all", view.rows.length > 0);
    this.buttons.delete?.set({
      label: view.confirmDelete ? "Sure?" : "Delete",
    });
  }

  private enable(id: string, on: boolean): void {
    // Dimmed, still tappable (a refused action explains itself in the message line).
    const b = this.buttons[id];
    if (!b) return;
    for (const go of [b.box.g, b.label, b.icon]) go?.setAlpha(on ? 1 : 0.4);
  }

  private drawThumb(
    g: Phaser.GameObjects.Graphics,
    x: number,
    cy: number,
    row: LayoutsPanelRow,
  ): void {
    const px = THUMB_PX;
    const w = THUMB_COLS * px;
    const h = THUMB_ROWS * px;
    const top = cy - h / 2;
    g.fillStyle(0x0c0a09, 1);
    g.fillRect(x, top, w, h);
    g.lineStyle(1, hexToInt(DG_THEME.borderSteel), 1);
    g.strokeRect(x - 0.5, top - 0.5, w + 1, h + 1);
    g.fillStyle(hexToInt(DG_THEME.accentGold), 1);
    for (const d of row.dots) {
      g.fillRect(x + d.tileX * px, top + d.tileY * px, d.w * px, d.h * px);
    }
  }

  tapTargets(): Record<string, { x: number; y: number }> {
    const out: Record<string, { x: number; y: number }> = {};
    for (const [id, b] of Object.entries(this.buttons)) {
      out[`layouts:${id}`] = b.tap.center();
    }
    for (const r of this.rowTargets) {
      out[`layouts:row:${r.id}`] = r.tap.center();
    }
    return out;
  }

  destroy(): void {
    this.root.destroy();
  }
}
