import type Phaser from "phaser";
import { playUiSfx } from "../../audio/uiSfx";
import { GAME } from "../../config";
import { DAMAGE_NUMBER_FONT_FAMILY } from "../../config/damageNumbers";
import { debugEconomyPolicy } from "../../debug/debugEconomy";
import { INPUT_MODALITY } from "../../input/inputModality";
import { openModalPanel, type ModalPanel } from "../../input/modalBackdrop";
import type { SaveGame } from "../../core/save/saveTypes";
import { getTalentCatalog } from "../../talents/talentCatalog";
import {
  attunementLabel,
  effectLines,
  lockLine,
  nodeEffectLines,
  nodeTag,
  pactGateLines,
  pactRankLabel,
  pactTag,
  rankLabel,
} from "../../talents/talentText";
import {
  attunementOf,
  attunementThreshold,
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
  pointsSpent,
  resetTalents,
  romanNumeral,
  rowUnlocked,
  talentParents,
  talentRank,
  treePointsSpent,
} from "../../talents/talentLogic";
import {
  ATTUNEMENT_TIERS,
  type SaveTalents,
  type TalentCatalog,
  type TalentNodeState,
  type TalentPactDef,
  type TalentTreeDef,
} from "../../talents/talentTypes";
import { DG_THEME as SHARED_THEME, themeInt } from "../theme/dgTheme";
import { type UiFrameName, uiPartKey } from "../../content/uiParts";
import { uiIconFrame, type UiIconName } from "../icons/uiIcons";
import {
  addUiFrame,
  frameTouchButton,
  hasUiPart,
  skinRedCloseButton,
} from "../layout/uiFrame";
import { ensureTalentIcons, talentIconKey } from "../talentPanel/talentIcons";
import {
  layoutPactRing,
  layoutTalentBoard,
  TALENT_LAYOUT as L,
} from "../talentPanel/talentPanelLayout";
import { fitText } from "../gearPanel/dgPanelKit";
import { createTouchButton } from "../touch/touchButton";
import { addButtonTapTarget, type E2eTapTargets } from "./panelE2E";
import { rerenderTextsWhenFontReady, uiTextStyle } from "../layout/uiTextStyle";

type Button = ReturnType<typeof createTouchButton>;

type TalentTapRect = {
  x: number;
  y: number;
  w: number;
  h: number;
  onTap: () => void;
};

const DG = {
  abyss: themeInt("bgAbyss"),
  panel: themeInt("bgPanel"),
  raised: themeInt("bgRaised"),
  slot: themeInt("bgSlot"),
  selected: themeInt("bgSelected"),
  iron: themeInt("borderIron"),
  steel: themeInt("borderSteel"),
  gold: themeInt("accentGold"),
  goldBright: themeInt("accentGoldBright"),
  arcane: themeInt("schoolArcane"),
  buy: themeInt("buttonBuy"),
  neutral: themeInt("buttonNeutral"),
  text: SHARED_THEME.textPrimary,
  textSecondary: SHARED_THEME.textSecondary,
  textMuted: SHARED_THEME.textMuted,
  goldText: SHARED_THEME.accentGold,
  goldBrightText: SHARED_THEME.accentGoldBright,
  arcaneText: SHARED_THEME.schoolArcane,
} as const;

const PIXEL_FONT = DAMAGE_NUMBER_FONT_FAMILY;

/** Theme colours are ints; text styles want CSS. */
function cssColor(c: string | number): string {
  return typeof c === "number" ? `#${c.toString(16).padStart(6, "0")}` : c;
}
const DISABLED_ALPHA = 0.4;
const REGISTRY_TREE = "talentTreeId";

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
const TALENT_PANEL_ART_PREFIXES = ["talent_icon_", "uipart_", "ui_icons_"];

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
  private readonly boardBottom: number;
  private readonly headerPill: Phaser.GameObjects.Text;
  /** The vigil strip: remaining · spent · the tree's attunement tier. */
  private readonly stripLeft: Phaser.GameObjects.Text;
  private readonly stripMid: Phaser.GameObjects.Text;
  private readonly stripRight: Phaser.GameObjects.Text;
  private readonly statusText: Phaser.GameObjects.Text;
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
    if (isTalentPanelArtKey(key)) this.scheduleRefresh();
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
    playUiSfx(scene, "panelOpen");

    this.chrome = scene.add.graphics();
    this.frameLayer = scene.add.container(0, 0);
    this.barLayer = scene.add.container(0, 0);
    this.boardLayer = scene.add.container(0, 0);
    this.ringLayer = scene.add.container(0, 0);
    this.sheetLayer = scene.add.container(0, 0);
    this.navLayer = scene.add.container(0, 0);
    this.attuneLayer = scene.add.container(0, 0);
    this.root.add([
      this.chrome,
      this.frameLayer,
      this.barLayer,
      this.boardLayer,
      this.ringLayer,
      this.navLayer,
      this.sheetLayer,
      this.attuneLayer,
    ]);
    this.boardBottom = layoutTalentBoard(
      catalog,
      GAME.width,
      GAME.height,
    ).boardBottom;

    const midY = L.headerY + L.headerH / 2;
    // Same header card as the gear panels: emblem, Pixelify title, vigil pill,
    // red enamel close.
    this.text(L.pad + 56, midY, "Talents", 24, DG.text, true)
      .setOrigin(0, 0.5)
      .setFontStyle("bold");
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
    // No pixel override: the pill is a count (`8 LEFT`), and Pixelify's 2, 5
    // and 8 read alike. Letters still fall through to Pixelify from the stack.
    this.headerPill = this.text(420, midY, "", 13, DG.goldBrightText).setOrigin(
      0.5,
    );
    this.closeBtn = createTouchButton(
      scene,
      GAME.width - L.pad - 20,
      midY,
      "",
      () => this.destroy(),
      {
        width: 40,
        height: 40,
        depth: 501,
        fontSize: "20px",
        fillColor: DG.neutral,
        strokeColor: DG.steel,
        tapPadding: 6,
        activateOn: "pointerup",
      },
    );
    skinRedCloseButton(scene, this.closeBtn.container, 44);
    this.root.add(this.closeBtn.container);

    this.statusText = this.text(
      GAME.width / 2,
      L.actionLabelY,
      "",
      12,
      DG.goldBrightText,
      false,
      { align: "center" },
    ).setOrigin(0.5);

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
    this.selectedNodeId =
      firstTree.nodes.find((n) => n.station === 1)?.id ??
      firstTree.nodes[0]?.id ??
      "";
    this.selectedPactId = catalog.pacts[0]?.id ?? "";

    ensureTalentIcons(scene);
    scene.textures.on("addtexture", this.onTextureAdded);
    rerenderTextsWhenFontReady(
      `700 16px "${PIXEL_FONT}"`,
      () => (this.tornDown ? [] : this.pixelTexts),
      () => this.refresh(),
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
  ): Phaser.GameObjects.Text {
    const t = this.scene.add.text(
      x,
      y,
      value,
      uiTextStyle(this.scene, {
        fontSize: `${size}px`,
        color: cssColor(color),
        ...(pixel ? { fontFamily: PIXEL_FONT } : {}),
        ...extra,
      }),
    );
    if (pixel) this.pixelTexts.push(t);
    this.root.add(t);
    return t;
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
    this.taps.get(pressedTap)?.onTap();
  };

  private readonly onPointerCancel = (): void => {
    this.pressedTapId = null;
    this.pressedPointerId = null;
  };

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

    // Header emblem and vigil pill, matching `DgKit.header`.
    const midY = L.headerY + L.headerH / 2;
    if (hasUiPart(this.scene, "gp-oval")) {
      this.frameLayer.add(
        this.scene.add
          .image(L.pad + 30, midY, uiPartKey("gp-oval"))
          .setDisplaySize(40, 48),
      );
    }
    this.layerIcon(
      this.frameLayer,
      L.pad + 30,
      midY,
      "sparkles",
      18,
      DG.goldBright,
    );
    const pillW = 100;
    const pillH = L.headerH - 16;
    if (
      !this.frame(this.frameLayer, "dark", 370, L.headerY + 8, pillW, pillH)
    ) {
      g.fillStyle(DG.slot, 1).fillRoundedRect(
        370,
        L.headerY + 8,
        pillW,
        pillH,
        10,
      );
      g.lineStyle(1, DG.gold, 1).strokeRoundedRect(
        370,
        L.headerY + 8,
        pillW,
        pillH,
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
  ): Phaser.GameObjects.Text {
    const t = this.scene.add.text(
      x,
      y,
      value,
      uiTextStyle(this.scene, {
        fontSize: `${size}px`,
        color: cssColor(color),
        ...extra,
      }),
    );
    this.add(layer, t);
    return t;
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
    const frame = uiIconFrame(this.scene, icon as UiIconName, size);
    if (!frame) return null;
    const img = this.scene.add
      .image(x, y, frame.key, frame.frame)
      .setDisplaySize(size, size)
      .setTint(tint)
      .setAlpha(alpha);
    this.add(layer, img);
    return img;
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
      const w = step - L.chipGap;
      const x = L.pad + i * step;
      const selected = tree.id === this.selectedTreeId;
      const spent = treePointsSpent(talents, tree);
      if (
        !this.frame(
          this.barLayer,
          selected ? "ornate" : "dark",
          x,
          L.barY,
          w,
          L.barH,
        )
      ) {
        const g = this.scene.add.graphics();
        g.fillStyle(selected ? DG.selected : DG.slot, 1);
        g.fillRoundedRect(x, L.barY, w, L.barH, 10);
        g.lineStyle(selected ? 2 : 1, selected ? DG.goldBright : DG.iron, 1);
        g.strokeRoundedRect(x, L.barY, w, L.barH, 10);
        this.add(this.barLayer, g);
      }
      // Seven chips leave ~65px each: shrink the name and clip it to the chip.
      const compact = total > 4;
      const name = this.layerText(
        this.barLayer,
        x + 10,
        L.barY + 8,
        "",
        compact ? 11 : 14,
        selected ? DG.goldBrightText : DG.textSecondary,
        { fontFamily: PIXEL_FONT },
      );
      fitText(name, tree.name, w - 16);
      const tier = attunement.get(tree.id);
      this.layerText(
        this.barLayer,
        x + 10,
        L.barY + 26,
        tree.nodes.length === 0
          ? "SOON"
          : compact
            ? `${spent} · ${tier ? `${tier.tier}/${tier.maxTier}` : "0/3"}`
            : `${spent} PTS · ${tier ? `${tier.tier}/${tier.maxTier}` : "0/3"}`,
        compact ? 9 : 10,
        selected ? DG.goldText : DG.textMuted,
      );
      this.tap(
        `tree-${tree.id}`,
        x + w / 2,
        L.barY + L.barH / 2,
        w,
        L.barH,
        () => this.selectTree(tree.id),
      );
    });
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
    const lastOpen = Math.max(0, openStations.lastIndexOf(true));
    const bandX = L.pad + 6;
    const bandW = GAME.width - 2 * bandX;
    const bandTop = layout.stationCentersY[0]! - L.orbR - 14;
    const bandBottom = layout.stationCentersY[lastOpen]! + L.orbR + 14;
    const bandH = bandBottom - bandTop;
    const band = this.scene.add.graphics();
    band
      .fillStyle(DG.goldBright, 0.055)
      .fillRoundedRect(bandX, bandTop, bandW, bandH, 12)
      .lineStyle(1, DG.gold, 0.22)
      .strokeRoundedRect(bandX, bandTop, bandW, bandH, 12)
      // The leading edge: the station the next vigils open.
      .fillStyle(DG.gold, 0.45)
      .fillRect(bandX + 10, bandBottom - 3, bandW - 20, 2);
    this.add(this.boardLayer, band);

    // Connectors next: everything below draws over them.
    const links = this.scene.add.graphics();
    for (const c of layout.connectors) {
      if (!ids.has(c.childId) || !ids.has(c.parentId)) continue;
      const lit =
        talentRank(talents, c.parentId) > 0 &&
        talentRank(talents, c.childId) > 0;
      links.lineStyle(lit ? 2.5 : 1.5, lit ? DG.gold : DG.iron, lit ? 1 : 0.7);
      links.beginPath();
      links.moveTo(c.points[0]!.x, c.points[0]!.y);
      for (const p of c.points.slice(1)) links.lineTo(p.x, p.y);
      links.strokePath();
    }
    this.add(this.boardLayer, links);

    // Station numerals down the gutter; an open station gets a lit badge.
    layout.stationCentersY.forEach((y, i) => {
      const open = openStations[i]!;
      if (open) {
        // 26×22 badge, centred in the gutter on the numeral.
        const badge = this.scene.add.graphics();
        badge
          .fillStyle(DG.selected, 1)
          .fillRoundedRect(L.pad + 2, y - 11, 26, 22, 7)
          .lineStyle(1, DG.gold, 1)
          .strokeRoundedRect(L.pad + 2, y - 11, 26, 22, 7);
        this.add(this.boardLayer, badge);
      }
      this.layerText(
        this.boardLayer,
        L.pad + L.stationGutter / 2,
        y,
        romanNumeral(i + 1),
        12,
        open ? DG.goldBrightText : DG.textMuted,
        { fontFamily: PIXEL_FONT },
      ).setOrigin(0.5);
    });

    // A name may use the gap to its nearest neighbour in the same station row:
    // a five-wide row leaves about one column per name, so a longer name is
    // cut rather than run into the name beside it.
    const labelW = new Map<string, number>();
    for (const station of new Set(tree.nodes.map((n) => n.station))) {
      const row = tree.nodes
        .filter((n) => n.station === station)
        .map((n) => ({
          id: n.id,
          x: layout.nodes.find((l) => l.id === n.id)?.x,
        }))
        .filter((n): n is { id: string; x: number } => typeof n.x === "number")
        .sort((a, b) => a.x - b.x);
      row.forEach((node, i) => {
        const left = i > 0 ? node.x - row[i - 1]!.x : Number.POSITIVE_INFINITY;
        const right =
          i < row.length - 1
            ? row[i + 1]!.x - node.x
            : Number.POSITIVE_INFINITY;
        labelW.set(
          node.id,
          Math.max(56, Math.min(left, right, L.nodeStep) - 6),
        );
      });
    }

    for (const node of tree.nodes) {
      const slot = layout.nodes.find((n) => n.id === node.id);
      if (!slot) continue;
      const loc = { tree, node };
      const state = nodeState(this.catalog, talents, loc);
      const ring = STATE_RING[state];
      const selected = node.id === this.selectedNodeId;
      const g = this.scene.add.graphics();
      if (ring.glow) {
        g.fillStyle(DG.goldBright, 0.16).fillCircle(slot.x, slot.y, L.orbR + 7);
      }
      g.fillStyle(ring.fill, 1).fillCircle(slot.x, slot.y, L.orbR);
      g.lineStyle(ring.width, ring.stroke, 1);
      g.strokeCircle(slot.x, slot.y, L.orbR);
      if (selected) {
        g.lineStyle(2, DG.arcane, 1).strokeCircle(slot.x, slot.y, L.orbR + 7);
      }
      this.add(this.boardLayer, g);

      const dim =
        state === "rowLocked" ? 0.3 : state === "prereqLocked" ? 0.4 : 1;
      const iconKey = talentIconKey(node.icon);
      if (this.scene.textures.exists(iconKey)) {
        const img = this.scene.add
          .image(slot.x, slot.y - 3, iconKey)
          .setDisplaySize(26, 26)
          .setAlpha(dim);
        this.add(this.boardLayer, img);
      }
      const rank = talentRank(talents, node.id);
      const pillW = 32;
      g.fillStyle(state === "rowLocked" ? DG.slot : DG.abyss, 1);
      g.fillRoundedRect(slot.x - pillW / 2, slot.y + L.orbR - 9, pillW, 18, 8);
      g.lineStyle(1, state === "rowLocked" ? DG.iron : DG.gold, 1);
      g.strokeRoundedRect(
        slot.x - pillW / 2,
        slot.y + L.orbR - 9,
        pillW,
        18,
        8,
      );
      this.layerText(
        this.boardLayer,
        slot.x,
        slot.y + L.orbR,
        `${rank}/${node.maxRank}`,
        11,
        state === "maxed" ? DG.goldBrightText : DG.text,
        // The UI stack puts digits in DG Digits: Pixelify's 2, 5 and 8 read
        // alike at pill size, and this pill is how many points a node holds.
        { align: "center" },
      ).setOrigin(0.5);
      const label = this.layerText(
        this.boardLayer,
        slot.x,
        slot.y + L.orbR + 16,
        node.name,
        11,
        state === "available"
          ? DG.goldBrightText
          : state === "rowLocked"
            ? DG.textMuted
            : DG.textSecondary,
        { align: "center", fontFamily: PIXEL_FONT },
      ).setOrigin(0.5, 0);
      // One line, cut to a column's width: a full station row can put two long
      // names side by side, and shorter names keep both readable.
      fitText(label, node.name, labelW.get(node.id) ?? L.nodeStep);
      // Keep the name inside the board even on the outermost columns.
      const half = Math.max((label.width || 0) / 2, 28);
      label.x = Math.min(
        Math.max(slot.x, L.pad + half),
        GAME.width - L.pad - half,
      );

      this.tap(`node-${node.id}`, slot.x, slot.y + 8, 76, 96, () =>
        this.selectNode(node.id),
      );
    }
  }

  private buildPacts(talents: SaveTalents): void {
    this.clearLayer(this.boardLayer);
    this.clearLayer(this.ringLayer);
    const ring = layoutPactRing(this.catalog, GAME.width, L.navY);
    const g = this.scene.add.graphics();
    this.add(this.ringLayer, g);
    const byId = new Map(this.catalog.pacts.map((p) => [p.id, p]));
    for (const chord of ring.chords) {
      const pact = byId.get(chord.pactId);
      if (!pact) continue;
      const rank = pactRank(this.catalog, talents, pact);
      const bright =
        treePointsSpent(
          talents,
          this.catalog.trees.find((t) => t.id === pact.trees[0])!,
        ) > 0 ||
        treePointsSpent(
          talents,
          this.catalog.trees.find((t) => t.id === pact.trees[1])!,
        ) > 0;
      const stroke = rank > 0 ? DG.gold : bright ? DG.steel : DG.iron;
      const width = rank > 0 ? 2.5 : bright ? 1.5 : 1;
      g.lineStyle(width, stroke, rank > 0 ? 1 : bright ? 0.9 : 0.5);
      g.lineBetween(chord.from.x, chord.from.y, chord.to.x, chord.to.y);
      // Gem: the pact's tap target.
      const earned = rank > 0;
      const selected = pact.id === this.selectedPactId;
      g.fillStyle(earned ? DG.selected : DG.slot, 1);
      g.fillCircle(chord.gem.x, chord.gem.y, L.gemR);
      g.lineStyle(
        selected ? 3 : 1.5,
        selected ? DG.arcane : earned ? DG.goldBright : DG.steel,
        1,
      );
      g.strokeCircle(chord.gem.x, chord.gem.y, L.gemR);
      const icon = this.layerIcon(
        this.ringLayer,
        chord.gem.x,
        chord.gem.y,
        pact.icon,
        14,
        earned ? DG.goldBright : DG.steel,
        earned ? 1 : 0.65,
      );
      void icon;
      const gemSide = (L.gemR + 8) * 2;
      this.tap(
        `pact-${pact.id}`,
        chord.gem.x,
        chord.gem.y,
        gemSide,
        gemSide,
        () => this.selectPact(pact.id),
      );
    }

    const attunement = new Map(
      attunementOf(this.catalog, talents).map((a) => [a.treeId, a]),
    );
    for (const point of ring.trees) {
      const tree = this.catalog.trees.find((t) => t.id === point.treeId);
      if (!tree) continue;
      const spent = treePointsSpent(talents, tree);
      const tier = attunement.get(tree.id)?.tier ?? 0;
      const dd = this.scene.add.graphics();
      dd.fillStyle(spent > 0 ? DG.selected : DG.slot, 1);
      dd.fillCircle(point.x, point.y, L.treeDotR);
      dd.lineStyle(2, spent > 0 ? DG.gold : DG.iron, 1);
      dd.strokeCircle(point.x, point.y, L.treeDotR);
      this.add(this.ringLayer, dd);
      this.layerIcon(
        this.ringLayer,
        point.x,
        point.y,
        tree.icon,
        18,
        spent > 0 ? DG.goldBright : DG.steel,
        spent > 0 ? 1 : 0.6,
      );
      this.layerText(
        this.ringLayer,
        point.x,
        point.y + L.treeDotR + 6,
        tree.name,
        11,
        spent > 0 ? DG.text : DG.textMuted,
        { align: "center", fontFamily: PIXEL_FONT },
      ).setOrigin(0.5, 0);
      this.layerText(
        this.ringLayer,
        point.x,
        point.y + L.treeDotR + 22,
        `${spent} PTS · ${tier}/3`,
        9,
        DG.textMuted,
        { align: "center" },
      ).setOrigin(0.5, 0);
      const dotSide = (L.treeDotR + 6) * 2;
      this.tap(`dot-${tree.id}`, point.x, point.y, dotSide, dotSide, () => {
        this.selectedTreeId = tree.id;
        this.view = "tree";
        this.selectedNodeId =
          tree.nodes.find((n) => n.station === 1)?.id ?? tree.nodes[0]!.id;
        this.refresh();
      });
    }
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
      },
    ).setFontStyle("bold");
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
      { fontFamily: PIXEL_FONT },
    ).setFontStyle("bold");
    let y = top + 52;
    const lines = nodeEffectLines(loc);
    for (const line of lines.slice(0, 3)) {
      this.layerText(this.sheetLayer, left, y, line, 12, DG.text);
      y += 18;
    }
    if (lines.length === 0) {
      this.layerText(
        this.sheetLayer,
        left,
        y,
        loc.node.description,
        12,
        DG.textSecondary,
        {
          wordWrap: { width: right - left },
        },
      );
      y += 18;
    }
    const lock = lockLine(this.catalog, talents, loc);
    if (lock) {
      this.layerText(this.sheetLayer, left, y + 6, lock, 11, DG.goldText);
      y += 24;
    }
    // Attunement lives in the box below the card, so the card only says what
    // still blocks this node.
    this.layerText(
      this.sheetLayer,
      left,
      y + 6,
      loc.node.description,
      11,
      DG.textSecondary,
      { wordWrap: { width: right - left } },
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
    const tree = this.tree();
    // The bar runs to the last tier, so a full bar means fully attuned; vigils
    // past tier III earn nothing more.
    const fullTier = Math.max(
      1,
      attunementThreshold(this.catalog, ATTUNEMENT_TIERS),
    );
    const spent = treePointsSpent(talents, tree);
    const tier = attunementTier(this.catalog, talents, tree);
    const left = L.pad + 12;
    // The `btn` frame carries an ornament column inside its right border: keep
    // right-aligned numbers clear of it instead of reading as clipped.
    const right = GAME.width - L.pad - 26;
    const top = L.attuneY;

    this.layerIcon(
      this.attuneLayer,
      left + 8,
      top + 16,
      "sparkles",
      14,
      DG.goldBright,
    );
    this.layerText(
      this.attuneLayer,
      left + 22,
      top + 16,
      "Attunement",
      13,
      DG.text,
      { fontFamily: PIXEL_FONT },
    ).setOrigin(0, 0.5);
    this.layerText(
      this.attuneLayer,
      right,
      top + 16,
      `${Math.min(spent, fullTier)} / ${fullTier} VIGILS`,
      10,
      DG.goldText,
      { align: "right" },
    ).setOrigin(1, 0.5);

    // The bar spans nothing to tier III; each earlier tier gets a notch.
    const barY = top + 28;
    const barH = 8;
    const barW = right - left;
    const bar = this.scene.add.graphics();
    bar.fillStyle(DG.slot, 1).fillRoundedRect(left, barY, barW, barH, 4);
    const fillW = barW * Math.min(1, spent / fullTier);
    if (fillW >= barH) {
      bar.fillStyle(DG.gold, 1).fillRoundedRect(left, barY, fillW, barH, 4);
    }
    for (let t = 1; t < ATTUNEMENT_TIERS; t++) {
      const x = left + barW * (attunementThreshold(this.catalog, t) / fullTier);
      bar.lineStyle(1, DG.abyss, 1).lineBetween(x, barY, x, barY + barH);
    }
    bar.lineStyle(1, DG.iron, 1).strokeRoundedRect(left, barY, barW, barH, 4);
    this.add(this.attuneLayer, bar);

    const colGap = 14;
    const colW = (right - left - 2 * colGap) / ATTUNEMENT_TIERS;
    for (let t = 1; t <= ATTUNEMENT_TIERS; t++) {
      const earned = tier >= t;
      const next = tier + 1 === t;
      const need = attunementThreshold(this.catalog, t);
      const x = left + (t - 1) * (colW + colGap) + colW / 2;
      const chevron = this.scene.add.graphics();
      chevron.fillStyle(earned ? DG.gold : next ? DG.goldBright : DG.steel, 1);
      chevron.fillTriangle(x - 8, top + 48, x + 8, top + 48, x, top + 57);
      this.add(this.attuneLayer, chevron);
      this.layerText(
        this.attuneLayer,
        x,
        top + 63,
        `${romanNumeral(t)} · ${need} ${need === 1 ? "VIGIL" : "VIGILS"}`,
        10,
        earned ? DG.goldText : next ? DG.goldBrightText : DG.textMuted,
        { align: "center" },
      ).setOrigin(0.5, 0);
      const bonus = effectLines(
        tree.attunement[t - 1] ?? { modifiers: [], procs: [] },
      ).join(" · ");
      if (bonus) {
        this.layerText(
          this.attuneLayer,
          x,
          top + 82,
          bonus,
          11,
          earned ? SHARED_THEME.statePositive : next ? DG.text : DG.textMuted,
          { align: "center", wordWrap: { width: colW - 6 }, lineSpacing: 2 },
        ).setOrigin(0.5, 0);
      }
    }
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
    }).setFontStyle("bold");
    const lines = pactGateLines(this.catalog, talents, pact);
    const rank = pactRank(this.catalog, talents, pact);
    lines.forEach((line, i) => {
      this.layerText(
        this.sheetLayer,
        left,
        top + 52 + i * 16,
        line,
        10,
        i < rank ? SHARED_THEME.statePositive : DG.textMuted,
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
    effects.slice(0, 3).forEach((line, i) => {
      this.layerText(
        this.sheetLayer,
        left,
        top + 108 + i * 16,
        line,
        12,
        DG.text,
      );
    });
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

  private selectTree(id: string): void {
    this.selectedTreeId = id;
    this.scene.registry.set(REGISTRY_TREE, id);
    const tree = this.catalog.trees.find((t) => t.id === id);
    const first = tree?.nodes.find((n) => n.station === 1) ?? tree?.nodes[0];
    // A stub tree clears the selection so the card can say it is in progress.
    this.selectedNodeId = first?.id ?? "";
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
    this.refresh();
  }

  private reset(): void {
    const save = this.getSave();
    if (!canResetTalents(save.talents)) {
      this.statusText.setText("Nothing to reset");
      return;
    }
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

  private refresh(): void {
    if (this.tornDown) return;
    const talents = this.talents();
    const free = pointsAvailable(
      talents,
      debugEconomyPolicy(this.scene.registry),
    );
    const infinite = free > 1_000_000;
    this.headerPill.setText(`✦ ${infinite ? "∞" : free} LEFT`);
    // Vigil strip: what is left, what is spent, and this tree's tier.
    this.stripLeft.setText(
      `${infinite ? "∞" : free} ${free === 1 ? "VIGIL" : "VIGILS"} REMAINING`,
    );
    this.stripMid.setText(`${pointsSpent(talents)} SPENT`);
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

  destroy(): void {
    if (this.tornDown) return;
    this.tornDown = true;
    playUiSfx(this.scene, "panelClose");
    this.scene.input.off("pointerdown", this.onPointerDown);
    this.scene.input.off("pointerup", this.onPointerUp);
    this.scene.input.off("pointercancel", this.onPointerCancel);
    this.scene.textures.off("addtexture", this.onTextureAdded);
    this.modal.close();
    this.onDismiss?.();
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
