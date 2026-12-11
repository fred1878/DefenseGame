import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { GAME } from "../../config";
import { debugEconomyPolicy } from "../../debug/debugEconomy";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import type { SaveGame } from "../../core/save/saveTypes";
import { getTalentCatalog } from "../../talents/talentCatalog";
import {
  attunementLabel,
  nextStationStrip,
  effectLines,
  lockLine,
  requirementLine,
  nodeEffectLines,
  nodeTag,
  pactGateLines,
  pactRankLabel,
  pactTag,
  rankLabel,
} from "../../talents/talentText";
import {
  attunementOf,
  attunementTier,
  canLearn,
  canResetTalents,
  createEmptyTalents,
  earnedPacts,
  findTalent,
  learnTalent,
  nodeState,
  pactRank,
  pointsAvailable,
  resetTalents,
  romanNumeral,
  rowUnlocked,
  talentParents,
  talentRank,
  treePointsSpent,
} from "../../talents/talentLogic";
import type {
  SaveTalents,
  TalentCatalog,
  TalentNodeState,
  TalentPactDef,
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
  talentIconFrame,
} from "../talentPanel/talentIcons";
import {
  type Connector,
  HEADER_PILL,
  headerVigilBox,
  layoutPactRing,
  layoutTalentBoard,
  type NodeSlot,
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
import { DG, PIXEL_FONT } from "../talentPanel/talentPanelTheme";
import { createTouchButton } from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "./panelE2E";
import { rerenderTextsWhenFontReady } from "../layout/uiTextStyle";

type Button = ReturnType<typeof createTouchButton>;

type TalentTapRect = {
  x: number;
  y: number;
  w: number;
  h: number;
  onTap: () => void;
};

/** A drawn node name, before it is kept inside the board's frame. */
type NodeLabel = {
  id: string;
  x: number;
  text: TalentLabel;
};

/** How far a requirement link has been bought. */
type LinkMark = "open" | "armed" | "lit";

const DISABLED_ALPHA = 0.4;

const LINK_STROKE: Record<
  LinkMark,
  { edge: number; edgeW: number; core: number; coreW: number }
> = {
  open: { edge: DG.abyss, edgeW: 4, core: DG.textSecondaryInt, coreW: 2.25 },
  // A dark edge keeps the muted gold from reading as the bright learned line.
  armed: { edge: DG.abyss, edgeW: 4, core: DG.gold, coreW: 2.5 },
  lit: { edge: DG.gold, edgeW: 4.5, core: DG.goldBright, coreW: 2.5 },
};

function linkMark(
  talents: SaveTalents,
  c: { parentId: string; childId: string },
): LinkMark {
  const parent = talentRank(talents, c.parentId) > 0;
  const child = talentRank(talents, c.childId) > 0;
  if (parent && child) return "lit";
  if (parent) return "armed";
  return "open";
}
const REGISTRY_TREE = "talentTreeId";

/** A tree opens on its station-1 node, or its first node when it has no gate. */
function firstNodeId(tree: TalentTreeDef): string {
  return tree.nodes.find((n) => n.station === 1)?.id ?? tree.nodes[0]?.id ?? "";
}

/** Ring per node state: fill, stroke, stroke width, glow. */
const STATE_RING: Record<
  TalentNodeState,
  { fill: number; stroke: number; width: number; glow: boolean }
> = {
  rowLocked: { fill: DG.slot, stroke: DG.iron, width: 1, glow: false },
  prereqLocked: { fill: DG.slot, stroke: DG.steel, width: 2, glow: false },
  available: { fill: DG.raised, stroke: DG.goldBright, width: 3, glow: true },
  partial: { fill: DG.raised, stroke: DG.gold, width: 3, glow: false },
  maxed: { fill: DG.selected, stroke: DG.gold, width: 3, glow: false },
};

/**
 * Talent screen: one tree per screen on a flat five-station board, a scrollable
 * tree bar, the vigil strip, the node card, the attunement box, and the pact
 * web.
 *
 * Nothing is bought but ranks: attunement and pacts are derived from the spend,
 * and reset is always free.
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
  private view: "tree" | "pacts" = "tree";
  private selectedTreeId: string;
  private selectedNodeId: string;
  private selectedPactId: string;
  private resetArmed = false;
  private pressedTapId: string | null = null;
  private pressedPointerId: number | null = null;
  /** Last node tap, for "tap, then tap again to learn". */
  private lastNodeTapId: string | null = null;
  private lastNodeTapAt = 0;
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
    // Same header card as the gear panels: emblem, Pixelify title, vigil pill,
    // red enamel close.
    this.text(L.pad + 56, midY, "Talents", 24, DG.text, true, {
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

  /** Tap rect under a panel-space point, first registration wins. */
  private tapAt(x: number, y: number): string | null {
    for (const [id, tap] of this.taps) {
      if (
        x >= tap.x - tap.w / 2 &&
        x <= tap.x + tap.w / 2 &&
        y >= tap.y - tap.h / 2 &&
        y <= tap.y + tap.h / 2
      ) {
        return id;
      }
    }
    return null;
  }

  /** Which target a panel-space point hits, or null for a miss (also used by tests). */
  tapTargetAt(x: number, y: number): string | null {
    return this.tapAt(x, y);
  }

  private readonly onPointerDown = (pointer: Phaser.Input.Pointer): void => {
    this.pressedTapId = this.tornDown ? null : this.tapAt(pointer.x, pointer.y);
    this.pressedPointerId = this.pressedTapId === null ? null : pointer.id;
    // A press off a node is a tap elsewhere: it puts the hover preview away.
    if (!this.pressedTapId?.startsWith("node-")) this.hideHoverPreview();
  };

  private readonly onPointerUp = (pointer: Phaser.Input.Pointer): void => {
    const pressedTap = this.pressedTapId;
    const pressedPointer = this.pressedPointerId;
    this.pressedTapId = null;
    this.pressedPointerId = null;
    // A tap is a press and a release on the same target by the same pointer, so
    // a drag that ends over a node does not select it.
    if (this.tornDown || pressedTap === null || pressedPointer !== pointer.id)
      return;
    if (this.tapAt(pointer.x, pointer.y) !== pressedTap) return;
    // Tap a node to read it, tap the same node again to learn a rank. The
    // second tap re-selects first so it always spends on the node under the
    // finger, even if the first tap only arrived in this frame.
    const nodeTap = pressedTap.startsWith("node-");
    const now = Date.now();
    if (
      nodeTap &&
      this.lastNodeTapId === pressedTap &&
      now - this.lastNodeTapAt <= 600
    ) {
      this.lastNodeTapId = null;
      this.lastNodeTapAt = 0;
      this.taps.get(pressedTap)?.onTap();
      this.learn();
      this.followNodeTap(pressedTap);
      return;
    }
    this.lastNodeTapId = nodeTap ? pressedTap : null;
    this.lastNodeTapAt = nodeTap ? now : 0;
    this.taps.get(pressedTap)?.onTap();
    this.followNodeTap(pressedTap);
  };

  /**
   * The tap repainted the board, which dropped the preview. A touch has no
   * hover to bring it back, so keep it on the node that was tapped: it is the
   * only way to read a chain without spending, and the next tap elsewhere puts
   * it away again.
   */
  private followNodeTap(tapId: string): void {
    if (!tapId.startsWith("node-")) return;
    this.showHoverPreview(tapId.slice("node-".length));
  }

  private readonly onPointerCancel = (): void => {
    this.pressedTapId = null;
    this.pressedPointerId = null;
    this.lastNodeTapId = null;
    this.lastNodeTapAt = 0;
  };

  /**
   * Hovering a node floats the same requirement line the card shows ("Needs
   * Fifth Wind 1/1"), so the price of reaching it reads before a tap spends
   * the point.
   */
  private readonly onPointerMove = (pointer: Phaser.Input.Pointer): void => {
    if (this.tornDown) return;
    const id = this.tapAt(pointer.x, pointer.y);
    if (!id?.startsWith("node-")) {
      this.hideHoverPreview();
      return;
    }
    this.showHoverPreview(id.slice("node-".length));
  };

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

  private drawChrome(): void {
    const g = this.chrome;
    const W = GAME.width;
    g.clear();
    g.fillGradientStyle(0x1b1511, 0x1b1511, 0x0a0807, 0x0a0807, 1);
    g.fillRect(0, 0, W, GAME.height);
    this.clearLayer(this.frameLayer);
    this.taps.clear();
    const inner = W - 2 * L.pad;
    // The shared DG frame art carries the border and fill; the vector box is
    // only the fallback for a cold texture cache.
    const panel = (
      name: UiFrameName,
      y: number,
      h: number,
      fill: number,
      stroke: number,
      r = 12,
      sw = 1,
    ) => {
      if (this.frame(this.frameLayer, name, L.pad, y, inner, h)) return;
      g.fillStyle(fill, 1).fillRoundedRect(L.pad, y, inner, h, r);
      g.lineStyle(sw, stroke, 1).strokeRoundedRect(L.pad, y, inner, h, r);
    };
    panel("ornate", L.headerY, L.headerH, DG.panel, DG.gold, 14, 1.5);
    panel("plate", L.stripY, L.stripH, DG.slot, DG.iron, 10, 1);
    panel(
      "dark",
      L.boardY - 8,
      this.boardBottom - L.boardY + 16,
      0x1b1511,
      DG.iron,
      14,
      1,
    );
    panel("btn", L.navY, L.navH, DG.panel, DG.iron, 12, 1);
    // The card runs down to the attunement box when there is one, so neither
    // view leaves a hole above the actions.
    const sheetBottom = this.showsAttunement()
      ? L.detailY + L.detailH
      : L.attuneY + L.attuneH;
    panel(
      "dark",
      L.detailY,
      sheetBottom - L.detailY,
      DG.raised,
      DG.arcane,
      12,
      2,
    );
    if (this.showsAttunement()) {
      panel("btn", L.attuneY, L.attuneH, DG.panel, DG.iron, 12, 1);
    }

    // Header sigil and vigil pill. The sigil stands on its own: the ornate
    // `gp-oval` crest used elsewhere crops at this card's header height.
    const midY = L.headerY + L.headerH / 2;
    this.drawTalentSigil(L.pad + 30, midY);
    this.placeHeaderPill(g);
  }

  /** Available-vigil plate, sized to the label and clear of close. */
  private placeHeaderPill(g: Phaser.GameObjects.Graphics): void {
    const box = headerVigilBox(
      this.headerPill.width,
      this.headerPill.height,
      GAME.width,
    );
    this.headerPill.setPosition(box.x + box.w / 2, box.y + box.h / 2);
    if (!this.frame(this.frameLayer, "dark", box.x, box.y, box.w, box.h)) {
      g.fillStyle(DG.slot, 1).fillRoundedRect(box.x, box.y, box.w, box.h, 10);
      g.lineStyle(1, DG.gold, 1).strokeRoundedRect(
        box.x,
        box.y,
        box.w,
        box.h,
        10,
      );
    }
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

  /**
   * Header sigil: one bold gold talent star, drawn as a solid silhouette with
   * a darker gold edge so it still reads at header size.
   */
  private drawTalentSigil(cx: number, cy: number): void {
    const g = this.scene.add.graphics();
    const points: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < 10; i++) {
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      const r = i % 2 === 0 ? 11 : 4.6;
      points.push({
        x: cx + Math.cos(angle) * r,
        y: cy + 1 + Math.sin(angle) * r,
      });
    }
    g.fillStyle(DG.goldBright, 1);
    g.lineStyle(1.5, DG.gold, 1);
    g.beginPath();
    g.moveTo(points[0]!.x, points[0]!.y);
    for (const p of points.slice(1)) g.lineTo(p.x, p.y);
    g.closePath();
    g.fillPath();
    g.strokePath();
    this.frameLayer.add(g);
  }

  // ------------------------------------------------------------- tree views

  private buildBar(talents: SaveTalents): void {
    this.clearLayer(this.barLayer);
    const attunement = new Map(
      attunementOf(this.catalog, talents).map((a) => [a.treeId, a]),
    );
    const total = this.catalog.trees.length;
    const step = Math.min(
      L.chipW + L.chipGap,
      (GAME.width - 2 * L.pad) / total,
    );
    this.catalog.trees.forEach((tree, i) => {
      this.buildTreeChip(
        tree,
        talents,
        attunement.get(tree.id)?.tier ?? 0,
        L.pad + i * step,
        step - L.chipGap,
      );
    });
  }

  /** One tree chip: its frame, icon, attunement pips and tap target. */
  private buildTreeChip(
    tree: TalentTreeDef,
    talents: SaveTalents,
    earned: number,
    x: number,
    w: number,
  ): void {
    const selected = tree.id === this.selectedTreeId;
    const spent = treePointsSpent(talents, tree);
    this.chipFrame(x, w, selected);
    this.chipIcon(tree, x, w, selected, spent);
    this.chipPips(x + w / 2, tree.nodes.length === 0, earned);
    this.chipCount(x, w, spent);
    this.tap(`tree-${tree.id}`, x + w / 2, L.barY + L.barH / 2, w, L.barH, () =>
      this.selectTree(tree.id),
    );
  }

  /** The chip's nine-slice frame, or its vector fallback on a cold cache. */
  private chipFrame(x: number, w: number, selected: boolean): void {
    if (
      this.frame(
        this.barLayer,
        selected ? "ornate" : "dark",
        x,
        L.barY,
        w,
        L.barH,
      )
    ) {
      return;
    }
    const g = this.scene.add.graphics();
    g.fillStyle(selected ? DG.selected : DG.slot, 1);
    g.fillRoundedRect(x, L.barY, w, L.barH, 10);
    g.lineStyle(selected ? 2 : 1, selected ? DG.goldBright : DG.iron, 1);
    g.strokeRoundedRect(x, L.barY, w, L.barH, 10);
    this.add(this.barLayer, g);
  }

  private chipIcon(
    tree: TalentTreeDef,
    x: number,
    w: number,
    selected: boolean,
    spent: number,
  ): void {
    const empty = tree.nodes.length === 0;
    const icon = talentIconFrame(this.scene, tree.icon);
    if (!icon) return;
    const size = empty ? 18 : 24;
    this.add(
      this.barLayer,
      this.scene.add
        .image(x + w / 2 - 8, L.barY + (empty ? 15 : 19), icon.key, icon.frame)
        .setDisplaySize(size, size)
        .setTint(treeChipTint(selected, spent))
        .setAlpha(empty ? 0.45 : 1),
    );
  }

  /** Three pips under the icon, or SOON on a tree that has no nodes yet. */
  private chipPips(cx: number, empty: boolean, earned: number): void {
    const pipY = L.barY + L.barH - 11;
    if (empty) {
      this.layerText(this.barLayer, cx, pipY - 2, "SOON", 8, DG.textMuted, {
        fontFamily: PIXEL_FONT,
      }).setOrigin(0.5);
      return;
    }
    const pipW = 10;
    const pipGap = 4;
    const pipWAll = 3 * pipW + 2 * pipGap;
    const pips = this.scene.add.graphics();
    for (let t = 1; t <= 3; t++) {
      const px = cx - pipWAll / 2 + (t - 1) * (pipW + pipGap);
      pips.fillStyle(earned >= t ? DG.gold : DG.slot, 1);
      pips.fillRoundedRect(px, pipY, pipW, 3, 1.5);
      pips.lineStyle(1, earned + 1 === t ? DG.goldBright : DG.iron, 0.9);
      pips.strokeRoundedRect(px, pipY, pipW, 3, 1.5);
    }
    this.add(this.barLayer, pips);
  }

  /**
   * Ranks in this tree, including zero. Beside the icon, clear of the
   * selected frame's corner ornament.
   */
  private chipCount(x: number, w: number, spent: number): void {
    this.layerText(
      this.barLayer,
      x + w - 5,
      L.barY + 18,
      String(spent),
      16,
      spent > 0 ? DG.goldBrightText : DG.textMuted,
    ).setOrigin(1, 0.5);
  }

  private buildBoard(talents: SaveTalents): void {
    this.clearLayer(this.boardLayer);
    this.clearLayer(this.ringLayer);
    const tree = this.tree();
    const layout = layoutTalentBoard(this.catalog, GAME.width, GAME.height);
    const ids = new Set(tree.nodes.map((n) => n.id));

    // Every open station shares one lit band across the board. Its lower edge
    // drops a station each time the save clears the next row gate, so the
    // board reads as a ladder before any numeral is counted. Station 1 is free.
    const openStations = layout.stationCentersY.map((_, i) =>
      rowUnlocked(this.catalog, talents, i + 1),
    );
    this.drawOpenBand(layout.stationCentersY, openStations);

    // Station numerals down the gutter; an open station gets a lit badge.
    this.drawStationNumerals(layout.stationCentersY, openStations);

    const labels: NodeLabel[] = [];
    for (const node of tree.nodes) {
      const slot = layout.nodes.find((n) => n.id === node.id);
      if (slot) labels.push(this.drawNode(tree, node, slot, talents));
    }
    // Kept inside the frame last: a wrapped name is no wider than its column,
    // but the outermost orbs still need their labels nudged in from the edge.
    this.clampBoardLabels(labels);
    // The stroke goes behind the orbs, above the open-station band; a link
    // crosses names rather than detouring around them.
    const links = this.drawConnectors(layout.connectors, ids, talents);
    this.boardLayer.moveTo(links, 1);
  }

  /** The lit band that covers every open station row. */
  private drawOpenBand(
    centersY: readonly number[],
    open: readonly boolean[],
  ): void {
    const lastOpen = Math.max(0, open.lastIndexOf(true));
    const bandX = L.pad + 6;
    const bandW = GAME.width - 2 * bandX;
    const bandTop = centersY[0]! - L.orbR - 10;
    // No outline: the fill is the divider, and it ends halfway between the last
    // open row's names and the next row's orbs, so a pitch change can never tuck
    // it under an orb. A fully open board has no next row to divide, so the fill
    // stops inside the frame rather than under its bottom border.
    const rowY = centersY[lastOpen]!;
    const namesBottom = rowY + L.orbR + L.labelDy + L.labelLines * L.labelLineH;
    const nextOrbTop = rowY + L.stationPitch - L.orbR;
    const bandBottom = Math.min(
      Math.round((namesBottom + nextOrbTop) / 2),
      this.boardBottom + 4,
    );
    const bandH = bandBottom - bandTop;
    const band = this.scene.add.graphics();
    band
      .fillStyle(DG.goldBright, 0.055)
      .fillRoundedRect(bandX, bandTop, bandW, bandH, 12);
    this.add(this.boardLayer, band);
  }

  /**
   * Requirement links. Parchment until the parent is learned, gold once it
   * is, and bright gold when the child is learned too.
   */
  private drawConnectors(
    connectors: readonly Connector[],
    ids: ReadonlySet<string>,
    talents: SaveTalents,
  ): Phaser.GameObjects.Graphics {
    const links = this.scene.add.graphics();
    const drawn: Array<{ points: Connector["points"]; mark: LinkMark }> = [];
    for (const c of connectors) {
      if (!ids.has(c.childId) || !ids.has(c.parentId)) continue;
      drawn.push({ points: c.points, mark: linkMark(talents, c) });
    }
    // Edge first, then the core, so a neighbour's outline never covers a line.
    for (const link of drawn) {
      const stroke = LINK_STROKE[link.mark];
      this.strokeConnector(links, link.points, stroke.edgeW, stroke.edge);
    }
    for (const link of drawn) {
      const stroke = LINK_STROKE[link.mark];
      this.strokeConnector(links, link.points, stroke.coreW, stroke.core);
    }
    this.add(this.boardLayer, links);
    return links;
  }

  private strokeConnector(
    g: Phaser.GameObjects.Graphics,
    points: Connector["points"],
    width: number,
    color: number,
  ): void {
    const first = points[0]!;
    g.lineStyle(width, color, 1);
    g.beginPath();
    g.moveTo(first.x, first.y);
    for (const p of points.slice(1)) g.lineTo(p.x, p.y);
    g.strokePath();
  }

  private drawStationNumerals(
    centersY: readonly number[],
    open: readonly boolean[],
  ): void {
    centersY.forEach((y, i) => {
      const isOpen = open[i]!;
      if (isOpen) this.drawStationBadge(y);
      this.layerText(
        this.boardLayer,
        L.pad + L.stationGutter / 2,
        y,
        romanNumeral(i + 1),
        12,
        isOpen ? DG.goldBrightText : DG.textMuted,
        { fontFamily: PIXEL_FONT },
      ).setOrigin(0.5);
    });
  }

  /** 26×22 badge, centred in the gutter on the numeral. */
  private drawStationBadge(y: number): void {
    const badge = this.scene.add.graphics();
    badge
      .fillStyle(DG.selected, 1)
      .fillRoundedRect(L.pad + 2, y - 11, 26, 22, 7)
      .lineStyle(1, DG.gold, 1)
      .strokeRoundedRect(L.pad + 2, y - 11, 26, 22, 7);
    this.add(this.boardLayer, badge);
  }

  /** One node orb: ring, icon, rank pill, name and its tap target. */
  private drawNode(
    tree: TalentTreeDef,
    node: TalentNode,
    slot: NodeSlot,
    talents: SaveTalents,
  ): NodeLabel {
    const state = nodeState(this.catalog, talents, { tree, node });
    const selected = node.id === this.selectedNodeId;
    const g = this.scene.add.graphics();
    this.paintNodeRing(g, slot, STATE_RING[state], selected);
    this.add(this.boardLayer, g);
    this.drawNodeIcon(node, slot, state);
    this.drawRankPill(
      g,
      slot,
      state,
      talentRank(talents, node.id),
      node.maxRank,
    );
    const text = this.drawNodeLabel(node, slot, state);
    this.tap(`node-${node.id}`, slot.x, slot.y + 8, 76, 96, () =>
      this.selectNode(node.id),
    );
    return { id: node.id, x: slot.x, text };
  }

  private paintNodeRing(
    g: Phaser.GameObjects.Graphics,
    slot: NodeSlot,
    ring: (typeof STATE_RING)[TalentNodeState],
    selected: boolean,
  ): void {
    if (ring.glow) {
      g.fillStyle(DG.goldBright, 0.16).fillCircle(slot.x, slot.y, L.orbR + 7);
    }
    g.fillStyle(ring.fill, 1).fillCircle(slot.x, slot.y, L.orbR);
    g.lineStyle(ring.width, ring.stroke, 1);
    g.strokeCircle(slot.x, slot.y, L.orbR);
    if (selected) {
      g.lineStyle(2, DG.arcane, 1).strokeCircle(slot.x, slot.y, L.orbR + 7);
    }
  }

  private drawNodeIcon(
    node: TalentNode,
    slot: NodeSlot,
    state: TalentNodeState,
  ): void {
    const icon = talentIconFrame(this.scene, node.icon);
    if (!icon) return;
    this.add(
      this.boardLayer,
      this.scene.add
        .image(slot.x, slot.y - 4, icon.key, icon.frame)
        .setDisplaySize(32, 32)
        .setAlpha(nodeDim(state)),
    );
  }

  private drawRankPill(
    g: Phaser.GameObjects.Graphics,
    slot: NodeSlot,
    state: TalentNodeState,
    rank: number,
    maxRank: number,
  ): void {
    const pillW = 32;
    const locked = state === "rowLocked";
    g.fillStyle(locked ? DG.slot : DG.abyss, 1);
    g.fillRoundedRect(slot.x - pillW / 2, slot.y + L.orbR - 9, pillW, 18, 8);
    g.lineStyle(1, locked ? DG.iron : DG.gold, 1);
    g.strokeRoundedRect(slot.x - pillW / 2, slot.y + L.orbR - 9, pillW, 18, 8);
    this.layerText(
      this.boardLayer,
      slot.x,
      slot.y + L.orbR,
      `${rank}/${maxRank}`,
      11,
      state === "maxed" ? DG.goldBrightText : DG.text,
      // The UI stack puts digits in DG Digits: Pixelify's 2, 5 and 8 read
      // alike at pill size, and this pill is how many points a node holds.
      { align: "center" },
    ).setOrigin(0.5);
  }

  /**
   * The name under its orb: one line when it fits `labelWrapW`, otherwise two,
   * the second centred under the first.
   */
  private drawNodeLabel(
    node: TalentNode,
    slot: NodeSlot,
    state: TalentNodeState,
  ): TalentLabel {
    return this.layerText(
      this.boardLayer,
      slot.x,
      slot.y + L.orbR + L.labelDy,
      node.name,
      12,
      nodeLabelColor(state),
      {
        align: "center",
        fontFamily: PIXEL_FONT,
        wordWrap: { width: L.labelWrapW },
      },
    ).setOrigin(0.5, 0);
  }

  /** Keep every name inside the board frame, even on the outermost columns. */
  private clampBoardLabels(labels: readonly NodeLabel[]): void {
    for (const l of labels) {
      const half = Math.max((l.text.width || 0) / 2, 28);
      l.text.x = Math.min(
        Math.max(l.x, L.pad + half),
        GAME.width - L.pad - half,
      );
    }
  }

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

  // ------------------------------------------------------------ detail card

  /** Empty tree (Defender): a chip exists, but nothing can be learned yet. */
  private stubSheet(left: number, top: number): void {
    const tree = this.tree();
    this.layerText(
      this.sheetLayer,
      left,
      top,
      tree.name.toUpperCase(),
      10,
      DG.gold,
      {
        fontFamily: PIXEL_FONT,
      },
    );
    this.layerText(
      this.sheetLayer,
      left,
      top + 18,
      "In progress",
      24,
      DG.text,
      {
        fontFamily: PIXEL_FONT,
        fontStyle: "bold",
      },
    );
    this.layerText(
      this.sheetLayer,
      left,
      top + 52,
      "This tree is not written yet.",
      12,
      DG.textMuted,
    );
  }

  private buildSheet(talents: SaveTalents): void {
    this.clearLayer(this.sheetLayer);
    const left = L.pad + 16;
    const right = GAME.width - L.pad - 16;
    const top = L.detailY + 14;
    if (this.view === "pacts") {
      const pact = this.catalog.pacts.find((p) => p.id === this.selectedPactId);
      if (!pact) {
        this.layerText(
          this.sheetLayer,
          left,
          top,
          "Tap a gem to read its pact.",
          13,
          DG.textMuted,
        );
        return;
      }
      this.pactSheet(pact, talents, left, right, top);
      return;
    }
    const loc = findTalent(this.catalog, this.selectedNodeId);
    if (!loc) {
      this.stubSheet(left, top);
      return;
    }
    this.layerText(
      this.sheetLayer,
      left,
      top,
      nodeTag(this.catalog, loc),
      10,
      DG.gold,
      {
        fontFamily: PIXEL_FONT,
      },
    );
    this.layerText(
      this.sheetLayer,
      right,
      top,
      rankLabel(talents, loc),
      10,
      DG.textMuted,
      { align: "right" },
    ).setOrigin(1, 0);
    this.layerText(
      this.sheetLayer,
      left,
      top + 18,
      loc.node.name,
      24,
      DG.text,
      { fontFamily: PIXEL_FONT, fontStyle: "bold" },
    );
    let y = top + 52;
    const lines = nodeEffectLines(loc, talentRank(talents, loc.node.id));
    // Every effect line, wrapped rather than trimmed: a five-line capstone used
    // to lose two of its bonuses to a hard three-line cut.
    if (lines.length === 0) {
      this.layerText(
        this.sheetLayer,
        left,
        y,
        loc.node.description,
        12,
        DG.textSecondary,
        { wordWrap: { width: right - left } },
      );
      y += 22;
    } else {
      for (const line of lines) {
        const t = this.layerText(this.sheetLayer, left, y, line, 12, DG.text, {
          wordWrap: { width: right - left },
          lineSpacing: 1,
        });
        y += Math.max(14, t.height || 14) + 4;
      }
    }
    const lock = lockLine(this.catalog, talents, loc);
    // A closed station comes first: its gate is what the card can act on, and
    // the chain behind it would be a second price for a node no vigil can
    // reach yet. The chain appears once the station opens.
    const stationClosed = !rowUnlocked(this.catalog, talents, loc.node.station);
    const chain = stationClosed
      ? ""
      : requirementLine(this.catalog, talents, loc);
    // A prerequisite lock is the same line the chain prints below it, so it is
    // not printed twice: the chain lists every parent, the lock only the first
    // unmet one. Every other lock reason (station, pick one, attunement) has no
    // chain twin and still shows.
    if (lock && !lock.startsWith("Needs ")) {
      this.layerText(this.sheetLayer, left, y + 6, lock, 11, DG.goldText);
      y += 30;
    }
    // Only an unmet chain prints: once the parents are past their gate the
    // card says nothing about them.
    if (chain) {
      this.layerText(this.sheetLayer, left, y + 4, chain, 11, DG.goldText);
      y += 22;
    }
    // Description is flavour: it stays only when the card has room left, so a
    // node's real effects always win the space. Measured, not guessed, because
    // it wraps: whatever does not fit inside the card is dropped.
    if (lines.length > 0) {
      const description = this.layerText(
        this.sheetLayer,
        left,
        y + 6,
        loc.node.description,
        11,
        DG.textSecondary,
        { wordWrap: { width: right - left } },
      );
      if (description.getBounds().bottom > L.detailY + L.detailH - 6) {
        description.destroy();
      }
    }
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

  private pactSheet(
    pact: TalentPactDef,
    talents: SaveTalents,
    left: number,
    right: number,
    top: number,
  ): void {
    this.layerText(
      this.sheetLayer,
      left,
      top,
      pactTag(this.catalog, pact),
      10,
      DG.gold,
      {
        fontFamily: PIXEL_FONT,
      },
    );
    this.layerText(
      this.sheetLayer,
      right,
      top,
      pactRankLabel(this.catalog, talents, pact),
      10,
      DG.textMuted,
      { align: "right" },
    ).setOrigin(1, 0);
    this.layerText(this.sheetLayer, left, top + 18, pact.name, 24, DG.text, {
      fontFamily: PIXEL_FONT,
      fontStyle: "bold",
    });
    const lines = pactGateLines(this.catalog, talents, pact);
    const rank = pactRank(this.catalog, talents, pact);
    lines.forEach((line, i) => {
      this.layerText(
        this.sheetLayer,
        left,
        top + 52 + i * 16,
        line,
        10,
        line.endsWith("EARNED") ? DG.positive : DG.textMuted,
      );
    });
    const effects = rank > 0 ? effectLines(pact.ranks[rank - 1]!) : [];
    if (effects.length === 0) {
      this.layerText(
        this.sheetLayer,
        left,
        top + 108,
        "NO RANK YET",
        10,
        DG.textMuted,
      );
    }
    // Every line of the rank held, never a cap: a rank-3 pact carries five
    // bonuses, so a three-line cut hid the ones the last gate paid for. Long
    // lines wrap to the card's width and push the lines below them down.
    let effectTop = top + 108;
    for (const line of effects) {
      const label = this.layerText(
        this.sheetLayer,
        left,
        effectTop,
        line,
        12,
        DG.text,
        { wordWrap: { width: right - left } },
      );
      effectTop += Math.max(16, label.height + 1);
    }
    // What the next rank pays, so a gate is a target rather than a threshold.
    // Ranks stack, so the block lists only the lines the gate adds; repeating
    // the rank held would read as a second helping of what is already on it.
    const next = rank + 1;
    const nextEffect = pact.ranks[next - 1];
    const adds = nextEffect
      ? addedEffectLines(effects, effectLines(nextEffect))
      : [];
    if (adds.length > 0) {
      const nextTop = effectTop + 6;
      this.layerText(
        this.sheetLayer,
        left,
        nextTop,
        `RANK ${next} PAYS`,
        10,
        DG.gold,
        { fontFamily: PIXEL_FONT },
      );
      let addTop = nextTop + 16;
      for (const line of adds) {
        const label = this.layerText(
          this.sheetLayer,
          left,
          addTop,
          line,
          12,
          DG.textSecondary,
          { wordWrap: { width: right - left } },
        );
        addTop += Math.max(16, label.height + 1);
      }
    }
  }

  private buildNav(talents: SaveTalents): void {
    this.clearLayer(this.navLayer);
    const earned = earnedPacts(this.catalog, talents);
    this.layerIcon(
      this.navLayer,
      L.pad + 26,
      L.navY + L.navH / 2,
      "link",
      18,
      DG.goldBright,
    );
    this.layerText(
      this.navLayer,
      L.pad + 44,
      L.navY + L.navH / 2,
      "Pacts",
      15,
      DG.text,
      { fontFamily: PIXEL_FONT },
    ).setOrigin(0, 0.5);
    const badge = this.scene.add.graphics();
    badge.fillStyle(DG.selected, 1);
    badge.fillRoundedRect(
      L.pad + 96,
      L.navY + L.navH / 2 - 11,
      earned > 0 ? 84 : 76,
      22,
      6,
    );
    badge.lineStyle(1, DG.gold, 1);
    badge.strokeRoundedRect(
      L.pad + 96,
      L.navY + L.navH / 2 - 11,
      earned > 0 ? 84 : 76,
      22,
      6,
    );
    this.add(this.navLayer, badge);
    this.layerText(
      this.navLayer,
      L.pad + 106,
      L.navY + L.navH / 2,
      `${earned} EARNED`,
      10,
      DG.goldText,
    ).setOrigin(0, 0.5);
    this.layerText(
      this.navLayer,
      GAME.width - L.pad - 26,
      L.navY + L.navH / 2,
      this.view === "pacts" ? "TREES" : "OPEN",
      11,
      DG.textSecondary,
      { fontFamily: PIXEL_FONT },
    ).setOrigin(1, 0.5);
    this.tap(
      "nav",
      GAME.width / 2,
      L.navY + L.navH / 2,
      GAME.width - 2 * L.pad,
      L.navH,
      () => this.toggleView(),
    );
  }

  // ------------------------------------------------------------------ state

  /** Rim tree on the pact ring: close the ring and open that tree's board. */
  private openTree(id: string): void {
    const tree = this.catalog.trees.find((t) => t.id === id);
    if (!tree) return;
    this.selectedTreeId = id;
    this.view = "tree";
    this.selectedNodeId = firstNodeId(tree);
    this.refresh();
  }

  private selectTree(id: string): void {
    this.selectedTreeId = id;
    this.scene.registry.set(REGISTRY_TREE, id);
    const tree = this.catalog.trees.find((t) => t.id === id);
    // A stub tree clears the selection so the card can say it is in progress.
    this.selectedNodeId = tree ? firstNodeId(tree) : "";
    this.view = "tree";
    this.resetArmed = false;
    this.statusText.setText("");
    this.refresh();
  }

  private selectNode(id: string): void {
    this.selectedNodeId = id;
    this.resetArmed = false;
    this.statusText.setText("");
    const loc = findTalent(this.catalog, id);
    const talents = this.talents();
    if (loc && nodeState(this.catalog, talents, loc) === "prereqLocked") {
      // Pulse the unmet parents: the cheap answer to "where do I go?".
      const unmet = talentParents(this.catalog, loc.node).find(
        (p) => talentRank(talents, p.node.id) < p.minRank,
      );
      if (unmet) this.statusText.setText(`Needs ${unmet.node.name}`);
    }
    this.refresh();
  }

  private selectPact(id: string): void {
    this.selectedPactId = id;
    this.refresh();
  }

  private toggleView(): void {
    this.view = this.view === "pacts" ? "tree" : "pacts";
    this.statusText.setText("");
    this.refresh();
  }

  private learn(): void {
    const save = this.getSave();
    const id = this.selectedNodeId;
    const reg = debugEconomyPolicy(this.scene.registry);
    if (!canLearn(this.catalog, save.talents, id, reg)) {
      const loc = findTalent(this.catalog, id);
      this.statusText.setText(
        pointsAvailable(save.talents, reg) < 1
          ? "No vigils left — win a night"
          : loc
            ? (lockLine(this.catalog, save.talents, loc) ?? "")
            : "",
      );
      return;
    }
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
      this.resetArmed = true;
      this.statusText.setText("Tap again to refund every vigil");
      this.refresh();
      return;
    }
    const next = resetTalents(save.talents);
    this.resetArmed = false;
    if (next) this.onSaveChange({ ...save, talents: next });
    this.statusText.setText("");
    this.refresh();
  }

  /** Everything a repaint draws. Unchanged, the kept panel builds nothing. */
  private boardKey(talents: SaveTalents): string {
    return JSON.stringify({
      view: this.view,
      tree: this.selectedTreeId,
      node: this.selectedNodeId,
      pact: this.selectedPactId,
      reset: this.resetArmed,
      ranks: talents.ranks,
      earned: talents.earned,
      free: pointsAvailable(talents, debugEconomyPolicy(this.scene.registry)),
      art: this.scene.textures.exists(TALENT_ICON_SHEET.key),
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
    this.drawChrome();
    this.buildBar(talents);
    this.buildNav(talents);
    if (this.view === "pacts") {
      this.buildPacts(talents);
    } else {
      this.buildBoard(talents);
    }
    this.buildSheet(talents);
    this.buildAttunement(talents);

    const loc = findTalent(this.catalog, this.selectedNodeId);
    const learnable = loc
      ? canLearn(
          this.catalog,
          talents,
          loc.node.id,
          debugEconomyPolicy(this.scene.registry),
        )
      : false;
    const maxed = loc
      ? talentRank(talents, loc.node.id) >= loc.node.maxRank
      : true;
    this.learnBtn.setLabel(maxed ? "MAXED" : "LEARN · 1 VIGIL");
    this.learnBtn.container.setVisible(
      this.view === "tree" && this.tree().nodes.length > 0,
    );
    this.learnBtn.container.setAlpha(learnable ? 1 : DISABLED_ALPHA);
    this.resetBtn.setLabel(this.resetArmed ? "CONFIRM RESET" : "RESET · FREE");
    this.resetBtn.container.setAlpha(
      canResetTalents(talents) ? 1 : DISABLED_ALPHA,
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
type TalentNode = TalentCatalog["trees"][number]["nodes"][number];

/**
 * The effect lines `next` carries that `have` does not. Counted, not just
 * deduped, so a rank that adds a second identical bonus still shows it.
 */
function addedEffectLines(
  have: readonly string[],
  next: readonly string[],
): string[] {
  const left = new Map<string, number>();
  for (const line of have) left.set(line, (left.get(line) ?? 0) + 1);
  const added: string[] = [];
  for (const line of next) {
    const count = left.get(line) ?? 0;
    if (count > 0) {
      left.set(line, count - 1);
      continue;
    }
    added.push(line);
  }
  return added;
}

/** Chip icon tint: selected, part-spent, or untouched. */
function treeChipTint(selected: boolean, spent: number): number {
  if (selected) return DG.goldBright;
  return spent > 0 ? DG.gold : DG.steel;
}

/** Icon alpha: locked rows dim the art, a locked prerequisite less so. */
function nodeDim(state: TalentNodeState): number {
  if (state === "rowLocked") return 0.3;
  if (state === "prereqLocked") return 0.4;
  return 1;
}

/** Name colour: available nodes call to the player, locked rows recede. */
function nodeLabelColor(state: TalentNodeState): string | number {
  if (state === "available") return DG.goldBrightText;
  if (state === "rowLocked") return DG.textMuted;
  return DG.textSecondary;
}
