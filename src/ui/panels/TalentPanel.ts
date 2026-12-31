import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { playPanelSfx } from "../gearPanel/panelSfx";
import { GAME } from "../../config";
import { debugEconomyPolicy } from "../../debug/debugEconomy";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import type { SaveGame } from "../../core/save/saveTypes";
import { getTalentCatalog } from "../../talents/talentCatalog";
import {
  attunementLabel,
  nextStationStrip,
  requirementLine,
} from "../../talents/talentText";
import {
  canLearn,
  canResetTalents,
  learnTalent,
  resetTalents,
} from "../../talents/talentLearning";
import {
  attunementTier,
  createEmptyTalents,
  findTalent,
  pointsAvailable,
  treePointsSpent,
} from "../../talents/talentRanks";
import type {
  SaveTalents,
  TalentCatalog,
  TalentTreeDef,
} from "../../talents/talentTypes";
import type { UiFrameName } from "../../content/uiParts";

import {
  addUiFrame,
  frameTouchButton,
  skinRedCloseButton,
} from "../layout/uiFrame";
import { ensureAllStripFrames } from "../icons/stripFrames";
import {
  TALENT_ICON_NAMES,
  TALENT_ICON_SHEET,
} from "../talentPanel/talentIcons";
import {
  HEADER_PILL,
  layoutPactRing,
  layoutTalentBoard,
  TALENT_LAYOUT as L,
} from "../talentPanel/talentPanelLayout";
import {
  attunementBoxView,
  drawAttunementBox,
} from "../talentPanel/attunementBox";
import { drawPactRing, pactRingView } from "../talentPanel/pactRing";
import {
  addIcon,
  addTalentLabel,
  type TalentLabel,
} from "../talentPanel/talentPanelDraw";
import { paintBoard } from "../talentPanel/talentBoardPaint";
import { paintChipBar, paintNavRow } from "../talentPanel/talentChipBar";
import { paintChrome } from "../talentPanel/talentPanelChrome";
import type { TalentPanelPaintCtx } from "../talentPanel/talentPanelCtx";
import { paintSheet } from "../talentPanel/talentSheet";
import { DG, PIXEL_FONT } from "../talentPanel/talentPanelTheme";
import {
  firstNodeId,
  learnRefusalText,
  prereqHint,
  talentActionState,
  talentPaintKey,
  treeFirstNode,
  type TalentView,
} from "../talentPanel/talentPanelDecisions";
import {
  createTalentTapGesture,
  type TalentTapRect,
  tapIdAt,
} from "../talentPanel/talentTapGesture";
import { createTouchButton } from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "./panelE2E";
import { rerenderTextsWhenFontReady } from "../layout/uiTextStyle";

type Button = ReturnType<typeof createTouchButton>;

const DISABLED_ALPHA = 0.4;
const REGISTRY_TREE = "talentTreeId";

/**
 * Talent screen: one tree per screen on a flat five-station board, a scrollable
 * tree bar, the vigil strip, the node card, the attunement box, and the pact
 * web.
 *
 * Nothing is bought but ranks: attunement and pacts are derived from the spend,
 * and reset is always free.
 *
 * The screen holds its state, keys and taps; the painting lives in the
 * `src/ui/talentPanel/` modules, which take a narrow `TalentPanelPaintCtx`.
 */
/** Texture keys whose arrival changes what the talents panel can draw. */
const TALENT_PANEL_ART_PREFIXES = ["talent_icons_", "uipart_", "ui_icons_"];

export function isTalentPanelArtKey(key: unknown): boolean {
  return (
    typeof key === "string" &&
    TALENT_PANEL_ART_PREFIXES.some((p) => key.startsWith(p))
  );
}

export class TalentPanel {
  private readonly root: Phaser.GameObjects.Container;
  private readonly modal: ModalPanel;
  private readonly catalog: TalentCatalog;
  private readonly chrome: Phaser.GameObjects.Graphics;
  /** Pixel-art nine-slice frames shared with the gear panels, rebuilt per paint. */
  private readonly frameLayer: Phaser.GameObjects.Container;
  /**
   * Tap zones live on their own top layer: nested inside the drawing layers
   * they sit under the panel chrome in input order and never get the pointer.
   */
  private readonly barLayer: Phaser.GameObjects.Container;
  private readonly boardLayer: Phaser.GameObjects.Container;
  private readonly ringLayer: Phaser.GameObjects.Container;
  private readonly sheetLayer: Phaser.GameObjects.Container;
  private readonly navLayer: Phaser.GameObjects.Container;
  /** The attunement box under the node card: a bar plus one column per tier. */
  private readonly attuneLayer: Phaser.GameObjects.Container;
  /** Hover chain preview: floats over the board beside the node under the pointer. */
  private readonly hoverLayer: Phaser.GameObjects.Container;
  private hoverNodeId: string | null = null;
  private readonly boardBottom: number;
  private readonly headerPill: TalentLabel;
  /** The vigil strip: remaining · spent · the tree's attunement tier. */
  private readonly stripLeft: TalentLabel;
  private readonly stripMid: TalentLabel;
  private readonly stripRight: TalentLabel;
  private readonly statusText: TalentLabel;
  /** Last board paint. A reopen with the same key builds nothing. */
  private paintKey = "";
  /** Closed but kept built. `reopen()` shows it again. */
  private closed = false;
  private readonly learnBtn: Button;
  private readonly resetBtn: Button;
  private readonly closeBtn: Button;
  private readonly pixelTexts: Phaser.GameObjects.Text[] = [];
  /**
   * Repaint when art the panel draws finishes loading. Every Phaser `Text`
   * registers its own canvas texture (an `addtexture` event too), and a repaint
   * builds new texts, so reacting to every key repainted the panel every frame.
   */
  private readonly onTextureAdded = (key: string): void => {
    if (!isTalentPanelArtKey(key)) return;
    if (key === TALENT_ICON_SHEET.key || key.startsWith("talent_icons_")) {
      ensureAllStripFrames(this.scene, TALENT_ICON_SHEET, TALENT_ICON_NAMES);
    }
    // The sheet can already exist when a replacement arrives: force one paint.
    this.paintKey = "";
    this.scheduleRefresh();
  };
  /**
   * Tap rectangles rebuilt with every paint. Taps are hit-tested here against
   * the pointer instead of by Phaser objects: invisible zones inside the modal
   * container never receive pointer events, so no node or chip was clickable.
   */
  private readonly taps = new Map<string, TalentTapRect>();
  private view: TalentView = "tree";
  private selectedTreeId: string;
  private selectedNodeId: string;
  private selectedPactId: string;
  private resetArmed = false;
  /**
   * Press/release and double-tap handling lives in its own module: the panel
   * paints the rectangles and answers the gesture's calls.
   */
  private readonly gesture = createTalentTapGesture({
    taps: () => this.taps,
    stopped: () => this.tornDown,
    hideHover: () => this.hideHoverPreview(),
    showHover: (nodeId) => this.showHoverPreview(nodeId),
    learn: () => this.learn(),
  });
  private tornDown = false;
  private repaintQueued = false;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly getSave: () => SaveGame,
    private readonly onSaveChange: (save: SaveGame) => void,
    private readonly onDismiss?: () => void,
    catalog: TalentCatalog = getTalentCatalog(),
  ) {
    this.catalog = catalog;
    const modal = openModalPanel(scene, {
      token: INPUT_MODALITY.townTalents,
      dimColor: DG.abyss,
      dimAlpha: 0.97,
      // drawChrome paints an opaque full-screen gradient.
      occludesWorld: true,
    });
    this.root = modal.root;
    this.modal = modal;
    scene.input.on("pointerdown", this.onPointerDown);
    scene.input.on("pointerup", this.onPointerUp);
    scene.input.on("pointercancel", this.onPointerCancel);
    scene.input.on("pointermove", this.onPointerMove);
    playUiSfx(scene, "panelOpen");

    this.chrome = scene.add.graphics();
    this.frameLayer = scene.add.container(0, 0);
    this.barLayer = scene.add.container(0, 0);
    this.boardLayer = scene.add.container(0, 0);
    this.ringLayer = scene.add.container(0, 0);
    this.sheetLayer = scene.add.container(0, 0);
    this.navLayer = scene.add.container(0, 0);
    this.attuneLayer = scene.add.container(0, 0);
    this.hoverLayer = scene.add.container(0, 0);
    this.root.add([
      this.chrome,
      this.frameLayer,
      this.barLayer,
      this.boardLayer,
      this.ringLayer,
      this.navLayer,
      this.sheetLayer,
      this.attuneLayer,
      this.hoverLayer,
    ]);
    this.boardBottom = layoutTalentBoard(
      catalog,
      GAME.width,
      GAME.height,
    ).boardBottom;

    const midY = L.headerY + L.headerH / 2;
    // Same header card as the gear panels: Pixelify title, vigil pill, red
    // enamel close.
    this.text(L.pad + 16, midY, "Talents", 24, DG.text, true, {
      fontStyle: "bold",
    }).setOrigin(0, 0.5);
    const stripMid = L.stripY + L.stripH / 2;
    this.stripLeft = this.text(
      L.pad + 14,
      stripMid,
      "",
      12,
      DG.textSecondary,
    ).setOrigin(0, 0.5);
    this.stripMid = this.text(
      GAME.width / 2,
      stripMid,
      "",
      12,
      DG.textMuted,
    ).setOrigin(0.5, 0.5);
    this.stripRight = this.text(
      GAME.width - L.pad - 14,
      stripMid,
      "",
      12,
      DG.goldText,
    ).setOrigin(1, 0.5);
    // Canvas text (the wrap keeps it off the glyph atlas) so the count uses
    // DG Digits. Pixelify's 2, 5 and 8 read alike.
    this.headerPill = this.text(
      0,
      midY,
      "0 AVAILABLE",
      HEADER_PILL.font,
      DG.goldBrightText,
      false,
      { align: "center", wordWrap: { width: 220 } },
    ).setOrigin(0.5);
    this.closeBtn = createTouchButton(
      scene,
      GAME.width - L.pad - L.headerCloseInset,
      midY,
      "",
      () => this.close(),
      {
        width: L.headerCloseD,
        height: L.headerCloseD,
        depth: 501,
        fontSize: "20px",
        fillColor: DG.neutral,
        strokeColor: DG.steel,
        tapPadding: 6,
        activateOn: "pointerup",
      },
    );
    skinRedCloseButton(scene, this.closeBtn.container, L.headerCloseD);
    this.root.add(this.closeBtn.container);

    this.statusText = this.text(
      GAME.width / 2,
      L.actionLabelY,
      "",
      12,
      DG.goldBrightText,
      false,
      { align: "center" },
    )
      .setOrigin(0.5)
      .setVisible(false);

    const bw = (GAME.width - 2 * L.pad - 12) / 2;
    this.learnBtn = createTouchButton(
      scene,
      L.pad + bw / 2,
      L.actionCenterY,
      "",
      () => this.learn(),
      {
        width: bw,
        height: L.actionH,
        depth: 501,
        fontSize: "16px",
        fillColor: DG.buy,
        strokeColor: DG.goldBright,
        tapPadding: 4,
        activateOn: "pointerup",
      },
    );
    this.resetBtn = createTouchButton(
      scene,
      GAME.width - L.pad - bw / 2,
      L.actionCenterY,
      "",
      () => this.reset(),
      {
        width: bw,
        height: L.actionH,
        depth: 501,
        fontSize: "16px",
        fillColor: DG.neutral,
        strokeColor: DG.steel,
        tapPadding: 4,
        activateOn: "pointerup",
      },
    );
    // Frame the actions like the gear panels' buttons (learn = green, reset = neutral).
    frameTouchButton(scene, this.learnBtn.container, "btnGreen", bw, L.actionH);
    frameTouchButton(scene, this.resetBtn.container, "btn", bw, L.actionH);
    this.root.add([this.learnBtn.container, this.resetBtn.container]);

    const remembered = scene.registry.get(REGISTRY_TREE);
    // A stub tree has no nodes: open on a tree that has something to read.
    const filled = catalog.trees.filter((t) => t.nodes.length > 0);
    const rememberedTree = catalog.trees.find((t) => t.id === remembered);
    const firstTree =
      rememberedTree && rememberedTree.nodes.length > 0
        ? rememberedTree
        : (filled[0] ?? catalog.trees[0]!);
    this.selectedTreeId = firstTree.id;
    this.selectedNodeId = firstNodeId(firstTree);
    this.selectedPactId = catalog.pacts[0]?.id ?? "";

    scene.textures.on("addtexture", this.onTextureAdded);
    rerenderTextsWhenFontReady(
      `700 16px "${PIXEL_FONT}"`,
      () => (this.tornDown ? [] : this.pixelTexts),
      () => {
        this.paintKey = "";
        this.refresh();
      },
    );
    this.refresh();
  }

  private text(
    x: number,
    y: number,
    value: string,
    size: number,
    color: string | number,
    pixel = false,
    extra: Phaser.Types.GameObjects.Text.TextStyle = {},
  ): TalentLabel {
    const made = addTalentLabel(
      this.scene,
      this.root,
      x,
      y,
      value,
      size,
      color,
      {
        ...(pixel ? { fontFamily: PIXEL_FONT } : {}),
        ...extra,
      },
    );
    if (made.canvas) this.pixelTexts.push(made.obj as Phaser.GameObjects.Text);
    return made.obj;
  }

  private talents(): SaveTalents {
    return this.getSave().talents ?? createEmptyTalents(this.catalog);
  }

  private tree(): TalentTreeDef {
    return (
      this.catalog.trees.find((t) => t.id === this.selectedTreeId) ??
      this.catalog.trees[0]!
    );
  }

  private scheduleRefresh(): void {
    if (this.repaintQueued || this.tornDown) return;
    this.repaintQueued = true;
    this.scene.time.delayedCall(0, () => {
      this.repaintQueued = false;
      if (!this.tornDown) this.refresh();
    });
  }

  /** What the painting modules may use: never the panel itself. */
  private paintCtx(): TalentPanelPaintCtx {
    return {
      scene: this.scene,
      text: (layer, x, y, value, size, color, extra) =>
        this.layerText(layer, x, y, value, size, color, extra),
      add: (layer, obj) => this.add(layer, obj),
      frame: (layer, name, x, y, w, h) => this.frame(layer, name, x, y, w, h),
      icon: (layer, x, y, icon, size, tint, alpha) =>
        this.layerIcon(layer, x, y, icon, size, tint, alpha),
      tap: (id, x, y, w, h, onTap) => this.tap(id, x, y, w, h, onTap),
      clear: (layer) => this.clearLayer(layer),
      clearTaps: () => this.taps.clear(),
    };
  }

  // ---------------------------------------------------------------- drawing

  private tap(
    id: string,
    x: number,
    y: number,
    w: number,
    h: number,
    onTap: () => void,
  ): void {
    this.taps.set(id, { x, y, w, h, onTap });
  }

  /** Which target a panel-space point hits, or null for a miss (also used by tests). */
  tapTargetAt(x: number, y: number): string | null {
    return tapIdAt(this.taps, x, y);
  }

  // The gesture module keeps the press/release and double-tap state; these
  // handlers only forward the pointer.
  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void =>
    this.gesture.down(pointer);

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void =>
    this.gesture.up(pointer);

  private readonly onPointerCancel = (): void => this.gesture.cancel();

  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void =>
    this.gesture.move(pointer);

  private showHoverPreview(nodeId: string): void {
    if (this.hoverNodeId === nodeId) return;
    const loc = findTalent(this.catalog, nodeId);
    const tap = this.taps.get(`node-${nodeId}`);
    this.clearLayer(this.hoverLayer);
    this.hoverNodeId = nodeId;
    if (!loc || !tap) return;
    const line = requirementLine(this.catalog, this.talents(), loc);
    if (!line) return;
    // The plate goes in first so it stays behind the text it measures.
    const plate = this.scene.add.graphics();
    this.hoverLayer.add(plate);
    const label = this.layerText(this.hoverLayer, 0, 0, line, 11, DG.goldText);
    const pad = 8;
    const width = label.width + pad * 2;
    const height = label.height + pad * 2;
    const x = Math.max(
      L.pad,
      Math.min(GAME.width - L.pad - width, tap.x - width / 2),
    );
    // Above the orb, or below it when there is no room under the header.
    let y = tap.y - tap.h / 2 - height - 6;
    if (y < L.boardY - 8) y = tap.y + tap.h / 2 + 6;
    plate
      .fillStyle(DG.abyss, 0.95)
      .fillRoundedRect(x, y, width, height, 6)
      .lineStyle(1, DG.gold, 0.9)
      .strokeRoundedRect(x, y, width, height, 6);
    label.setPosition(x + pad, y + pad);
  }

  private hideHoverPreview(): void {
    if (this.hoverNodeId === null) return;
    this.hoverNodeId = null;
    this.clearLayer(this.hoverLayer);
  }

  /** Nine-slice frame into `layer`; false when the part has not loaded. */
  private frame(
    layer: Phaser.GameObjects.Container,
    name: UiFrameName,
    x: number,
    y: number,
    w: number,
    h: number,
  ): boolean {
    const ns = addUiFrame(this.scene, name, x, y, w, h);
    if (ns) layer.add(ns);
    return !!ns;
  }

  private clearLayer(layer: Phaser.GameObjects.Container): void {
    for (const child of layer.list.slice()) child.destroy();
    layer.removeAll(false);
  }

  private add(
    layer: Phaser.GameObjects.Container,
    obj: Phaser.GameObjects.GameObject,
  ): void {
    layer.add(obj);
  }

  private layerText(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    value: string,
    size: number,
    color: string | number,
    extra: Phaser.Types.GameObjects.Text.TextStyle = {},
  ): TalentLabel {
    return addTalentLabel(this.scene, layer, x, y, value, size, color, extra)
      .obj;
  }

  private layerIcon(
    layer: Phaser.GameObjects.Container,
    x: number,
    y: number,
    icon: string,
    size: number,
    tint: number,
    alpha = 1,
  ): Phaser.GameObjects.Image | null {
    return addIcon(this.scene, layer, x, y, icon, size, tint, alpha);
  }

  // ------------------------------------------------------------- tree views

  private buildPacts(talents: SaveTalents): void {
    this.clearLayer(this.boardLayer);
    this.clearLayer(this.ringLayer);
    drawPactRing(
      this.scene,
      this.ringLayer,
      pactRingView(
        this.catalog,
        talents,
        layoutPactRing(this.catalog, GAME.width, L.navY),
        this.selectedPactId,
      ),
      {
        tap: (id, x, y, w, h, onTap) => this.tap(id, x, y, w, h, onTap),
        onPact: (id) => this.selectPact(id),
        onTree: (id) => this.openTree(id),
      },
    );
  }

  /** Trees with nodes get the attunement box; pacts and stubs use the whole card. */
  private showsAttunement(): boolean {
    return this.view === "tree" && this.tree().nodes.length > 0;
  }

  /**
   * The attunement box: the tree's spend as a bar notched at each tier, then
   * one column per tier — a chevron pointing down at that tier's cost, its
   * bonus and whether it is gained, so the whole ladder reads at once.
   */
  private buildAttunement(talents: SaveTalents): void {
    this.clearLayer(this.attuneLayer);
    if (!this.showsAttunement()) return;
    drawAttunementBox(
      this.scene,
      this.attuneLayer,
      attunementBoxView(this.catalog, talents, this.tree()),
    );
  }

  // ------------------------------------------------------------------ state

  /** Rim tree on the pact ring: close the ring and open that tree's board. */
  private openTree(id: string): void {
    const nodeId = treeFirstNode(this.catalog, id);
    if (nodeId === null) return;
    playPanelSfx(this.scene, "click");
    this.selectedTreeId = id;
    this.view = "tree";
    this.selectedNodeId = nodeId;
    this.refresh();
  }

  private selectTree(id: string): void {
    playPanelSfx(this.scene, "tab");
    this.selectedTreeId = id;
    this.scene.registry.set(REGISTRY_TREE, id);
    // A stub tree clears the selection so the card can say it is in progress.
    this.selectedNodeId = treeFirstNode(this.catalog, id) ?? "";
    this.view = "tree";
    this.resetArmed = false;
    this.statusText.setText("");
    this.refresh();
  }

  private selectNode(id: string): void {
    playPanelSfx(this.scene, "click");
    this.selectedNodeId = id;
    this.resetArmed = false;
    this.statusText.setText("");
    // An unmet parent pulses by name: the cheap answer to "where do I go?".
    const hint = prereqHint(this.catalog, this.talents(), id);
    if (hint) this.statusText.setText(hint);
    this.refresh();
  }

  private selectPact(id: string): void {
    playPanelSfx(this.scene, "click");
    this.selectedPactId = id;
    this.refresh();
  }

  private toggleView(): void {
    playPanelSfx(this.scene, "tab");
    this.view = this.view === "pacts" ? "tree" : "pacts";
    this.statusText.setText("");
    this.refresh();
  }

  private learn(): void {
    const save = this.getSave();
    const id = this.selectedNodeId;
    const reg = debugEconomyPolicy(this.scene.registry);
    if (!canLearn(this.catalog, save.talents, id, reg)) {
      playPanelSfx(this.scene, "error");
      this.statusText.setText(
        learnRefusalText(
          this.catalog,
          save.talents,
          id,
          pointsAvailable(save.talents, reg),
        ),
      );
      return;
    }
    playPanelSfx(this.scene, "upgrade");
    this.resetArmed = false;
    this.onSaveChange({
      ...save,
      talents: learnTalent(this.catalog, save.talents, id, reg),
    });
    this.statusText.setText("");
    this.refresh();
  }

  private reset(): void {
    const save = this.getSave();
    // The greyed-out button already says there is nothing to refund.
    if (!canResetTalents(save.talents)) return;
    if (!this.resetArmed) {
      playPanelSfx(this.scene, "click");
      this.resetArmed = true;
      this.statusText.setText("");
      this.refresh();
      return;
    }
    playPanelSfx(this.scene, "equip");
    const next = resetTalents(save.talents)!;
    this.resetArmed = false;
    this.onSaveChange({ ...save, talents: next });
    this.statusText.setText("");
    this.refresh();
  }

  /** Everything a repaint draws. Unchanged, the kept panel builds nothing. */
  private boardKey(talents: SaveTalents): string {
    return talentPaintKey({
      view: this.view,
      treeId: this.selectedTreeId,
      nodeId: this.selectedNodeId,
      pactId: this.selectedPactId,
      resetArmed: this.resetArmed,
      talents,
      free: pointsAvailable(talents, debugEconomyPolicy(this.scene.registry)),
      artReady: this.scene.textures.exists(TALENT_ICON_SHEET.key),
    });
  }

  private refresh(): void {
    if (this.tornDown) return;
    // A repaint rebuilds the node taps, so a preview from the old board can be
    // pointing at a node that is no longer there.
    this.hideHoverPreview();
    const talents = this.talents();
    const key = this.boardKey(talents);
    if (key === this.paintKey) return;
    this.paintKey = key;
    const free = pointsAvailable(
      talents,
      debugEconomyPolicy(this.scene.registry),
    );
    const infinite = free > 1_000_000;
    const treeSpent = treePointsSpent(talents, this.tree());
    this.headerPill.setText(`${infinite ? "∞" : free} AVAILABLE`);
    // Vigil strip: the next station gate, this tree's spend, and its tier.
    // Available vigils already sit in the header plate.
    this.stripLeft.setText(nextStationStrip(this.catalog, talents));
    // The icon-only bar no longer prints names, so the strip names the tree
    // and counts only the vigils spent in it.
    this.stripMid.setText(
      `${this.tree().name.toUpperCase()} · ${treeSpent} SPENT`,
    );
    this.stripRight.setText(
      attunementLabel(attunementTier(this.catalog, talents, this.tree())),
    );
    const ctx = this.paintCtx();
    paintChrome(ctx, {
      chrome: this.chrome,
      frameLayer: this.frameLayer,
      boardBottom: this.boardBottom,
      showsAttunement: this.showsAttunement(),
      headerPill: this.headerPill,
    });
    paintChipBar(ctx, {
      catalog: this.catalog,
      talents,
      selectedTreeId: this.selectedTreeId,
      layer: this.barLayer,
      onSelect: (id) => this.selectTree(id),
    });
    paintNavRow(ctx, {
      catalog: this.catalog,
      talents,
      view: this.view,
      layer: this.navLayer,
      onToggle: () => this.toggleView(),
    });
    if (this.view === "pacts") {
      this.buildPacts(talents);
    } else {
      paintBoard(ctx, {
        catalog: this.catalog,
        tree: this.tree(),
        talents,
        selectedNodeId: this.selectedNodeId,
        boardBottom: this.boardBottom,
        layer: this.boardLayer,
        ringLayer: this.ringLayer,
        onSelectNode: (id) => this.selectNode(id),
      });
    }
    paintSheet(ctx, {
      catalog: this.catalog,
      talents,
      view: this.view,
      tree: this.tree(),
      selectedNodeId: this.selectedNodeId,
      selectedPactId: this.selectedPactId,
      layer: this.sheetLayer,
    });
    this.buildAttunement(talents);

    const actions = talentActionState(this.catalog, talents, {
      view: this.view,
      tree: this.tree(),
      nodeId: this.selectedNodeId,
      resetArmed: this.resetArmed,
      policy: debugEconomyPolicy(this.scene.registry),
    });
    this.learnBtn.setLabel(actions.learn.label);
    this.learnBtn.container.setVisible(actions.learn.visible);
    this.learnBtn.container.setAlpha(
      actions.learn.enabled ? 1 : DISABLED_ALPHA,
    );
    this.resetBtn.setLabel(actions.reset.label);
    this.resetBtn.container.setAlpha(
      actions.reset.enabled ? 1 : DISABLED_ALPHA,
    );
  }

  /** True while the panel is on screen (a closed panel stays built). */
  get isOpen(): boolean {
    return !this.closed && !this.tornDown;
  }

  /**
   * Close without destroying: hide the overlay and keep the board, so the next
   * open is a refresh instead of a rebuild of every node label.
   */
  close(): void {
    if (this.tornDown || this.closed) return;
    this.closed = true;
    playUiSfx(this.scene, "panelClose");
    this.hideHoverPreview();
    this.modal.suspend();
    this.onDismiss?.();
  }

  /** Show a closed panel again. An unchanged save paints nothing new. */
  reopen(): void {
    if (this.tornDown) throw new Error("TalentPanel.reopen after destroy");
    if (!this.closed) return;
    this.closed = false;
    this.modal.resume();
    playUiSfx(this.scene, "panelOpen");
    this.refresh();
  }

  destroy(): void {
    if (this.tornDown) return;
    const wasOpen = !this.closed;
    this.tornDown = true;
    this.scene.input.off("pointerdown", this.onPointerDown);
    this.scene.input.off("pointerup", this.onPointerUp);
    this.scene.input.off("pointercancel", this.onPointerCancel);
    this.scene.input.off("pointermove", this.onPointerMove);
    this.hideHoverPreview();
    this.scene.textures.off("addtexture", this.onTextureAdded);
    if (this.modal.suspended) this.modal.resume();
    this.modal.close();
    if (wasOpen) this.onDismiss?.();
  }

  selectedTalentId(): string {
    return this.selectedNodeId;
  }

  selectedTree(): string {
    return this.selectedTreeId;
  }

  viewName(): "tree" | "pacts" {
    return this.view;
  }

  e2eTapTargets(): E2eTapTargets {
    if (!this.isOpen) return {};
    const out: E2eTapTargets = {};
    const add = (id: string, btn: Button): void => {
      if (btn.container.alpha < 0.5) return;
      addButtonTapTarget(out, id, btn.container);
    };
    add("talents-learn", this.learnBtn);
    add("talents-reset", this.resetBtn);
    add("talents-close", this.closeBtn);
    // Board taps are plain rectangles in screen-fixed panel coordinates, which
    // is also where the pointer lands.
    for (const [id, tap] of this.taps) {
      out[`talents-${id}`] = { x: tap.x, y: tap.y };
    }
    return out;
  }
}
