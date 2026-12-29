import type Phaser from "phaser";
import { DEFENSE_SPELL_BAR } from "../../config/spellBar";
import { GAME } from "../../config/game";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import {
  bottomHudStripLayout,
  defenseTopChromeHeight,
} from "./defenseHudLayout";
import type { SafeInsets } from "../layout/screenLayoutCore";
import { UI_FRAMES } from "../../content/uiParts";

/** Visual sizes at the 540×1200 design canvas; scaled by the layout factor. */
export const ADVENTURE_HUD_METRICS = {
  attackRadius: scaleUiX(36),
  toggleWidth: scaleUiX(42),
  autoWidth: scaleUiX(36) * 2,
  autoHeight: scaleUiX(33),
  fleeWidth: scaleUiX(36) * 2,
  fleeHeight: scaleUiX(33),
  toggleHeight: scaleUiY(30),
  consumableWidth: scaleUiX(34),
  consumableHeight: scaleUiY(43),
  consumableGap: scaleUiX(16),
  activeWidth: scaleUiX(88),
  activeHeight: scaleUiX(36),
  pauseWidth: scaleUiX(58),
} as const;

const EDGE_X = scaleUiX(6);
const EDGE_Y = scaleUiY(6);
const CLUSTER_INSET = 11;
const CLUSTER_GAP = 6;
const ITEM_GAP = scaleUiX(4);
const ROW_GAP = scaleUiY(6);
const ACTION_GAP = scaleUiY(8);
const TOP_MARGIN = scaleUiY(6);
const MIN_SCALE = 0.05;

export type AdventureHudBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};

export type AdventureHudLayout = {
  /** Uniform visual scale applied to every Adventure combat control. */
  scale: number;
  /** Bottom HUD panel, including its border; the center and outer size. */
  panel: AdventureHudBox;
  attack: { x: number; y: number; radius: number };
  auto: AdventureHudBox;
  flee: AdventureHudBox;
  pause: AdventureHudBox;
  potion: AdventureHudBox;
  bomb: AdventureHudBox;
  actives: AdventureHudBox[];
  spell: {
    scale: number;
    size: number;
    gap: number;
    rowGap: number;
    centers: Array<{ x: number; y: number }>;
  };
};

function rectAt(
  x: number,
  y: number,
  width: number,
  height: number,
): AdventureHudBox {
  return { x, y, width, height };
}

/**
 * Responsive Adventure combat HUD layout. Every control scales down together
 * on narrow/shallow screens and safe-area insets, so Attack, Auto, Flee,
 * consumables, active abilities and the spell grid never overlap or leave the
 * safe screen. The spell grid stays 4×2 and the action row above the bottom
 * strip packs actives to the right of potion/bomb, wrapping upward if needed.
 */
export function adventureHudLayout(
  scene: Phaser.Scene,
  safe: SafeInsets,
  activeAbilityCount: number,
): AdventureHudLayout {
  const { width, height } = scene.scale;
  const left = safe.left;
  const right = width - safe.right;
  const bottom = height - safe.bottom;
  const usableWidth = Math.max(1, right - left);
  const strip = bottomHudStripLayout(scene, safe);
  const topBandBottom = defenseTopChromeHeight(safe.top);
  const rowSpace = Math.max(0, strip.stripTop - topBandBottom);
  const verticalBase =
    ADVENTURE_HUD_METRICS.consumableHeight + ACTION_GAP + TOP_MARGIN;
  const scale = Math.max(
    MIN_SCALE,
    Math.min(1, usableWidth / GAME.width, rowSpace / verticalBase),
  );

  const edgeX = EDGE_X * scale;
  const edgeY = EDGE_Y * scale;
  const gapX = ITEM_GAP * scale;
  const rowGap = ROW_GAP * scale;

  const attackRadius = ADVENTURE_HUD_METRICS.attackRadius * scale;
  const clusterInset = CLUSTER_INSET * scale;
  const clusterGap = CLUSTER_GAP * scale;
  const attack = {
    x: right - clusterInset - attackRadius,
    y: bottom - clusterInset - attackRadius,
    radius: attackRadius,
  };

  const toggleHeight = ADVENTURE_HUD_METRICS.toggleHeight * scale;
  const autoHeight = ADVENTURE_HUD_METRICS.autoHeight * scale;
  const toggleY = attack.y - attackRadius - clusterGap - autoHeight / 2;
  // Stack away from Attack: Auto directly above it, Flee furthest away.
  const auto = rectAt(
    attack.x,
    toggleY,
    ADVENTURE_HUD_METRICS.autoWidth * scale,
    autoHeight,
  );
  const fleeWidth = ADVENTURE_HUD_METRICS.fleeWidth * scale;
  const fleeHeight = ADVENTURE_HUD_METRICS.fleeHeight * scale;
  const autoCrest = UI_FRAMES.btnGreen.extendTop * scale;
  const flee = rectAt(
    attack.x,
    auto.y - autoHeight / 2 - autoCrest - clusterGap - fleeHeight / 2,
    fleeWidth,
    fleeHeight,
  );
  // Extend only the Adventure panel so the whole combat column is inside it.
  const panelTop = Math.floor(
    Math.min(strip.stripTop, flee.y - flee.height / 2 - clusterInset),
  );
  const panel = rectAt(
    width / 2,
    (panelTop + height) / 2,
    width,
    height - panelTop,
  );
  const pauseWidth = ADVENTURE_HUD_METRICS.pauseWidth * scale;
  const pause = rectAt(
    left + edgeX + pauseWidth / 2,
    safe.top + 40 * scale,
    pauseWidth,
    toggleHeight,
  );

  const slotSize = DEFENSE_SPELL_BAR.slotSizePx * scale;
  const slotGap = DEFENSE_SPELL_BAR.slotGapPx * scale;
  const slotRowGap = DEFENSE_SPELL_BAR.rowGapPx * scale;
  const cols = DEFENSE_SPELL_BAR.columnCount;
  const rows = DEFENSE_SPELL_BAR.rowCount;
  const gridHeight = rows * slotSize + (rows - 1) * slotRowGap;
  const gridLeft = left + edgeX;
  const gridTop = bottom - edgeY - gridHeight;
  const centers: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < DEFENSE_SPELL_BAR.slotCount; i++) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    centers.push({
      x: gridLeft + slotSize / 2 + col * (slotSize + slotGap),
      y: gridTop + slotSize / 2 + row * (slotSize + slotRowGap),
    });
  }

  const potionWidth = ADVENTURE_HUD_METRICS.consumableWidth * scale;
  const potionHeight = ADVENTURE_HUD_METRICS.consumableHeight * scale;
  const activeWidth = ADVENTURE_HUD_METRICS.activeWidth * scale;
  const activeHeight = ADVENTURE_HUD_METRICS.activeHeight * scale;
  const actionHeight = Math.max(potionHeight, activeHeight);
  // Keep the consumable and active-ability row above the bordered HUD panel.
  const actionY = panelTop - CLUSTER_GAP * scale - actionHeight / 2;
  const potion = rectAt(
    left + edgeX + potionWidth / 2,
    actionY,
    potionWidth,
    potionHeight,
  );
  const bomb = rectAt(
    potion.x +
      (ADVENTURE_HUD_METRICS.consumableWidth +
        ADVENTURE_HUD_METRICS.consumableGap) *
        scale,
    actionY,
    potionWidth,
    potionHeight,
  );

  const actives: AdventureHudBox[] = [];
  const activeStartX = bomb.x + bomb.width / 2 + gapX;
  const activeRight = right - edgeX;
  let activeRow = 0;
  let activeLeft = activeStartX;
  for (let i = 0; i < activeAbilityCount; i++) {
    if (activeLeft > activeStartX && activeLeft + activeWidth > activeRight) {
      activeRow += 1;
      activeLeft = activeStartX;
    }
    actives.push(
      rectAt(
        activeLeft + activeWidth / 2,
        actionY - activeRow * (actionHeight + rowGap),
        activeWidth,
        activeHeight,
      ),
    );
    activeLeft += activeWidth + gapX;
  }

  return {
    scale,
    panel,
    attack,
    auto,
    flee,
    pause,
    potion,
    bomb,
    actives,
    spell: {
      scale,
      size: slotSize,
      gap: slotGap,
      rowGap: slotRowGap,
      centers,
    },
  };
}
