import type Phaser from "phaser";
import { GAME } from "../../config";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import { uiTextStyle } from "../../ui/layout/uiTextStyle";
import { PALETTE, PALETTE_CSS } from "../../ui/theme/uiPalette";
import {
  createTouchButton,
  type TouchButtonHandle,
} from "../../ui/touch/touchButton";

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

const ROW_H = 56;
const DEPTH = 400;
/** Field size in tiles (thumbnail grid). */
const THUMB_COLS = 9;
const THUMB_ROWS = 22;
const THUMB_PX = 2;

/**
 * Saved-layouts manager of the Fortify Sandbox: list with name, structure
 * count and a tiny dot map; New / Rename / Duplicate / Delete (press twice) /
 * Clear all. Layouts are debug-mode data for Endless and Wave Planner.
 */
export class FortifyLayoutsPanel {
  private readonly objects: Phaser.GameObjects.GameObject[] = [];
  private rowObjects: Phaser.GameObjects.GameObject[] = [];
  private rowTargets: Array<{ id: string; x: number; y: number }> = [];
  private readonly title: Phaser.GameObjects.Text;
  private readonly message: Phaser.GameObjects.Text;
  private readonly buttons: Record<string, TouchButtonHandle> = {};
  private readonly thumb: Phaser.GameObjects.Graphics;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly handlers: LayoutsPanelHandlers,
    private readonly registerUi: (go: Phaser.GameObjects.GameObject) => void,
  ) {
    const { width, height } = GAME;
    const block = scene.add
      .rectangle(width / 2, height / 2, width, height, 0x000000, 0.78)
      .setScrollFactor(0)
      .setDepth(DEPTH)
      .setInteractive();
    this.track(block);
    const panel = scene.add
      .rectangle(
        width / 2,
        height / 2,
        width - scaleUiX(24),
        height - scaleUiY(120),
        PALETTE.zinc800,
        1,
      )
      .setStrokeStyle(2, PALETTE.zinc500)
      .setScrollFactor(0)
      .setDepth(DEPTH + 1);
    this.track(panel);
    this.title = this.text(
      width / 2,
      scaleUiY(86),
      "",
      20,
      PALETTE_CSS.zinc50,
      [0.5, 0.5],
    );
    this.message = this.text(
      width / 2,
      scaleUiY(108),
      "",
      13,
      PALETTE_CSS.zinc300,
      [0.5, 0.5],
    );
    this.thumb = scene.add
      .graphics()
      .setScrollFactor(0)
      .setDepth(DEPTH + 3);
    this.track(this.thumb);

    const by = height - scaleUiY(150);
    const add = (
      id: string,
      label: string,
      cx: number,
      cy: number,
      w: number,
      onPress: () => void,
      green = false,
    ): void => {
      const handle = createTouchButton(scene, cx, cy, label, onPress, {
        width: scaleUiX(w),
        height: scaleUiY(40),
        depth: DEPTH + 5,
        fontSize: `${scaleUiX(14)}px`,
        fillColor: green ? PALETTE.green700 : PALETTE.zinc700,
        strokeColor: green ? PALETTE.green400 : PALETTE.zinc400,
        tapPadding: scaleUiX(3),
        activateOn: "pointerup",
      });
      this.track(handle.container);
      this.buttons[id] = handle;
    };
    add("edit", "Edit", scaleUiX(65), by, 110, () => handlers.onEdit(), true);
    add("new", "New", scaleUiX(195), by, 110, () => handlers.onNew());
    add("rename", "Rename", scaleUiX(325), by, 110, () => handlers.onRename());
    add("copy", "Copy", scaleUiX(65), by + scaleUiY(48), 110, () =>
      handlers.onDuplicate(),
    );
    add("delete", "Delete", scaleUiX(195), by + scaleUiY(48), 110, () =>
      handlers.onDelete(),
    );
    add("clear-all", "Clear all", scaleUiX(325), by + scaleUiY(48), 110, () =>
      handlers.onClearAll(),
    );
    add("close", "Close", scaleUiX(195), by + scaleUiY(96), 150, () =>
      handlers.onClose(),
    );
  }

  private track(go: Phaser.GameObjects.GameObject): void {
    this.objects.push(go);
    this.registerUi(go);
  }

  private text(
    x: number,
    y: number,
    s: string,
    size: number,
    color: string,
    origin: [number, number] = [0, 0],
  ): Phaser.GameObjects.Text {
    const t = this.scene.add
      .text(
        x,
        y,
        s,
        uiTextStyle(this.scene, { fontSize: `${scaleUiX(size)}px`, color }),
      )
      .setOrigin(origin[0], origin[1])
      .setScrollFactor(0)
      .setDepth(DEPTH + 2);
    this.track(t);
    return t;
  }

  update(view: LayoutsPanelView): void {
    this.title.setText(`Saved layouts ${view.rows.length}/${view.max}`);
    this.message.setText(
      view.message || "Used by Endless and Wave Planner. Not your base.",
    );
    for (const o of this.rowObjects) {
      const i = this.objects.indexOf(o);
      if (i >= 0) this.objects.splice(i, 1);
      o.destroy();
    }
    this.rowObjects = [];
    this.rowTargets = [];
    this.thumb.clear();
    const left = scaleUiX(26);
    const rowW = GAME.width - scaleUiX(52);
    view.rows.forEach((row, i) => {
      const cy = scaleUiY(150) + i * scaleUiY(ROW_H) + scaleUiY(ROW_H) / 2;
      const selected = row.id === view.selectedId;
      const bg = this.scene.add
        .rectangle(
          GAME.width / 2,
          cy,
          rowW,
          scaleUiY(ROW_H - 6),
          selected ? PALETTE.green700 : PALETTE.zinc700,
          1,
        )
        .setStrokeStyle(2, selected ? PALETTE.green400 : PALETTE.zinc500)
        .setScrollFactor(0)
        .setDepth(DEPTH + 2)
        .setInteractive();
      bg.on("pointerup", () => this.handlers.onSelect(row.id));
      this.rowObjects.push(bg);
      this.track(bg);
      const name = this.text(
        left + scaleUiX(40),
        cy - scaleUiY(10),
        row.id === view.activeId ? `${row.name} (open)` : row.name,
        15,
        PALETTE_CSS.zinc50,
        [0, 0.5],
      );
      const count = this.text(
        left + scaleUiX(40),
        cy + scaleUiY(12),
        `${row.count} structure${row.count === 1 ? "" : "s"}`,
        12,
        PALETTE_CSS.zinc300,
        [0, 0.5],
      );
      this.rowObjects.push(name, count);
      this.drawThumb(left + scaleUiX(8), cy, row);
      this.rowTargets.push({ id: row.id, x: GAME.width / 2, y: cy });
    });
    const sel = view.selectedId !== null;
    this.setEnabled("edit", sel);
    this.setEnabled("rename", sel);
    this.setEnabled("copy", sel && view.rows.length < view.max);
    this.setEnabled("delete", sel);
    this.setEnabled("new", view.rows.length < view.max);
    this.setEnabled("clear-all", view.rows.length > 0);
    this.buttons.delete?.setLabel(view.confirmDelete ? "Sure?" : "Delete");
  }

  private setEnabled(id: string, on: boolean): void {
    this.buttons[id]?.container.setAlpha(on ? 1 : 0.4);
  }

  private drawThumb(x: number, cy: number, row: LayoutsPanelRow): void {
    const px = THUMB_PX;
    const w = THUMB_COLS * px;
    const h = THUMB_ROWS * px;
    const top = cy - h / 2;
    this.thumb.fillStyle(0x0c0c0e, 1);
    this.thumb.fillRect(x, top, w, h);
    this.thumb.fillStyle(0xfbbf24, 1);
    for (const d of row.dots) {
      this.thumb.fillRect(
        x + d.tileX * px,
        top + d.tileY * px,
        d.w * px,
        d.h * px,
      );
    }
  }

  tapTargets(): Record<string, { x: number; y: number }> {
    const out: Record<string, { x: number; y: number }> = {};
    for (const [id, b] of Object.entries(this.buttons)) {
      out[`layouts:${id}`] = { x: b.container.x, y: b.container.y };
    }
    for (const r of this.rowTargets) {
      out[`layouts:row:${r.id}`] = { x: r.x, y: r.y };
    }
    return out;
  }

  destroy(): void {
    for (const o of this.objects) o.destroy();
    for (const b of Object.values(this.buttons)) b.container.destroy();
    this.objects.length = 0;
    this.rowObjects = [];
  }
}
