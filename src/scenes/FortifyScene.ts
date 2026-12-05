import Phaser from "phaser";
import { playCoinDeltaSfx } from "../audio/coinEconomySfx";
import { GAME } from "../config";
import {
  defenseFieldTiles,
  defenseHalfHeight,
  defenseTileCenter,
} from "../config/defense";
import { readLayoutPick, setLayoutPick } from "../core/defenseLayoutPick";
import { getDataStore } from "../core/registryKeys";
import type { SaveGame } from "../core/save/saveTypes";
import { debugEconomyPolicy } from "../debug/debugEconomy";
import { publishE2E } from "../e2e/e2eGlobal";
import { isE2EEnabled } from "../e2e/e2eMode";
import { configureSceneInput } from "../input/inputTuning";
import { FortifyController } from "../structures/fortifyController";
import {
  applySandboxEdit,
  clearAllLayouts,
  createLayout,
  deleteLayout,
  duplicateLayout,
  findLayout,
  layoutFromBase,
  type LayoutResult,
  renameLayout,
  SANDBOX_POLICY,
  SANDBOX_RULES,
  sandboxEditSave,
  setLayoutStructures,
} from "../structures/layouts";
import type { PlacementError } from "../structures/placement";
import { structureBuildCost, yardLevel } from "../structures/structureEconomy";
import { getStructuresConfig } from "../structures/structuresConfig";
import type { StructureTypeId } from "../structures/structureTypes";
import { upgradeYard } from "../systems/townBuildingMenu";
import type { StructureArt } from "../world/structureArt";
import { reportFatal } from "../ui/panels/FatalErrorPanel";
import {
  paintFieldOverlay,
  paintGhost,
  paintRangePreview,
} from "./fortify/fortifyFieldPaint";
import {
  clampFortifyCenterY,
  worldToFieldTile,
} from "./fortify/fortifyGeometry";
import { FortifyLayoutsPanel } from "./fortify/FortifyLayoutsPanel";
import type { OverlayTile } from "./fortify/fortifyOverlay";
import { FortifyRenamePanel } from "./fortify/FortifyRenamePanel";
import { fortifyUiView } from "./fortify/fortifySceneView";
import { syncStructureArt } from "./fortify/fortifyStructureArt";
import {
  FortifyUi,
  fortifyLayout,
  type FortifyUiView,
} from "./fortify/FortifyUi";
import { buildFortifyWorld } from "./fortify/fortifyWorldSetup";
import {
  closeTownSetupScene,
  TOWN_FORTIFY_SCENE_KEY,
  type FortifyLaunchData,
} from "./town/townSetupSceneLifecycle";
import {
  ensureTownReachableReady,
  isTownReachableReady,
} from "./loading/GameAssetLoader";

/** Which UI owns input: the Fortify screen, the layouts manager, or the rename box on top of it. */
type InputLayer = "main" | "layouts" | "rename";

/** A press that picked up a structure: a drag past the threshold moves it. */
type StructureGrab = {
  uid: string;
  /** Tile the press landed on (a tap there selects the structure). */
  tileX: number;
  tileY: number;
  /** Pressed tile minus the structure's anchor tile, so a drop lands under the body. */
  offX: number;
  offY: number;
  /** Screen point the press started at (for the drag threshold). */
  x: number;
  y: number;
};

/** Pointer travel (screen px) that turns a press into a camera drag instead of a tap. */
const DRAG_THRESHOLD_PX = 10;

/**
 * Fortify: the daytime build screen. A scrollable view of the real night
 * field on its 64 px tile grid where the player places, moves and sells
 * structures (rules in `src/structures/`). Launched over a paused Town.
 */
export class FortifyScene extends Phaser.Scene {
  private launch!: FortifyLaunchData;
  private ctl!: FortifyController;
  /** The real save (the sandbox edits a virtual copy and only folds layouts back). */
  private realSave!: SaveGame;
  private sandboxId: string | null = null;
  private layoutsPanel: FortifyLayoutsPanel | null = null;
  private renamePanel: FortifyRenamePanel | null = null;
  /** Input layer that was on top when the current press began. */
  private downLayer: InputLayer = "main";
  private panelSelected: string | null = null;
  private panelConfirmDelete = false;
  private panelMessage = "";
  private ui: FortifyUi | null = null;
  private worldCam!: Phaser.Cameras.Scene2D.Camera;
  private worldLayer!: Phaser.GameObjects.Layer;
  private overlay!: Phaser.GameObjects.Graphics;
  private readonly art = new Map<string, StructureArt>();
  private hint = "";
  private zoom = 1;
  private previewTile: { tileX: number; tileY: number } | null = null;
  /**
   * Tile the placement ghost sits on: the hovered tile (mouse), or the tile
   * of a refused tap (touch), so the reason shows where the player aimed.
   */
  private ghostTile: { tileX: number; tileY: number } | null = null;
  private ghostLabel: Phaser.GameObjects.Text | null = null;
  /** Overlay kinds from the last draw (e2e). */
  private lastOverlay: OverlayTile[] = [];
  private dragFrom: { x: number; y: number; scrollY: number } | null = null;
  private structureDrag: StructureGrab | null = null;
  private dragging = false;

  constructor() {
    super({ key: TOWN_FORTIFY_SCENE_KEY });
  }

  init(data: FortifyLaunchData): void {
    this.launch = data;
    this.art.clear();
    this.ui = null;
    this.dragFrom = null;
    this.structureDrag = null;
    this.dragging = false;
    this.hint = "";
    this.downLayer = "main";
    this.layoutsPanel = null;
    this.renamePanel = null;
  }

  create(): void {
    configureSceneInput(this);
    const store = getDataStore(this.registry);
    const open = (): void => this.build();
    if (isTownReachableReady(this.game, store)) {
      open();
      return;
    }
    void ensureTownReachableReady(this, store)
      .then(() => {
        // A night can take the prefetch over mid-flight; Fortify is stopped by
        // the time it settles, so there is nothing left to build into.
        if (!this.sys.isActive()) return;
        open();
      })
      .catch((err) => {
        reportFatal(this, {
          title: "Could not load Fortify",
          message: "Check your connection and try again.",
          error: err,
          onRetry: () => this.scene.restart(this.launch),
          onClose: () => this.close(),
        });
      });
  }

  private build(): void {
    const reg = this.registry;
    const cfg = getStructuresConfig();
    this.realSave = this.launch.getSave();
    this.sandboxId = null;
    this.layoutsPanel = null;
    this.ctl = this.makeController();
    const layout = fortifyLayout();
    const world = buildFortifyWorld(this, layout, this.realSave);
    this.worldCam = world.worldCam;
    this.worldLayer = world.worldLayer;
    this.overlay = world.overlay;
    this.ghostLabel = world.ghostLabel;
    this.zoom = world.zoom;

    // Runs after the pressed objects' own pointerdown, before any release.
    this.input.on("pointerdown", () => {
      this.downLayer = this.activeLayer();
    });

    this.ui = new FortifyUi(
      this,
      cfg,
      {
        onClose: this.guard("main", () => this.close()),
        onUpgradeYard: this.guard("main", () => this.buyYardLevel()),
        onArm: this.guard("main", (typeId) => this.arm(typeId)),
        onSell: this.guard("main", () => this.sell()),
        onDone: this.guard("main", () => this.done()),
        onRepairAll: this.guard("main", () => this.repairAll()),
        onRepair: this.guard("main", () => this.repairOne()),
        onRebuild: this.guard("main", () => this.rebuild()),
        onUpgrade: this.guard("main", () => this.upgrade()),
        onToggleMode: this.guard("main", () => this.toggleMode()),
        onLayouts: this.guard("main", () => this.openLayouts()),
        onCopyBase: this.guard("main", () => this.copyBase()),
        onClearLayout: this.guard("main", () => this.clearLayout()),
      },
      (go) => this.hideFromWorld(go),
    );

    const zone = this.add
      .zone(
        GAME.width / 2,
        layout.viewportY + layout.viewportH / 2,
        GAME.width,
        layout.viewportH,
      )
      .setScrollFactor(0)
      .setInteractive();
    this.worldCam.ignore(zone);
    zone.on("pointerdown", (p: Phaser.Input.Pointer) => this.onDown(p));
    zone.on("pointermove", (p: Phaser.Input.Pointer) => this.onMove(p));
    zone.on("pointerup", (p: Phaser.Input.Pointer) => this.onUp(p));
    zone.on("pointerupoutside", () => {
      this.dragFrom = null;
      this.structureDrag = null;
      if (this.ctl.movingUid) this.cancelStructureDrag();
    });

    const focus = defenseTileCenter(
      Math.floor(defenseFieldTiles().cols / 2),
      9,
      reg,
    );
    this.centerCameraY(focus.y);
    this.events.once("shutdown", () => {
      this.closeRename();
      this.ui?.destroy();
      this.ui = null;
    });
    this.hint = "Pick a structure below, then tap a tile";
    this.refresh();
    // Opened by a setup panel's Edit button: straight into the Sandbox.
    if (this.launch.startInSandbox) this.toggleMode();
    if (isE2EEnabled()) publishE2E({ scene: "Town", ready: true });
  }

  /** Controller for the current mode: the base layout, or one saved layout under the sandbox rules. */
  private makeController(): FortifyController {
    const cfg = getStructuresConfig();
    const id = this.sandboxId;
    if (id === null) {
      return new FortifyController(
        cfg,
        this.realSave,
        (save) => this.commitReal(save),
        debugEconomyPolicy(this.registry),
      );
    }
    return new FortifyController(
      cfg,
      sandboxEditSave(cfg, this.realSave, id),
      (edited) =>
        this.commitReal(applySandboxEdit(cfg, this.realSave, id, edited)),
      SANDBOX_POLICY,
      SANDBOX_RULES,
    );
  }

  private commitReal(save: SaveGame): void {
    playCoinDeltaSfx(this, this.realSave.gold, save.gold);
    this.realSave = save;
    this.launch.onSaveChanged(save);
  }

  /** Swap the controller (mode or layout changed) and redraw from scratch. */
  private resetEditor(): void {
    for (const art of this.art.values()) art.destroy();
    this.art.clear();
    this.previewTile = null;
    this.ghostTile = null;
    this.structureDrag = null;
    this.ctl = this.makeController();
    this.hint = this.defaultHint();
    this.refresh();
  }

  private toggleMode(): void {
    if (this.sandboxId !== null) {
      this.sandboxId = null;
      this.closeLayouts();
      this.resetEditor();
      return;
    }
    const id = this.sandboxLayoutToOpen();
    if (id === null) {
      this.refresh();
      return;
    }
    this.sandboxId = id;
    // The debug run uses whatever the sandbox edits (same as the manager's Edit).
    setLayoutPick(this.registry, { kind: "saved", id });
    this.resetEditor();
  }

  /**
   * Layout the Sandbox opens: the picked saved layout; with "Current" picked,
   * a fresh copy of the base when a setup panel's Edit opened Fortify (so the
   * run uses what was just edited), otherwise the first saved layout. Creates
   * one when needed; null (with a hint) when the layout limit blocks that.
   */
  private sandboxLayoutToOpen(): string | null {
    const picked = readLayoutPick(this.registry, this.realSave);
    if (picked.kind === "saved") return picked.id;
    const first = this.realSave.defense.layouts[0]?.id ?? null;
    if (first !== null && !this.launch.startInSandbox) return first;
    const cfg = getStructuresConfig();
    const made = createLayout(
      cfg,
      this.realSave,
      "Current copy",
      layoutFromBase(cfg, this.realSave),
    );
    if (made.ok) {
      this.commitReal(made.save);
      return made.id;
    }
    this.hint = made.message;
    return first;
  }

  private copyBase(): void {
    const id = this.sandboxId;
    if (id === null) return;
    const cfg = getStructuresConfig();
    const copied = layoutFromBase(cfg, this.realSave);
    this.commitReal(setLayoutStructures(cfg, this.realSave, id, copied));
    this.resetEditor();
    this.hint = `Copied ${copied.length} structures from the base`;
    this.refresh();
  }

  private clearLayout(): void {
    const id = this.sandboxId;
    if (id === null) return;
    this.commitReal(
      setLayoutStructures(getStructuresConfig(), this.realSave, id, []),
    );
    this.resetEditor();
    this.hint = "Layout cleared";
    this.refresh();
  }

  // ---- saved-layouts manager ----

  private openLayouts(): void {
    if (this.layoutsPanel || this.sandboxId === null) return;
    this.panelSelected = this.sandboxId;
    this.panelConfirmDelete = false;
    this.panelMessage = "";
    this.layoutsPanel = new FortifyLayoutsPanel(
      this,
      {
        onSelect: this.guard("layouts", (id: string) => {
          this.panelSelected = id;
          this.panelConfirmDelete = false;
          this.refreshLayouts();
        }),
        onEdit: this.guard("layouts", () => this.layoutsEdit()),
        onNew: this.guard("layouts", () => this.layoutsNew()),
        onRename: this.guard("layouts", () => this.layoutsRename()),
        onDuplicate: this.guard("layouts", () => this.layoutsDuplicate()),
        onDelete: this.guard("layouts", () => this.layoutsDelete()),
        onClearAll: this.guard("layouts", () => this.layoutsClearAll()),
        onClose: this.guard("layouts", () => this.closeLayouts()),
      },
      (go) => this.hideFromWorld(go),
    );
    this.refreshLayouts();
  }

  private closeLayouts(): void {
    this.closeRename();
    this.layoutsPanel?.destroy();
    this.layoutsPanel = null;
  }

  private activeLayer(): InputLayer {
    if (this.renamePanel) return "rename";
    return this.layoutsPanel ? "layouts" : "main";
  }

  /**
   * A control of `layer` acts only when its layer is on top now and was on top
   * when the press began. Top-only input is off game-wide, so one release
   * reaches every overlapping control: this keeps a panel that closes on
   * release from also pressing whatever lies beneath it.
   */
  private guard<A extends unknown[]>(
    layer: InputLayer,
    fn: (...a: A) => void,
  ): (...a: A) => void {
    return (...a) => {
      if (this.downLayer === layer && this.activeLayer() === layer) fn(...a);
    };
  }

  private refreshLayouts(): void {
    const cfg = getStructuresConfig();
    this.layoutsPanel?.update({
      rows: this.realSave.defense.layouts.map((l) => ({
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
      activeId: this.sandboxId,
      selectedId: this.panelSelected,
      confirmDelete: this.panelConfirmDelete,
      message: this.panelMessage,
    });
  }

  /** Apply a layout-rules result: new save, message, optional new selection. */
  private applyLayoutResult(r: LayoutResult, select?: boolean): void {
    this.panelMessage = r.message;
    this.panelConfirmDelete = false;
    if (r.ok) {
      this.commitReal(r.save);
      if (select) this.panelSelected = r.id;
    }
    this.refreshLayouts();
  }

  private layoutsEdit(): void {
    const id = this.panelSelected;
    if (id === null || !findLayout(this.realSave, id)) return;
    this.sandboxId = id;
    setLayoutPick(this.registry, { kind: "saved", id });
    this.closeLayouts();
    this.resetEditor();
  }

  private layoutsNew(): void {
    const made = createLayout(
      getStructuresConfig(),
      this.realSave,
      `Layout ${this.realSave.defense.layouts.length + 1}`,
    );
    this.applyLayoutResult(made, true);
  }

  private layoutsRename(): void {
    const id = this.panelSelected;
    const layout = id === null ? undefined : findLayout(this.realSave, id);
    if (!id || !layout) return;
    if (this.renamePanel) return;
    const cfg = getStructuresConfig();
    this.renamePanel = new FortifyRenamePanel(
      this,
      layout.name,
      cfg.layoutNameMaxLen,
      {
        onSubmit: (name) => {
          this.closeRename();
          this.applyLayoutResult(renameLayout(cfg, this.realSave, id, name));
        },
        onCancel: () => this.closeRename(),
      },
      (go) => this.hideFromWorld(go),
    );
  }

  private closeRename(): void {
    this.renamePanel?.destroy();
    this.renamePanel = null;
  }

  private layoutsDuplicate(): void {
    const id = this.panelSelected;
    if (id === null) return;
    this.applyLayoutResult(
      duplicateLayout(getStructuresConfig(), this.realSave, id),
      true,
    );
  }

  private layoutsDelete(): void {
    const id = this.panelSelected;
    if (id === null) return;
    if (!this.panelConfirmDelete) {
      this.panelConfirmDelete = true;
      this.panelMessage = "Press Delete again to confirm";
      this.refreshLayouts();
      return;
    }
    const r = deleteLayout(this.realSave, id);
    this.applyLayoutResult(r);
    if (!r.ok) return;
    this.panelSelected = this.realSave.defense.layouts[0]?.id ?? null;
    if (id === this.sandboxId) this.afterActiveLayoutRemoved();
    this.refreshLayouts();
  }

  private layoutsClearAll(): void {
    if (!this.panelConfirmDelete) {
      this.panelConfirmDelete = true;
      this.panelMessage = "Press Clear all again to delete every layout";
      this.refreshLayouts();
      return;
    }
    this.commitReal(clearAllLayouts(this.realSave));
    this.panelSelected = null;
    this.panelConfirmDelete = false;
    this.panelMessage = "All layouts deleted";
    this.afterActiveLayoutRemoved();
    this.refreshLayouts();
  }

  /** The layout open in the editor is gone: open another, or fall back to the base. */
  private afterActiveLayoutRemoved(): void {
    const next = this.realSave.defense.layouts[0]?.id ?? null;
    if (next === null) {
      this.sandboxId = null;
      this.closeLayouts();
    } else if (!findLayout(this.realSave, this.sandboxId ?? "")) {
      this.sandboxId = next;
    }
    this.resetEditor();
  }

  /** UI objects (containers included) are drawn by the UI camera only. */
  private hideFromWorld(go: Phaser.GameObjects.GameObject): void {
    go.cameraFilter |= this.worldCam.id;
  }

  private centerCameraY(y: number): void {
    const halfH = defenseHalfHeight(this.registry);
    this.worldCam.centerOn(
      0,
      clampFortifyCenterY(y, fortifyLayout().viewportH, this.zoom, halfH),
    );
  }

  private onDown(p: Phaser.Input.Pointer): void {
    if (this.activeLayer() !== "main") return;
    // A press also ends a drag whose release the window swallowed.
    if (this.ctl.movingUid !== null) this.cancelStructureDrag();
    this.dragging = false;
    this.structureDrag = this.grabStructure(p);
    // A press on a structure drags it; only open ground pans the field.
    this.dragFrom = this.structureDrag
      ? null
      : { x: p.x, y: p.y, scrollY: this.worldCam.midPoint.y };
  }

  /** Field tile under the pointer. */
  private tileAt(p: Phaser.Input.Pointer): { tileX: number; tileY: number } {
    const world = p.positionToCamera(this.worldCam) as Phaser.Math.Vector2;
    return worldToFieldTile(world.x, world.y, this.registry);
  }

  /** The structure a press picks up for a drag (null: there is none to move). */
  private grabStructure(p: Phaser.Input.Pointer): StructureGrab | null {
    if (this.ctl.armedType) return null;
    const { tileX, tileY } = this.tileAt(p);
    const hit = this.ctl.structureAt(tileX, tileY);
    if (!hit || hit.ruined === true) return null;
    return {
      uid: hit.uid,
      tileX,
      tileY,
      offX: tileX - hit.tileX,
      offY: tileY - hit.tileY,
      x: p.x,
      y: p.y,
    };
  }

  private onMove(p: Phaser.Input.Pointer): void {
    if (p.isDown && this.structureDrag) {
      this.dragStructure(p);
      return;
    }
    if (!p.isDown && this.ctl.armedType) {
      // Mouse hover: the ghost (and a turret's range) follow the pointer.
      this.hoverTile(this.tileAt(p));
    }
    const from = this.dragFrom;
    if (!from || !p.isDown) return;
    const dy = p.y - from.y;
    if (!this.dragging && Math.hypot(p.x - from.x, dy) < DRAG_THRESHOLD_PX)
      return;
    this.dragging = true;
    this.centerCameraY(from.scrollY - dy / this.zoom);
  }

  /** Where a grabbed structure's anchor tile sits under the pointer now. */
  private anchorUnder(
    grab: StructureGrab,
    p: Phaser.Input.Pointer,
  ): { tileX: number; tileY: number } {
    const { tileX, tileY } = this.tileAt(p);
    return { tileX: tileX - grab.offX, tileY: tileY - grab.offY };
  }

  /**
   * Follow the pointer with the grabbed structure: past the drag threshold it
   * joins the controller's move, so the overlay and the ghost show where it can
   * land before it is released. The grab offset is kept, so a wide structure
   * dragged by a corner does not snap its anchor under the pointer.
   */
  private dragStructure(p: Phaser.Input.Pointer): void {
    const grab = this.structureDrag;
    if (!grab) return;
    if (Math.hypot(p.x - grab.x, p.y - grab.y) < DRAG_THRESHOLD_PX) return;
    if (this.ctl.movingUid === null && !this.ctl.beginDragMove(grab.uid)) {
      this.structureDrag = null;
      return;
    }
    this.hoverTile(this.anchorUnder(grab, p));
  }

  private onUp(p: Phaser.Input.Pointer): void {
    const grab = this.structureDrag;
    const moving = this.ctl.movingUid !== null;
    this.structureDrag = null;
    if (this.downLayer !== "main" || this.activeLayer() !== "main") {
      this.dragFrom = null;
      if (moving) this.cancelStructureDrag();
      return;
    }
    const from = this.dragFrom;
    this.dragFrom = null;
    if (moving) {
      if (grab) this.dropStructure(grab, p);
      else this.cancelStructureDrag();
      return;
    }
    if (grab) {
      // No travel (or a grab that could not move): a tap on the structure.
      this.tapTile(grab.tileX, grab.tileY);
      return;
    }
    if (!from || this.dragging) return;
    const { tileX, tileY } = this.tileAt(p);
    this.tapTile(tileX, tileY);
  }

  /** Drop the dragged structure: a tile that refuses it leaves it where it was. */
  private dropStructure(grab: StructureGrab, p: Phaser.Input.Pointer): void {
    const anchor = this.anchorUnder(grab, p);
    const dragged = this.ctl.save.defense.structures.find(
      (s) => s.uid === this.ctl.movingUid,
    );
    const { cols, rows } = defenseFieldTiles();
    const sameTile =
      dragged !== undefined &&
      dragged.tileX === anchor.tileX &&
      dragged.tileY === anchor.tileY;
    const inside =
      anchor.tileX >= 0 &&
      anchor.tileY >= 0 &&
      anchor.tileX < cols &&
      anchor.tileY < rows;
    if (!inside || sameTile) {
      this.cancelStructureDrag();
      return;
    }
    const out = this.ctl.dropDragged(anchor.tileX, anchor.tileY);
    this.previewTile = anchor;
    this.ghostTile = out.kind === "refused" ? anchor : null;
    this.hint = out.message || this.defaultHint();
    this.refresh();
  }

  /** End a drag with the structure staying on its tile. */
  private cancelStructureDrag(): void {
    this.ghostTile = null;
    this.ctl.cancelDrag();
    this.refresh();
  }

  /** A tap on a field tile (pointer or e2e). */
  private tapTile(tileX: number, tileY: number): void {
    const cols = defenseFieldTiles().cols;
    const rows = defenseFieldTiles().rows;
    if (tileX < 0 || tileY < 0 || tileX >= cols || tileY >= rows) return;
    this.previewTile = { tileX, tileY };
    const out = this.ctl.tap(tileX, tileY);
    // A refused placement keeps a red ghost and its reason on the tile.
    this.ghostTile = out.kind === "refused" ? { tileX, tileY } : null;
    this.hint = out.message || this.defaultHint();
    this.refresh();
  }

  /** Pointer hover while placing: move the ghost (and range preview) to this tile. */
  private hoverTile(t: { tileX: number; tileY: number }): void {
    if (
      t.tileX === this.ghostTile?.tileX &&
      t.tileY === this.ghostTile?.tileY
    ) {
      return;
    }
    this.previewTile = t;
    this.ghostTile = t;
    this.drawOverlay();
  }

  private arm(typeId: StructureTypeId | null): void {
    this.ctl.armType(typeId);
    this.previewTile = null;
    this.ghostTile = null;
    this.hint = typeId
      ? `Tap a free tile to build · ${structureBuildCost(getStructuresConfig(), typeId)}g`
      : this.defaultHint();
    this.refresh();
  }

  private sell(): void {
    this.hint = this.ctl.sellSelected().message;
    this.refresh();
  }

  private repairAll(): void {
    this.hint = this.ctl.repairAll().message;
    this.refresh();
  }

  private repairOne(): void {
    this.hint = this.ctl.repairSelected().message;
    this.refresh();
  }

  private upgrade(): void {
    this.hint = this.ctl.upgradeSelected().message;
    this.refresh();
  }

  private rebuild(): void {
    this.hint = this.ctl.rebuildSelected().message;
    this.refresh();
  }

  private done(): void {
    this.ctl.select(null);
    this.hint = this.defaultHint();
    this.refresh();
  }

  private buyYardLevel(): void {
    if (this.sandboxId !== null) return;
    const store = getDataStore(this.registry);
    const { save, result } = upgradeYard(
      store.buildings,
      this.ctl.save,
      debugEconomyPolicy(this.registry),
    );
    if (result.kind === "upgraded") this.ctl.replaceSave(save);
    this.hint = result.message;
    this.refresh();
  }

  private close(): void {
    closeTownSetupScene(this, () => this.launch.onClose());
  }

  private defaultHint(): string {
    return "Pick a structure below, then tap a tile";
  }

  /** Repaint the field overlay, structure art and UI from the controller. */
  private refresh(): void {
    this.syncArt();
    this.drawOverlay();
    this.ui?.update(this.view());
  }

  private view(): FortifyUiView {
    return fortifyUiView({
      ctl: this.ctl,
      registry: this.registry,
      sandbox: this.sandboxName(),
      hint: this.hint,
    });
  }

  /** Mouse hover over a field tile while placing (e2e). */
  e2eHoverTile(tileX: number, tileY: number): void {
    this.hoverTile({ tileX, tileY });
  }

  private sandboxName(): { name: string } | null {
    if (this.sandboxId === null) return null;
    const layout = findLayout(this.realSave, this.sandboxId);
    return { name: layout?.name ?? "Layout" };
  }

  private syncArt(): void {
    syncStructureArt(this, this.worldLayer, this.art, {
      cfg: getStructuresConfig(),
      registry: this.registry,
      structures: this.ctl.save.defense.structures,
      movingUid: this.ctl.movingUid,
    });
  }

  private drawOverlay(): void {
    this.lastOverlay = paintFieldOverlay(this.overlay, {
      registry: this.registry,
      terrain: this.ctl.terrainMap(),
      placing: this.ctl.placementMap(),
      band: this.ctl.band(),
      occupied: (tileX, tileY) =>
        this.ctl.structureAt(tileX, tileY) !== undefined,
      selected: this.ctl.selected() ?? null,
    });
    this.drawRangePreview(this.overlay);
    this.drawGhost(this.overlay);
  }

  /** What a tap on the ghost tile would do: null when it would build there. */
  private ghostVerdict(): PlacementError | null {
    const t = this.ghostTile;
    return t ? this.ctl.placementProblem(t.tileX, t.tileY) : null;
  }

  /**
   * The armed (or moving) footprint at the ghost tile: green when a tap would
   * build there, red with the refusal reason above it otherwise.
   */
  private drawGhost(g: Phaser.GameObjects.Graphics): void {
    paintGhost(g, this.ghostLabel, {
      registry: this.registry,
      tile: this.ghostTile,
      size: this.ctl.placingSize(),
      problem: this.ghostVerdict(),
      zoom: this.zoom,
    });
  }

  /** Turret reach: the selected turret, or the armed type at the last tile the pointer touched. */
  private drawRangePreview(g: Phaser.GameObjects.Graphics): void {
    const sel = this.ctl.selected();
    if (sel && sel.ruined !== true) {
      paintRangePreview(g, {
        registry: this.registry,
        typeId: sel.typeId,
        level: sel.level,
        tile: { tileX: sel.tileX, tileY: sel.tileY },
      });
      return;
    }
    paintRangePreview(g, {
      registry: this.registry,
      typeId: this.ctl.armedType,
      level: 1,
      tile: this.previewTile,
    });
  }

  // ---- e2e hooks (used by tests and the Playwright API) ----

  e2eTapTile(tileX: number, tileY: number): void {
    this.tapTile(tileX, tileY);
  }

  /** Canvas point at the centre of a field tile (for real pointer taps). */
  e2eTileScreenPoint(tileX: number, tileY: number): { x: number; y: number } {
    const c = defenseTileCenter(tileX, tileY, this.registry);
    const view = this.worldCam.worldView;
    return {
      x: this.worldCam.x + (c.x - view.x) * this.zoom,
      y: this.worldCam.y + (c.y - view.y) * this.zoom,
    };
  }

  e2eArm(typeId: StructureTypeId | null): void {
    this.arm(typeId);
  }

  e2eState(): {
    gold: number;
    yardLevel: number;
    structures: SaveGame["defense"]["structures"];
    armed: StructureTypeId | null;
    selected: string | null;
    hint: string;
    /** Tiles drawn as unbuildable map ground (rocks, hero clearing). */
    blockedTiles: number;
    /** The placement ghost: where it is, and the refusal it shows (null: valid). */
    ghost: {
      tileX: number;
      tileY: number;
      problem: PlacementError | null;
      label: string | null;
    } | null;
  } {
    return {
      gold: this.ctl.save.gold,
      yardLevel: yardLevel(this.ctl.save),
      structures: this.ctl.save.defense.structures,
      armed: this.ctl.armedType,
      selected: this.ctl.selectedUid,
      hint: this.hint,
      blockedTiles: this.lastOverlay.filter((k) => k === "blocked").length,
      ghost:
        this.ghostTile && this.ctl.placingSize()
          ? {
              ...this.ghostTile,
              problem: this.ghostVerdict(),
              label: this.ghostLabel?.visible ? this.ghostLabel.text : null,
            }
          : null,
    };
  }

  e2eGetUiTapTargets(): Record<string, { x: number; y: number }> {
    // A modal overlay swallows taps, so only its own controls are reachable.
    if (this.renamePanel) return this.renamePanel.tapTargets();
    if (this.layoutsPanel) return this.layoutsPanel.tapTargets();
    return this.ui?.tapTargets() ?? {};
  }

  /** Sandbox state for tests: which layout is open and the real (not virtual) layouts. */
  e2eSandbox(): {
    open: boolean;
    layoutId: string | null;
    layouts: SaveGame["defense"]["layouts"];
    baseStructures: SaveGame["defense"]["structures"];
    panelOpen: boolean;
  } {
    return {
      open: this.sandboxId !== null,
      layoutId: this.sandboxId,
      layouts: this.realSave.defense.layouts,
      baseStructures: this.realSave.defense.structures,
      panelOpen: this.layoutsPanel !== null,
    };
  }

  e2eIsOpen(): boolean {
    return this.ui !== null;
  }
}
