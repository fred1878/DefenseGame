import { themeInt } from "../ui/theme/dgTheme";
import { playCoinDeltaSfx } from "../audio/coinEconomySfx";
import Phaser from "phaser";
import {
  defenseFieldPx,
  defenseFieldTiles,
  defenseGroundTileStep,
  defenseHalfHeight,
  defenseHalfWidth,
  defenseObstaclePlacements,
  defenseObstacleSpriteDisplayPosition,
  defenseTileCenter,
} from "../config/defense";
import { GAME } from "../config";
import { worldUnit } from "../config/worldScale";
import { configureDefenseObstacleArt } from "../world/defenseObstacleSprite";
import { buildGroundDecorLayer } from "../world/buildGroundDecorLayer";
import { buildGroundLayer } from "../world/buildGroundLayer";
import {
  applyStructureLook,
  createStructureArt,
  type StructureArt,
} from "../world/structureArt";
import { structureWorldRect } from "../structures/structureRuntime";
import { debugEconomyPolicy } from "../debug/debugEconomy";
import { getDataStore } from "../core/registryKeys";
import type { SaveGame } from "../core/save/saveTypes";
import { configureSceneInput } from "../input/inputTuning";
import { upgradeYard } from "../systems/townBuildingMenu";
import { readLayoutPick, setLayoutPick } from "../core/defenseLayoutPick";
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
import {
  structureBuildCost,
  type StructureUpgradeQuote,
  YARD_BUILDING_ID,
  yardLevel,
} from "../structures/structureEconomy";
import {
  levelStats,
  type PlacedStructure,
  type StructureTypeId,
} from "../structures/structureTypes";
import { getStructuresConfig } from "../structures/structuresConfig";
import {
  type PlacementError,
  placementErrorText,
} from "../structures/placement";
import { DgKit } from "../ui/gearPanel/dgPanelKit";
import { DG_THEME } from "../ui/theme/dgTheme";
import { reportFatal } from "../ui/panels/FatalErrorPanel";
import {
  ensureTownReachableReady,
  isTownReachableReady,
} from "./loading/GameAssetLoader";
import {
  clampFortifyCenterY,
  fortifyZoom,
  worldToFieldTile,
} from "./fortify/fortifyGeometry";
import { FortifyLayoutsPanel } from "./fortify/FortifyLayoutsPanel";
import {
  type OverlayTile,
  overlayTiles,
  paintOverlayTile,
  strokeBlockedRegions,
} from "./fortify/fortifyOverlay";
import { FortifyRenamePanel } from "./fortify/FortifyRenamePanel";
import {
  FortifyUi,
  fortifyLayout,
  type FortifyUiView,
} from "./fortify/FortifyUi";
import {
  closeTownSetupScene,
  TOWN_FORTIFY_SCENE_KEY,
  type FortifyLaunchData,
} from "./town/townSetupSceneLifecycle";
import { publishE2E } from "../e2e/e2eGlobal";
import { isE2EEnabled } from "../e2e/e2eMode";

/** Which UI owns input: the Fortify screen, the layouts manager, or the rename box on top of it. */
type InputLayer = "main" | "layouts" | "rename";

/** Pointer travel (screen px) that turns a press into a camera drag instead of a tap. */
const DRAG_THRESHOLD_PX = 10;
const BAND_FREE = themeInt("statePositive");
const BAND_BLOCKED = themeInt("stateNegative");
const SELECT_COLOR = themeInt("accentGoldBright");
const RANGE_COLOR = themeInt("schoolFrost");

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
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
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
  private dragging = false;

  constructor() {
    super({ key: TOWN_FORTIFY_SCENE_KEY });
  }

  init(data: FortifyLaunchData): void {
    this.launch = data;
    this.art.clear();
    this.ui = null;
    this.dragFrom = null;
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
      .then(open)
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
    const halfW = defenseHalfWidth(reg);
    const halfH = defenseHalfHeight(reg);

    this.worldCam = this.cameras.main;
    this.worldCam.setViewport(
      0,
      layout.viewportY,
      GAME.width,
      layout.viewportH,
    );
    this.worldCam.setBackgroundColor(0x0c0c0e);
    this.zoom = fortifyZoom(GAME.width, defenseFieldPx(reg).width);
    this.worldCam.setZoom(this.zoom);
    this.uiCam = this.cameras.add(0, 0, GAME.width, GAME.height);
    this.uiCam.setScroll(0, 0);

    this.worldLayer = this.add.layer();
    this.uiCam.ignore(this.worldLayer);
    const ground = buildGroundLayer(this, halfW, halfH);
    const decor = buildGroundDecorLayer(
      this,
      halfW,
      halfH,
      this.launch.getSave().night,
    );
    this.worldLayer.add([ground, decor]);
    for (const placement of defenseObstaclePlacements()) {
      const pos = defenseObstacleSpriteDisplayPosition(placement, reg);
      const rock = this.add
        .image(pos.x, pos.y, placement.textureKey)
        .setDepth(2);
      configureDefenseObstacleArt(rock, placement.textureKey, reg);
      this.worldLayer.add(rock);
    }
    this.overlay = this.add.graphics().setDepth(20);
    this.worldLayer.add(this.overlay);
    const labelRoot = this.add.container(0, 0).setDepth(21);
    this.worldLayer.add(labelRoot);
    this.ghostLabel = new DgKit(this, labelRoot)
      .text(0, 0, "", {
        size: Math.round(16 / this.zoom),
        bold: true,
        color: DG_THEME.textPrimary,
        originX: 0.5,
        originY: 1,
      })
      .setVisible(false);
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
        onMove: this.guard("main", () => this.move()),
        onDone: this.guard("main", () => this.done()),
        onRepairAll: this.guard("main", () => this.repairAll()),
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
    this.dragFrom = { x: p.x, y: p.y, scrollY: this.worldCam.midPoint.y };
    this.dragging = false;
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const from = this.dragFrom;
    if (!p.isDown && (this.ctl.armedType || this.ctl.movingUid)) {
      // Mouse hover: the ghost (and a turret's range) follow the pointer.
      const world = p.positionToCamera(this.worldCam) as Phaser.Math.Vector2;
      this.hoverTile(worldToFieldTile(world.x, world.y, this.registry));
    }
    if (!from || !p.isDown) return;
    const dy = p.y - from.y;
    if (!this.dragging && Math.hypot(p.x - from.x, dy) < DRAG_THRESHOLD_PX)
      return;
    this.dragging = true;
    this.centerCameraY(from.scrollY - dy / this.zoom);
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.downLayer !== "main" || this.activeLayer() !== "main") {
      this.dragFrom = null;
      return;
    }
    const from = this.dragFrom;
    this.dragFrom = null;
    if (!from || this.dragging) return;
    const world = p.positionToCamera(this.worldCam) as Phaser.Math.Vector2;
    const { tileX, tileY } = worldToFieldTile(world.x, world.y, this.registry);
    this.tapTile(tileX, tileY);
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

  private move(): void {
    if (this.ctl.startMove()) this.hint = "Tap a free tile to move it there";
    this.refresh();
  }

  private repairAll(): void {
    this.hint = this.ctl.repairAll().message;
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
    const cfg = getStructuresConfig();
    const save: SaveGame = this.ctl.save;
    const store = getDataStore(this.registry);
    const level = yardLevel(save);
    const up = store.buildings[YARD_BUILDING_ID];
    const next =
      up && level < up.maxLevel ? (up.costByLevel[level] ?? null) : null;
    const sel = this.ctl.selected();
    const cap = this.ctl.capacity();
    return {
      gold: save.gold,
      yardLevel: level,
      yardMax: up?.maxLevel ?? level,
      yardUpgradeCost: next,
      used: cap.used,
      cap: cap.cap,
      palette: this.ctl.paletteTypes().map((typeId) => ({
        typeId,
        cost: structureBuildCost(cfg, typeId),
        armed: this.ctl.armedType === typeId,
      })),
      card: sel ? this.cardView(sel) : null,
      repairCost: this.sandboxId === null ? this.ctl.repairCost() : 0,
      sandbox: this.sandboxName(),
      hint: this.hint,
    };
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

  private cardView(sel: PlacedStructure): NonNullable<FortifyUiView["card"]> {
    const cfg = getStructuresConfig();
    const def = cfg.types[sel.typeId];
    const stats = levelStats(def, sel.level);
    const parts: string[] = [];
    if (sel.ruined === true) {
      parts.push("Destroyed");
    } else {
      if (def.solid && stats.hp > 0) {
        parts.push(`HP ${Math.round(sel.hp)}/${stats.hp}`);
      }
      if (stats.charges !== undefined && stats.charges > 0) {
        parts.push(`Uses ${sel.charges ?? stats.charges}/${stats.charges}`);
      }
      if (stats.rangeWu !== undefined && stats.damage !== undefined) {
        const dps = stats.damage / ((stats.cooldownMs ?? 700) / 1000);
        const pierce = (stats.pierce ?? 1) > 1 ? ` · hits ${stats.pierce}` : "";
        parts.push(`${stats.damage} dmg · ${dps.toFixed(0)} dps${pierce}`);
      }
    }
    return {
      title: `${def.label} · L${sel.level}`,
      detail: parts.join("  ·  "),
      refund: this.sandboxId === null ? this.ctl.sellRefund() : 0,
      hpRatio:
        sel.ruined !== true && def.solid && stats.hp > 0
          ? Math.max(0, Math.min(1, sel.hp / stats.hp))
          : null,
      moving: this.ctl.movingUid !== null,
      rebuildCost: this.ctl.rebuildCost(),
      upgrade: upgradeView(this.ctl.upgradeQuote()),
    };
  }

  private syncArt(): void {
    const cfg = getStructuresConfig();
    const live = new Set<string>();
    for (const s of this.ctl.save.defense.structures) {
      live.add(s.uid);
      const rect = structureWorldRect(
        cfg,
        s.typeId,
        s.tileX,
        s.tileY,
        this.registry,
      );
      let art = this.art.get(s.uid);
      if (!art) {
        art = createStructureArt(this, rect, s.typeId, s.level).setDepth(10);
        this.worldLayer.add(art);
        this.art.set(s.uid, art);
      }
      art.setPosition(rect.x, rect.y);
      const ruined = s.ruined === true;
      art.setAlpha(this.ctl.movingUid === s.uid ? 0.45 : 1);
      applyStructureLook(this, art, {
        typeId: s.typeId,
        level: s.level,
        hp: s.hp,
        hpMax: levelStats(cfg.types[s.typeId], s.level).hp,
        ruined,
      });
    }
    for (const [uid, art] of this.art) {
      if (live.has(uid)) continue;
      art.destroy();
      this.art.delete(uid);
    }
  }

  private drawOverlay(): void {
    const g = this.overlay;
    const reg = this.registry;
    const step = defenseGroundTileStep(reg);
    const { cols, rows } = defenseFieldTiles();
    const band = this.ctl.band();
    const placing = this.ctl.placementMap();
    const tiles = overlayTiles(
      this.ctl.terrainMap(),
      placing,
      (i) => this.ctl.structureAt(i % cols, Math.floor(i / cols)) !== undefined,
    );
    this.lastOverlay = tiles;
    const corner = (tx: number, ty: number) => {
      const c = defenseTileCenter(tx, ty, reg);
      return { left: c.x - step / 2, top: c.y - step / 2 };
    };
    g.clear();
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const { left, top } = corner(tx, ty);
        paintOverlayTile(g, tiles[ty * cols + tx]!, left, top, step, {
          free: BAND_FREE,
          blocked: BAND_BLOCKED,
          armed: placing !== null,
        });
      }
    }
    // One outline per forbidden region (rock halo, hero clearing).
    strokeBlockedRegions(g, tiles, cols, BAND_BLOCKED, corner, step);
    g.lineStyle(1, 0xffffff, 0.12);
    for (let ty = band.rowMin; ty <= band.rowMax + 1; ty++) {
      const y = defenseTileCenter(0, ty, reg).y - step / 2;
      g.lineBetween(-defenseHalfWidth(reg), y, defenseHalfWidth(reg), y);
    }
    for (let tx = 0; tx <= cols; tx++) {
      const x = defenseTileCenter(tx, 0, reg).x - step / 2;
      const top = defenseTileCenter(0, band.rowMin, reg).y - step / 2;
      const bottom = defenseTileCenter(0, band.rowMax + 1, reg).y - step / 2;
      g.lineBetween(x, top, x, bottom);
    }
    const sel = this.ctl.selected();
    if (sel) {
      const r = structureWorldRect(
        getStructuresConfig(),
        sel.typeId,
        sel.tileX,
        sel.tileY,
        reg,
      );
      g.lineStyle(3, SELECT_COLOR, 0.95);
      g.strokeRect(r.x - r.w / 2, r.y - r.h / 2, r.w, r.h);
    }
    this.drawRangePreview(g);
    this.drawGhost(g);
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
    const label = this.ghostLabel;
    const size = this.ctl.placingSize();
    const t = this.ghostTile;
    const { cols, rows } = defenseFieldTiles();
    const inField =
      t && t.tileX >= 0 && t.tileY >= 0 && t.tileX < cols && t.tileY < rows;
    if (!size || !t || !inField) {
      label?.setVisible(false);
      return;
    }
    const reg = this.registry;
    const step = defenseGroundTileStep(reg);
    const c = defenseTileCenter(t.tileX, t.tileY, reg);
    const left = c.x - step / 2;
    const top = c.y - step / 2;
    const w = step * size.w;
    const h = step * size.h;
    const problem = this.ghostVerdict();
    const color = problem ? BAND_BLOCKED : BAND_FREE;
    g.fillStyle(color, problem ? 0.4 : 0.3);
    g.fillRect(left, top, w, h);
    g.lineStyle(3, color, 0.95);
    g.strokeRect(left, top, w, h);
    if (!label) return;
    if (!problem) {
      label.setVisible(false);
      return;
    }
    label
      .setText(placementErrorText(problem))
      .setPosition(left + w / 2, top - 10)
      .setVisible(true);
    // Dark plate behind the reason (drawn here: Text backgrounds misfit the pixel font).
    const b = label.getBounds();
    const padX = 10 / this.zoom;
    const padY = 5 / this.zoom;
    g.fillStyle(0x140a0a, 0.9);
    g.fillRect(b.x - padX, b.y - padY, b.width + 2 * padX, b.height + 2 * padY);
    g.lineStyle(2, BAND_BLOCKED, 0.95);
    g.strokeRect(
      b.x - padX,
      b.y - padY,
      b.width + 2 * padX,
      b.height + 2 * padY,
    );
  }

  /** Turret reach: the selected turret, or the armed type at the last tile the pointer touched. */
  private drawRangePreview(g: Phaser.GameObjects.Graphics): void {
    const cfg = getStructuresConfig();
    const reg = this.registry;
    const sel = this.ctl.selected();
    let typeId: StructureTypeId | null = null;
    let level = 1;
    let tile: { tileX: number; tileY: number } | null = null;
    if (sel && sel.ruined !== true) {
      typeId = sel.typeId;
      level = sel.level;
      tile = { tileX: sel.tileX, tileY: sel.tileY };
    } else if (this.ctl.armedType) {
      typeId = this.ctl.armedType;
      tile = this.previewTile;
    }
    if (!typeId || !tile) return;
    const stats = levelStats(cfg.types[typeId], level);
    if (!stats.rangeWu) return;
    const { x, y } = structureWorldRect(
      cfg,
      typeId,
      tile.tileX,
      tile.tileY,
      reg,
    );
    const range = worldUnit(stats.rangeWu, reg);
    g.fillStyle(RANGE_COLOR, 0.08);
    g.fillCircle(x, y, range);
    g.lineStyle(2, RANGE_COLOR, 0.7);
    g.strokeCircle(x, y, range);
    if (stats.minRangeWu) {
      g.lineStyle(2, RANGE_COLOR, 0.45);
      g.strokeCircle(x, y, worldUnit(stats.minRangeWu, reg));
    }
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

function upgradeView(
  q: StructureUpgradeQuote | null,
): NonNullable<FortifyUiView["card"]>["upgrade"] {
  return q ? { cost: q.cost, toLevel: q.toLevel, locked: q.blocked } : null;
}
