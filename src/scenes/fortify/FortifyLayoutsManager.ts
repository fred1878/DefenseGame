import type Phaser from "phaser";
import { playUiSfx, type UiSfx } from "../../audio/uiSfx";
import type { SaveGame } from "../../core/save/saveTypes";
import {
  clearAllLayouts,
  createLayout,
  deleteLayout,
  duplicateLayout,
  findLayout,
  type LayoutResult,
  renameLayout,
} from "../../structures/layouts";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { FortifyLayoutsPanel } from "./FortifyLayoutsPanel";
import { FortifyRenamePanel } from "./FortifyRenamePanel";

/** Run a panel control only when its input layer is the one on top. */
export type GuardLayer = <A extends unknown[]>(
  fn: (...a: A) => void,
) => (...a: A) => void;

/** What the manager needs from the scene: the real save, the open layout, and redraw hooks. */
export type FortifyLayoutsHost = {
  /** The real save: layouts are never edited inside the sandbox copy. */
  save(): SaveGame;
  /** Store a save a layout action returned and tell the launcher. */
  commit(save: SaveGame): void;
  /** Layout open in the sandbox editor (null: the base). */
  activeId(): string | null;
  /** Set the layout open in the sandbox editor. */
  setActiveId(id: string | null): void;
  /** Show a saved layout in the editor. */
  openInEditor(id: string): void;
  /** Rebuild the editor (its controller changed). */
  resetEditor(): void;
  /** Hide or show the editor chrome under the full-screen layouts panels. */
  setOverlayOpen(open: boolean): void;
};

/**
 * Saved-layouts manager of the Fortify Sandbox: owns the list panel, the rename
 * box on top of it, and the two-press confirm state. Every action runs on the
 * real save and hands it back through `commit`; the scene keeps the editor and
 * the sandbox layout it has open.
 */
export class FortifyLayoutsManager {
  private panel: FortifyLayoutsPanel | null = null;
  private rename: FortifyRenamePanel | null = null;
  private selected: string | null = null;
  private confirmDelete = false;
  private message = "";

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly host: FortifyLayoutsHost,
    /** UI objects (containers included) are drawn by the UI camera only. */
    private readonly registerUi: (go: Phaser.GameObjects.GameObject) => void,
    private readonly guard: GuardLayer,
  ) {}

  /** Open the manager (nothing to manage: the base layout has no saved list). */
  open(): void {
    if (this.panel || this.host.activeId() === null) return;
    this.selected = this.host.activeId();
    this.confirmDelete = false;
    this.message = "";
    this.panel = new FortifyLayoutsPanel(
      this.scene,
      {
        onSelect: this.guard((id: string) => {
          playUiSfx(this.scene, "click");
          this.selected = id;
          this.confirmDelete = false;
          this.update();
        }),
        onEdit: this.guard(() => this.edit()),
        onNew: this.guard(() => this.createNew()),
        onRename: this.guard(() => this.renameSelected()),
        onDuplicate: this.guard(() => this.duplicate()),
        onDelete: this.guard(() => this.remove()),
        onClearAll: this.guard(() => this.clearAll()),
        onClose: this.guard(() => this.close()),
      },
      this.registerUi,
    );
    this.host.setOverlayOpen(true);
    playUiSfx(this.scene, "panelOpen");
    this.update();
  }

  close(): void {
    this.closePanel(false);
  }

  /** `silent`: the action that led here already played its own clip. */
  private closePanel(silent: boolean): void {
    const wasOpen = this.panel !== null;
    this.closeRename();
    if (this.panel && !silent) playUiSfx(this.scene, "panelClose");
    this.panel?.destroy();
    this.panel = null;
    if (wasOpen) this.host.setOverlayOpen(false);
  }

  closeRename(): void {
    this.rename?.destroy();
    this.rename = null;
  }

  isOpen(): boolean {
    return this.panel !== null;
  }

  isRenaming(): boolean {
    return this.rename !== null;
  }

  /** Canvas points of the controls the manager shows, or null when it is closed. */
  tapTargets(): Record<string, { x: number; y: number }> | null {
    if (this.rename) return this.rename.tapTargets();
    if (this.panel) return this.panel.tapTargets();
    return null;
  }

  /** Repaint the list from the real save. */
  update(): void {
    const cfg = getStructuresConfig();
    this.panel?.update({
      rows: this.host.save().defense.layouts.map((l) => ({
        id: l.id,
        name: l.name,
        count: l.structures.length,
        dots: l.structures.map((st) => ({
          tileX: st.tileX,
          tileY: st.tileY,
          w: cfg.types[st.typeId].w,
          h: cfg.types[st.typeId].h,
        })),
      })),
      max: cfg.maxSavedLayouts,
      activeId: this.host.activeId(),
      selectedId: this.selected,
      confirmDelete: this.confirmDelete,
      message: this.message,
    });
  }

  /** Apply a layout-rules result: new save, message, optional new selection. */
  private applyResult(
    r: LayoutResult,
    select?: boolean,
    okSfx: UiSfx = "equip",
  ): void {
    this.message = r.message;
    this.confirmDelete = false;
    playUiSfx(this.scene, r.ok ? okSfx : "error");
    if (r.ok) {
      this.host.commit(r.save);
      if (select) this.selected = r.id;
    }
    this.update();
  }

  private edit(): void {
    const id = this.selected;
    if (id === null || !findLayout(this.host.save(), id)) return;
    this.host.openInEditor(id);
  }

  private createNew(): void {
    const save = this.host.save();
    const made = createLayout(
      getStructuresConfig(),
      save,
      `Layout ${save.defense.layouts.length + 1}`,
    );
    this.applyResult(made, true);
  }

  private renameSelected(): void {
    const id = this.selected;
    const layout = id === null ? undefined : findLayout(this.host.save(), id);
    if (!id || !layout) return;
    if (this.rename) return;
    playUiSfx(this.scene, "click");
    const cfg = getStructuresConfig();
    this.rename = new FortifyRenamePanel(
      this.scene,
      layout.name,
      cfg.layoutNameMaxLen,
      {
        onSubmit: (name) => {
          this.closeRename();
          this.applyResult(renameLayout(cfg, this.host.save(), id, name));
        },
        onCancel: () => {
          playUiSfx(this.scene, "click");
          this.closeRename();
        },
      },
      this.registerUi,
    );
  }

  private duplicate(): void {
    const id = this.selected;
    if (id === null) return;
    this.applyResult(
      duplicateLayout(getStructuresConfig(), this.host.save(), id),
      true,
    );
  }

  private remove(): void {
    const id = this.selected;
    if (id === null) return;
    if (!this.confirmDelete) {
      playUiSfx(this.scene, "click");
      this.confirmDelete = true;
      this.message = "Press Delete again to confirm";
      this.update();
      return;
    }
    const r = deleteLayout(this.host.save(), id);
    this.applyResult(r, undefined, "sell");
    if (!r.ok) return;
    this.selected = this.host.save().defense.layouts[0]?.id ?? null;
    if (id === this.host.activeId()) this.afterActiveLayoutRemoved();
    this.update();
  }

  private clearAll(): void {
    if (!this.confirmDelete) {
      playUiSfx(this.scene, "click");
      this.confirmDelete = true;
      this.message = "Press Clear all again to delete every layout";
      this.update();
      return;
    }
    playUiSfx(this.scene, "sell");
    this.host.commit(clearAllLayouts(this.host.save()));
    this.selected = null;
    this.confirmDelete = false;
    this.message = "All layouts deleted";
    this.afterActiveLayoutRemoved();
    this.update();
  }

  /** The layout open in the editor is gone: open another, or fall back to the base. */
  private afterActiveLayoutRemoved(): void {
    const save = this.host.save();
    const next = save.defense.layouts[0]?.id ?? null;
    if (next === null) {
      this.host.setActiveId(null);
      this.closePanel(true);
    } else if (!findLayout(save, this.host.activeId() ?? "")) {
      this.host.setActiveId(next);
    }
    this.host.resetEditor();
  }
}
