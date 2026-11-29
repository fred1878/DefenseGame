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
  structureArtKey,
  structureBodyTexture,
} from "../content/structureAssets";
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
  sandboxVirtualSave,
  setLayoutStructures,
} from "../structures/layouts";
import {
  structureBuildCost,
  type StructureUpgradeQuote,
  yardLevel,
} from "../structures/structureEconomy";
import type {
  PlacedStructure,
  StructureTypeId,
} from "../structures/structureTypes";
import { getStructuresConfig } from "../structures/structuresConfig";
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

/** Pointer travel (screen px) that turns a press into a camera drag instead of a tap. */
const DRAG_THRESHOLD_PX = 10;
const BAND_FREE = themeInt("statePositive");
const BAND_BLOCKED = themeInt("stateNegative");
const SELECT_COLOR = themeInt("accentGoldBright");
const RANGE_COLOR = themeInt("schoolFrost");

type Art = Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle;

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
  private inputHeld = false;
  private panelSelected: string | null = null;
  private panelConfirmDelete = false;
  private panelMessage = "";
  private ui: FortifyUi | null = null;
  private worldCam!: Phaser.Cameras.Scene2D.Camera;
  private uiCam!: Phaser.Cameras.Scene2D.Camera;
  private worldLayer!: Phaser.GameObjects.Layer;
  private overlay!: Phaser.GameObjects.Graphics;
  private readonly art = new Map<string, Art>();
  private hint = "";
  private zoom = 1;
  private previewTile: { tileX: number; tileY: number } | null = null;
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

    this.ui = new FortifyUi(
      this,
      cfg,
      {
        onClose: this.main(() => this.close()),
        onUpgradeYard: this.main(() => this.buyYardLevel()),
        onArm: this.main((typeId) => this.arm(typeId)),
        onSell: this.main(() => this.sell()),
        onMove: this.main(() => this.move()),
        onDone: this.main(() => this.done()),
        onRepairAll: this.main(() => this.repairAll()),
        onRebuild: this.main(() => this.rebuild()),
        onUpgrade: this.main(() => this.upgrade()),
        onToggleMode: this.main(() => this.toggleMode()),
        onLayouts: this.main(() => this.openLayouts()),
        onCopyBase: this.main(() => this.copyBase()),
        onClearLayout: this.main(() => this.clearLayout()),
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

  /** Controller for the current mode: the base layout, or a virtual Yard-3 save of one layout. */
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
      sandboxVirtualSave(cfg, this.realSave, id),
      (virtual) =>
        this.commitReal(applySandboxEdit(cfg, this.realSave, id, virtual)),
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
    this.ctl = this.makeController();
    this.hint = this.defaultHint();
    this.refresh();
  }

  private toggleMode(): void {
    if (this.sandboxId !== null) {
      this.sandboxId = null;
      this.closeLayouts();
    } else {
      const cfg = getStructuresConfig();
      let id = this.realSave.defense.layouts[0]?.id ?? null;
      const picked = readLayoutPick(this.registry, this.realSave);
      if (picked.kind === "saved") id = picked.id;
      if (id === null) {
        const made = createLayout(cfg, this.realSave, "Layout 1");
        if (!made.ok) {
          this.hint = made.message;
          this.refresh();
          return;
        }
        this.commitReal(made.save);
        id = made.id;
      }
      this.sandboxId = id;
    }
    this.resetEditor();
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
        onSelect: this.modal((id: string) => {
          this.panelSelected = id;
          this.panelConfirmDelete = false;
          this.refreshLayouts();
        }),
        onEdit: this.modal(() => this.layoutsEdit()),
        onNew: this.modal(() => this.layoutsNew()),
        onRename: this.modal(() => this.layoutsRename()),
        onDuplicate: this.modal(() => this.layoutsDuplicate()),
        onDelete: this.modal(() => this.layoutsDelete()),
        onClearAll: this.modal(() => this.layoutsClearAll()),
        onClose: this.modal(() => this.closeLayouts()),
      },
      (go) => this.hideFromWorld(go),
    );
    this.refreshLayouts();
  }

  private closeLayouts(): void {
    this.closeRename();
    this.layoutsPanel?.destroy();
    this.layoutsPanel = null;
    this.holdInput();
  }

  /**
   * Phaser delivers one release to every overlapping zone (top-only is off), so
   * a panel that closes on pointerup must keep the controls beneath it dead
   * until the event is over.
   */
  private holdInput(): void {
    this.inputHeld = true;
    this.time.delayedCall(0, () => {
      this.inputHeld = false;
    });
  }

  private main<A extends unknown[]>(fn: (...a: A) => void): (...a: A) => void {
    return (...a) => {
      if (!this.mainBlocked()) fn(...a);
    };
  }

  /** Layouts-panel controls are dead while the rename panel is up (or just closed). */
  private modal<A extends unknown[]>(fn: (...a: A) => void): (...a: A) => void {
    return (...a) => {
      if (this.renamePanel === null && !this.inputHeld) fn(...a);
    };
  }

  /** The Fortify screen itself ignores input while a panel is up (or just closed). */
  private mainBlocked(): boolean {
    return (
      this.layoutsPanel !== null || this.renamePanel !== null || this.inputHeld
    );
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
    if (this.renamePanel) this.holdInput();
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
    if (this.mainBlocked()) return;
    this.dragFrom = { x: p.x, y: p.y, scrollY: this.worldCam.midPoint.y };
    this.dragging = false;
  }

  private onMove(p: Phaser.Input.Pointer): void {
    const from = this.dragFrom;
    if (!p.isDown && this.ctl.armedType) {
      // Mouse hover: the range preview follows the pointer for an armed turret.
      const world = p.positionToCamera(this.worldCam) as Phaser.Math.Vector2;
      const t = worldToFieldTile(world.x, world.y, this.registry);
      if (
        t.tileX !== this.previewTile?.tileX ||
        t.tileY !== this.previewTile?.tileY
      ) {
        this.previewTile = t;
        this.drawOverlay();
      }
    }
    if (!from || !p.isDown) return;
    const dy = p.y - from.y;
    if (!this.dragging && Math.hypot(p.x - from.x, dy) < DRAG_THRESHOLD_PX)
      return;
    this.dragging = true;
    this.centerCameraY(from.scrollY - dy / this.zoom);
  }

  private onUp(p: Phaser.Input.Pointer): void {
    if (this.mainBlocked()) {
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
    this.hint = out.message || this.defaultHint();
    this.refresh();
  }

  private arm(typeId: StructureTypeId | null): void {
    this.ctl.armType(typeId);
    this.previewTile = null;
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
    const up = store.buildings.yard;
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

  private sandboxName(): { name: string } | null {
    if (this.sandboxId === null) return null;
    const layout = findLayout(this.realSave, this.sandboxId);
    return { name: layout?.name ?? "Layout" };
  }

  private cardView(sel: PlacedStructure): NonNullable<FortifyUiView["card"]> {
    const cfg = getStructuresConfig();
    const def = cfg.types[sel.typeId];
    const stats = def.levels[sel.level - 1];
    const parts: string[] = [];
    if (sel.ruined === true) {
      parts.push("Destroyed");
    } else {
      if (def.solid && stats && stats.hp > 0) {
        parts.push(`HP ${Math.round(sel.hp)}/${stats.hp}`);
      }
      if (stats?.charges !== undefined && stats.charges > 0) {
        parts.push(`Uses ${sel.charges ?? stats.charges}/${stats.charges}`);
      }
      if (stats?.rangeWu !== undefined && stats.damage !== undefined) {
        const dps = stats.damage / ((stats.cooldownMs ?? 700) / 1000);
        parts.push(`${stats.damage} dmg · ${dps.toFixed(0)} dps`);
      }
    }
    return {
      title: `${def.label} · L${sel.level}`,
      detail: parts.join("  ·  "),
      refund: this.sandboxId === null ? this.ctl.sellRefund() : 0,
      hpRatio:
        sel.ruined !== true && def.solid && stats && stats.hp > 0
          ? Math.max(0, Math.min(1, sel.hp / stats.hp))
          : null,
      moving: this.ctl.movingUid !== null,
      rebuildCost: this.ctl.rebuildCost(),
      upgrade: upgradeView(this.ctl.upgradeQuote()),
    };
  }

  private syncArt(): void {
    const cfg = getStructuresConfig();
    const reg = this.registry;
    const step = defenseGroundTileStep(reg);
    const live = new Set<string>();
    for (const s of this.ctl.save.defense.structures) {
      live.add(s.uid);
      const def = cfg.types[s.typeId];
      const c0 = defenseTileCenter(s.tileX, s.tileY, reg);
      const w = def.w * step;
      const h = def.h * step;
      const x = c0.x - step / 2 + w / 2;
      const y = c0.y - step / 2 + h / 2;
      let art = this.art.get(s.uid);
      if (!art) {
        const key = structureBodyTexture(s.typeId, s.level);
        art =
          key && this.textures.exists(key)
            ? this.add.image(x, y, key).setDisplaySize(w, h)
            : this.add
                .rectangle(x, y, w, h, 0x6b4f2a)
                .setStrokeStyle(2, 0x2a1d0e);
        art.setDepth(10);
        this.worldLayer.add(art);
        this.art.set(s.uid, art);
      }
      art.setPosition(x, y);
      const ruined = s.ruined === true;
      const stats = def.levels[s.level - 1];
      const key = structureArtKey({
        typeId: s.typeId,
        level: s.level,
        hp: s.hp,
        hpMax: stats?.hp ?? s.hp,
        ruined,
      });
      if (
        "setTexture" in art &&
        key &&
        art.texture.key !== key &&
        this.textures.exists(key)
      ) {
        art.setTexture(key);
      }
      art.setAlpha(
        this.ctl.movingUid === s.uid
          ? 0.45
          : ruined && !("setTexture" in art)
            ? 0.35
            : 1,
      );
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
    g.clear();
    for (let ty = 0; ty < rows; ty++) {
      for (let tx = 0; tx < cols; tx++) {
        const c = defenseTileCenter(tx, ty, reg);
        const left = c.x - step / 2;
        const top = c.y - step / 2;
        const inBand = ty >= band.rowMin && ty <= band.rowMax;
        if (!inBand) {
          g.fillStyle(0x000000, 0.5);
          g.fillRect(left, top, step, step);
          continue;
        }
        const state = this.ctl.tileState(tx, ty);
        if (state === "free") g.fillStyle(BAND_FREE, 0.1);
        else if (state === "blocked") g.fillStyle(BAND_BLOCKED, 0.16);
        else continue;
        g.fillRect(left, top, step, step);
      }
    }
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
      const cfg = getStructuresConfig();
      const def = cfg.types[sel.typeId];
      const c = defenseTileCenter(sel.tileX, sel.tileY, reg);
      g.lineStyle(3, SELECT_COLOR, 0.95);
      g.strokeRect(c.x - step / 2, c.y - step / 2, def.w * step, def.h * step);
    }
    this.drawRangePreview(g, step);
  }

  /** Turret reach: the selected turret, or the armed type at the last tile the pointer touched. */
  private drawRangePreview(g: Phaser.GameObjects.Graphics, step: number): void {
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
    const def = cfg.types[typeId];
    const stats = def.levels[Math.min(def.levels.length, level) - 1];
    if (!stats?.rangeWu) return;
    const c0 = defenseTileCenter(tile.tileX, tile.tileY, reg);
    const x = c0.x - step / 2 + (def.w * step) / 2;
    const y = c0.y - step / 2 + (def.h * step) / 2;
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
  } {
    return {
      gold: this.ctl.save.gold,
      yardLevel: yardLevel(this.ctl.save),
      structures: this.ctl.save.defense.structures,
      armed: this.ctl.armedType,
      selected: this.ctl.selectedUid,
      hint: this.hint,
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
