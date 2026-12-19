import Phaser from "phaser";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
import type {
  BuffCategory,
  BuffIcon,
  BuffTile,
} from "../../talents/buffDefinitions";
import { talentIconFrame } from "../talentPanel/talentIcons";
import { uiTextStyle } from "../layout/uiTextStyle";
import {
  createTalentBuffTooltip,
  type BuffTooltipAnchor,
  type BuffTooltipInfo,
} from "./talentBuffTooltip";
import type { BuffTooltipDetailSegment } from "./buffTooltipDetailLayout";

/**
 * Talent buffs over the play area's top-left corner: one icon per live buff on
 * a black rounded tile, the current stacks in the corner and the whole seconds
 * left underneath as a bare number. Tiles fill the first row and start a new
 * row below it instead of hiding buffs behind an overflow tile. The state lives
 * in `talents/talentCombat.ts`; this module only draws what it is handed, so
 * the geometry and the text format are unit-testable.
 */
export type TalentBuffIcon = BuffIcon;

/** One tile on the strip: shared buff fields plus optional coloured detail. */
export type TalentBuffEntry = BuffTile & {
  /** When set, expanded detail uses coloured runs (values take `detailValueColor`). */
  detailSegments?: readonly BuffTooltipDetailSegment[];
  detailValueColor?: string;
};

/** Where the play area starts, in logical px. */
export type TalentBuffBarBounds = {
  left: number;
  top: number;
};

export type TalentBuffBarLayout = TalentBuffBarBounds & {
  tile: number;
  gap: number;
  maxCells: number;
  /** Vertical gap between two rows of tiles. */
  rowGap: number;
  /** Distance from one row's top to the next row's top. */
  rowStride: number;
  /** Tile plus the duration line under it. */
  height: number;
};

/**
 * The strip is authored in the 390-wide design space the rest of the HUD uses
 * and scaled with it, so a change to the layout baseline moves the tiles and
 * their type together instead of leaving the strip at a fixed pixel size.
 */
export const BUFF_TILE_PX = scaleUiX(24);
/** Corner radius of the icon art: a rounded clip, not a plate. */
const BUFF_TILE_RADIUS = scaleUiX(4);
export const BUFF_TILE_GAP = scaleUiX(6);
const MAX_CELLS = 8;
/** Space between the tile's bottom edge and the duration number. */
const DURATION_GAP = scaleUiY(2);
/** Space between one row's duration line and the next row's tile. */
const ROW_GAP = scaleUiY(4);
/** Inset of the stack number from the tile's bottom-right corner. */
const STACK_INSET = scaleUiX(1);
const STACK_FONT_PX = scaleUiX(7);
const DURATION_FONT_PX = scaleUiX(12);
const STACK_COLOR = "#f2c96b";
const DURATION_COLOR = "#faf3e4";
const DURATION_STROKE = "#1c1714";
/** Near-black rounded backing baked behind every buff icon. */
const BUFF_TILE_FILL = "#0c0a09";
/** Forgiveness around the strip's tap band, so a near miss is not "elsewhere". */
const STRIP_SLOP = scaleUiX(3);
/** How long a flagged buff pulses before it lapses. */
const PULSE_WINDOW_MS = 3000;
const PULSE_DURATION_SHARE = 0.25;
const PULSE_MIN_WINDOW_MS = 500;
const PULSE_ALPHA = 0.35;
const PULSE_TWEEN_MS = 280;
/** Harmful tiles carry a red edge; enemy afflictions a violet one. */
const CATEGORY_EDGE: Partial<Record<BuffCategory, number>> = {
  debuff: 0xe05a4a,
  affliction: 0xb894ff,
};
const CATEGORY_EDGE_WIDTH = scaleUiX(1);
/** A thin ring outside the tile drains as the buff's window runs out. */
const RING_WIDTH = scaleUiX(1.5);
const RING_PAD = scaleUiX(2);
const RING_TRACK_COLOR = 0x3a3029;
const RING_COLOR = 0xf2c96b;

export function talentBuffBarLayout(
  bounds: TalentBuffBarBounds,
): TalentBuffBarLayout {
  const height = BUFF_TILE_PX + DURATION_GAP + DURATION_FONT_PX;
  return {
    ...bounds,
    tile: BUFF_TILE_PX,
    gap: BUFF_TILE_GAP,
    maxCells: MAX_CELLS,
    rowGap: ROW_GAP,
    rowStride: height + ROW_GAP,
    height,
  };
}

/**
 * Persistent buffs sort left; the timed ones follow soonest-first, so the buff
 * about to drop is always the one being watched.
 *
 * Urgency is read in half-second buckets rather than raw milliseconds: a buff
 * 40 ms more urgent than its neighbour gains nothing from swapping places
 * every frame, and a tile that moves out from under a finger is a missed tap.
 */
const URGENCY_BUCKET_MS = 500;

function urgency(entry: TalentBuffEntry): number {
  if (entry.remainingMs === undefined) return -1;
  return Math.floor(Math.max(0, entry.remainingMs) / URGENCY_BUCKET_MS);
}

function buffPriority(entry: TalentBuffEntry): number {
  return entry.priority ?? 0;
}

export function sortedBuffEntries(
  entries: readonly TalentBuffEntry[],
): TalentBuffEntry[] {
  return entries
    .slice()
    .sort(
      (a, b) => buffPriority(b) - buffPriority(a) || urgency(a) - urgency(b),
    );
}

/** Whole seconds left, rounded up so a live buff never reads as zero. */
export function buffSeconds(remainingMs?: number): number | undefined {
  if (remainingMs === undefined) return undefined;
  if (!(remainingMs > 0)) return 0;
  return Math.ceil(remainingMs / 1000);
}

/** A stack or hit count as written: whole numbers bare, halves as 1.5. */
function countText(count: number): string {
  return Number.isInteger(count) ? `${count}` : count.toFixed(1);
}

/** The stacks (or hits) right now, never a fraction of the maximum. */
export function buffStackText(entry: TalentBuffEntry): string {
  const count = entry.counter ? entry.counter.current : entry.stacks;
  if (count === undefined || !(count > 0)) return "";
  return countText(count);
}

/** The seconds left as a bare number: "4", never "4s". */
export function buffDurationText(entry: TalentBuffEntry): string {
  const seconds = buffSeconds(entry.remainingMs);
  return seconds !== undefined && seconds > 0 ? `${seconds}` : "";
}

/**
 * The buff's live numbers for the plate's name row. "3/8 · 4s" is the answer a
 * tap is asking for — how full the counter is, and how long it has left.
 */
export function buffStatusText(entry: TalentBuffEntry): string {
  const parts: string[] = [];
  const count = entry.counter ? entry.counter.current : entry.stacks;
  const max = entry.counter ? entry.counter.max : entry.stacksMax;
  if (count !== undefined && count > 0) {
    parts.push(
      max !== undefined ? `${countText(count)}/${max}` : countText(count),
    );
  }
  const seconds = buffDurationText(entry);
  if (seconds) parts.push(`${seconds}s`);
  return parts.join(" · ");
}

/**
 * How much is still missing from the cap, for the expanded tooltip:
 * "5 stacks to cap", "3 hits to cap", or "at cap".
 */
export function buffCapText(entry: TalentBuffEntry): string {
  const count = entry.counter ? entry.counter.current : entry.stacks;
  const max = entry.counter ? entry.counter.max : entry.stacksMax;
  if (count === undefined || max === undefined || !(max > 0)) return "";
  if (count >= max) return "at cap";
  const left = Math.round((max - count) * 10) / 10;
  const unit = entry.counter ? "hit" : (entry.unit ?? "stack");
  return `${countText(left)} ${unit}${left === 1 ? "" : "s"} to cap`;
}

/** How long before the end a flagged buff starts to pulse. */
function pulseWindowMs(durationMs?: number): number {
  if (durationMs === undefined || !(durationMs > 0)) return PULSE_WINDOW_MS;
  return Math.min(
    PULSE_WINDOW_MS,
    Math.max(PULSE_MIN_WINDOW_MS, durationMs * PULSE_DURATION_SHARE),
  );
}

/** True when a flagged buff is in its last seconds and should pulse. */
export function buffEndingSoon(entry: TalentBuffEntry): boolean {
  if (!entry.pulse || entry.remainingMs === undefined) return false;
  if (!(entry.remainingMs > 0)) return false;
  return entry.remainingMs <= pulseWindowMs(entry.durationMs);
}

/** Cache key prefix for the rounded copies baked from the source art. */
const ROUNDED_PREFIX = "buff_round_";

/** Texture key (+ optional frame) the buff bar draws for one entry icon. */
export function talentBuffIconArt(
  scene: Phaser.Scene,
  icon: BuffIcon,
): { key: string; frame?: string } | null {
  if (icon.sheet === "spell") {
    return scene.textures.exists(icon.key) ? { key: icon.key } : null;
  }
  return talentIconFrame(scene, icon.name);
}

/**
 * A rounded-corner copy of one icon frame, baked once into a canvas texture.
 * Clipping at draw time needs a mask filter per tile (and the defence UI
 * camera does not render that mask); a baked copy keeps the tile a plain image
 * with no per-frame cost. Returns the source key (and its frame) when the art
 * or the canvas API is unavailable, e.g. under the test fakes.
 */
export function bakeTalentBuffRoundedIcon(
  scene: Phaser.Scene,
  icon: BuffIcon,
): void {
  const art = talentBuffIconArt(scene, icon);
  if (!art) return;
  roundedIconTexture(scene, art.key, art.frame);
}

/**
 * Bake rounded buff tiles across frames so the first live buff does not hitch
 * combat. Stops early if `stop` is called (same pattern as shader prewarm).
 */
export function prewarmTalentBuffIcons(
  scene: Phaser.Scene,
  icons: readonly BuffIcon[],
): () => void {
  let next = 0;
  const stop = () => scene.events.off("postrender", step);
  function step(): void {
    if (next >= icons.length) {
      stop();
      return;
    }
    bakeTalentBuffRoundedIcon(scene, icons[next]!);
    next++;
  }
  if (icons.length > 0) scene.events.on("postrender", step);
  return stop;
}

function roundedIconTexture(
  scene: Phaser.Scene,
  key: string,
  frame?: string,
): { key: string; frame?: string | undefined } {
  const cell = frame
    ? scene.textures.get(key)?.get?.(frame)
    : scene.textures.get(key)?.get?.();
  const image = cell?.source?.image;
  const size = cell?.width ?? 0;
  if (!image || size <= 0) return { key, frame };
  const cached = `${ROUNDED_PREFIX}${key}:${frame ?? "__BASE"}`;
  if (scene.textures.exists(cached)) return { key: cached };
  if (typeof document === "undefined" || !scene.textures.addCanvas) {
    return { key, frame };
  }
  try {
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return { key, frame };
    // Same share of the tile as the 6 px radius at 33 px on screen.
    const r = Math.max(1, Math.round((BUFF_TILE_RADIUS / BUFF_TILE_PX) * size));
    ctx.beginPath();
    ctx.moveTo(r, 0);
    ctx.lineTo(size - r, 0);
    ctx.quadraticCurveTo(size, 0, size, r);
    ctx.lineTo(size, size - r);
    ctx.quadraticCurveTo(size, size, size - r, size);
    ctx.lineTo(r, size);
    ctx.quadraticCurveTo(0, size, 0, size - r);
    ctx.lineTo(0, r);
    ctx.quadraticCurveTo(0, 0, r, 0);
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = BUFF_TILE_FILL;
    ctx.fill();
    ctx.drawImage(
      image,
      cell.cutX ?? 0,
      cell.cutY ?? 0,
      size,
      size,
      0,
      0,
      size,
      size,
    );
    const texture = scene.textures.addCanvas(cached, canvas);
    if (!texture) return { key, frame };
    texture.setFilter?.(Phaser.Textures.FilterMode.LINEAR);
    return { key: cached };
  } catch {
    return { key, frame };
  }
}

type Cell = {
  /** Created on the first frame its art is loaded, then reused. */
  icon: Phaser.GameObjects.Image | null;
  /** Art last drawn, so a texture that lands late still repaints. */
  art: string;
  /** Letter stand-in until the art is loaded. */
  glyph: Phaser.GameObjects.Text;
  stack: Phaser.GameObjects.Text;
  duration: Phaser.GameObjects.Text;
  /** Category edge and remaining-time ring, redrawn as the clock moves. */
  fx: Phaser.GameObjects.Graphics;
  /** Object whose alpha the ending-soon pulse tweens, or null. */
  pulseTarget: Phaser.GameObjects.GameObject | null;
};

export type TalentBuffBar = {
  roots: Phaser.GameObjects.GameObject[];
  layout: TalentBuffBarLayout;
  update: (entries: readonly TalentBuffEntry[]) => void;
  setVisible: (visible: boolean) => void;
};

/**
 * `registerUi` must be applied to every object, including the icon created later
 * when its texture lands: objects made outside the HUD build are adopted by the
 * defense world layer, where the UI camera does not draw them.
 */
export function createTalentBuffBar(
  scene: Phaser.Scene,
  bounds: () => TalentBuffBarBounds,
  depth = 200,
  registerUi?: (go: Phaser.GameObjects.GameObject) => void,
): TalentBuffBar {
  const L = talentBuffBarLayout(bounds());
  const roots: Phaser.GameObjects.GameObject[] = [];
  const keep = <T extends Phaser.GameObjects.GameObject>(go: T): T => {
    (
      go as unknown as Phaser.GameObjects.Components.ScrollFactor
    ).setScrollFactor?.(0);
    (go as unknown as Phaser.GameObjects.Components.Depth).setDepth?.(depth);
    registerUi?.(go);
    roots.push(go);
    return go;
  };

  // The icon is created after these texts, so it would sit on top of them at
  // the same depth: lift the edge and labels above it so the stacks stay
  // readable over the art.
  const fxDepth = depth + 1;
  const textDepth = depth + 2;
  const makeCell = (): Cell => {
    const fx = keep(scene.add.graphics()).setDepth(fxDepth);
    const glyph = keep(
      scene.add
        .text(
          0,
          0,
          "",
          uiTextStyle(scene, {
            fontSize: `${scaleUiX(9)}px`,
            color: DURATION_COLOR,
          }),
        )
        .setOrigin(0.5),
    ).setDepth(textDepth);
    const stack = keep(
      scene.add
        .text(
          0,
          0,
          "",
          uiTextStyle(scene, {
            fontSize: `${STACK_FONT_PX}px`,
            color: STACK_COLOR,
            fontStyle: "bold",
            // A gold count over a white silhouette needs its own edge.
            stroke: DURATION_STROKE,
            strokeThickness: 2,
          }),
        )
        .setOrigin(1, 1),
    ).setDepth(textDepth);
    const duration = keep(
      scene.add
        .text(
          0,
          0,
          "",
          uiTextStyle(scene, {
            fontSize: `${DURATION_FONT_PX}px`,
            color: DURATION_COLOR,
            fontStyle: "bold",
            stroke: DURATION_STROKE,
            strokeThickness: 2,
          }),
        )
        .setOrigin(0.5, 0),
    ).setDepth(textDepth);
    return {
      icon: null,
      art: "",
      glyph,
      stack,
      duration,
      fx,
      pulseTarget: null,
    };
  };

  const cells: Cell[] = Array.from({ length: L.maxCells }, makeCell);
  let visibleEntries: readonly TalentBuffEntry[] = [];
  let shown = true;
  let lastKey = "";

  const tileLeft = (i: number): number =>
    L.left + (i % L.maxCells) * (L.tile + L.gap);
  const rowTop = (i: number): number =>
    L.top + Math.floor(i / L.maxCells) * L.rowStride;
  const tooltipInfo = (entry: TalentBuffEntry): BuffTooltipInfo => {
    const detail = [entry.detail, buffCapText(entry)]
      .filter(Boolean)
      .join(" · ");
    const base: BuffTooltipInfo = {
      name: entry.label,
      status: buffStatusText(entry),
      detail,
    };
    if (entry.detailSegments) {
      base.detailSegments = entry.detailSegments;
      if (entry.detailValueColor)
        base.detailValueColor = entry.detailValueColor;
    }
    return base;
  };
  const tooltipAnchor = (i: number): BuffTooltipAnchor => ({
    left: tileLeft(i),
    top: rowTop(i),
    height: L.height,
  });

  // One tap target per tile, created as rows need them: tapping a tile opens
  // its tooltip, and tapping another switches it.
  const zones: Array<{ setVisible: (visible: boolean) => unknown }> = [];
  const addZone = (i: number): void => {
    const zone = keep(
      scene.add
        .zone(tileLeft(i), rowTop(i), L.tile, L.tile)
        .setOrigin(0, 0)
        .setVisible(false)
        .setInteractive({ useHandCursor: true }),
    );
    zone.on("pointerdown", () => {
      const entry = visibleEntries[i];
      if (entry) tooltip.open(entry.id, tooltipInfo(entry), tooltipAnchor(i));
    });
    zones.push(zone);
  };
  for (let i = 0; i < L.maxCells; i++) addZone(i);

  const tooltip = createTalentBuffTooltip(scene, depth + 2, registerUi);

  const ensureCells = (count: number): void => {
    while (cells.length < count) {
      const i = cells.length;
      cells.push(makeCell());
      addZone(i);
    }
  };

  const syncZones = (): void => {
    for (let i = 0; i < zones.length; i++) {
      zones[i]!.setVisible(shown && visibleEntries[i] !== undefined);
    }
  };

  /** The strip's own tap band across every row, so a buff tap is not "elsewhere". */
  const insideStrip = (x: number, y: number): boolean => {
    const count = Math.max(1, visibleEntries.length);
    const rows = Math.ceil(count / L.maxCells);
    const lastCol = Math.min(count, L.maxCells) - 1;
    const right = tileLeft(lastCol) + L.tile;
    const bottom = L.top + (rows - 1) * L.rowStride + L.height;
    if (y < L.top - STRIP_SLOP || y > bottom + STRIP_SLOP) return false;
    return x >= L.left - STRIP_SLOP && x <= right + STRIP_SLOP;
  };

  // Any tap that is neither a buff tile nor on the plate itself dismisses it.
  scene.input.on("pointerdown", (pointer: Phaser.Input.Pointer) => {
    if (!tooltip.isOpen()) return;
    if (insideStrip(pointer.x, pointer.y)) return;
    if (tooltip.occupies(pointer.x, pointer.y)) return;
    tooltip.close();
  });

  const iconArt = (
    entry: TalentBuffEntry,
  ): { key: string; frame?: string } | null =>
    entry.icon ? talentBuffIconArt(scene, entry.icon) : null;

  const setIcon = (cell: Cell, entry: TalentBuffEntry) => {
    const art = iconArt(entry);
    if (!art) {
      if (cell.icon) {
        cell.icon.setVisible(false);
        cell.icon = null;
        cell.art = "";
      }
      cell.glyph
        .setText(entry.label.slice(0, 1).toUpperCase())
        .setVisible(true);
      return;
    }
    cell.glyph.setText("").setVisible(false);
    const rounded = roundedIconTexture(scene, art.key, art.frame);
    const drawn = `${rounded.key}#${rounded.frame ?? ""}`;
    if (!cell.icon) {
      const image = keep(
        scene.add
          .image(0, 0, rounded.key, rounded.frame)
          .setDisplaySize(L.tile, L.tile),
      );
      cell.icon = image;
    } else if (cell.art !== drawn) {
      cell.icon.setTexture(rounded.key, rounded.frame);
      cell.icon.setDisplaySize(L.tile, L.tile);
    }
    cell.art = drawn;
    const tint = entry.icon?.sheet === "talent" ? entry.icon.tint : undefined;
    cell.icon.setTint(tint ?? 0xffffff).setVisible(true);
  };

  const setAlpha = (go: Phaser.GameObjects.GameObject, alpha: number): void => {
    (go as unknown as { setAlpha?: (a: number) => unknown }).setAlpha?.(alpha);
  };

  const stopPulse = (cell: Cell): void => {
    if (!cell.pulseTarget) return;
    scene.tweens.killTweensOf(cell.pulseTarget);
    setAlpha(cell.pulseTarget, 1);
    cell.pulseTarget = null;
  };

  const startPulse = (
    cell: Cell,
    target: Phaser.GameObjects.GameObject,
  ): void => {
    if (cell.pulseTarget === target) return;
    stopPulse(cell);
    cell.pulseTarget = target;
    scene.tweens.add({
      targets: target,
      alpha: PULSE_ALPHA,
      duration: PULSE_TWEEN_MS,
      yoyo: true,
      repeat: -1,
      ease: "Sine.easeInOut",
    });
  };

  const hideCell = (cell: Cell) => {
    stopPulse(cell);
    cell.art = "";
    cell.icon?.setVisible(false);
    cell.glyph.setVisible(false);
    cell.stack.setVisible(false);
    cell.duration.setVisible(false);
    cell.fx.clear();
  };

  /** Draw the category edge and the remaining-time ring for one live tile. */
  const drawCellFx = (cell: Cell, entry: TalentBuffEntry, i: number) => {
    cell.fx.clear();
    const left = tileLeft(i);
    const top = rowTop(i);
    const centerX = left + L.tile / 2;
    const centerY = top + L.tile / 2;
    const edge = entry.category ? CATEGORY_EDGE[entry.category] : undefined;
    if (edge) {
      cell.fx.lineStyle(CATEGORY_EDGE_WIDTH, edge, 1);
      cell.fx.strokeRoundedRect(left, top, L.tile, L.tile, BUFF_TILE_RADIUS);
    }
    if (
      entry.remainingMs !== undefined &&
      entry.durationMs !== undefined &&
      entry.durationMs > 0
    ) {
      const ratio = Math.max(
        0,
        Math.min(1, entry.remainingMs / entry.durationMs),
      );
      const radius = L.tile / 2 + RING_PAD;
      cell.fx.lineStyle(RING_WIDTH, RING_TRACK_COLOR, 0.8);
      cell.fx.strokeCircle(centerX, centerY, radius);
      if (ratio > 0) {
        cell.fx.lineStyle(RING_WIDTH, RING_COLOR, 1);
        cell.fx.beginPath();
        cell.fx.arc(
          centerX,
          centerY,
          radius,
          -Math.PI / 2,
          -Math.PI / 2 + Math.PI * 2 * ratio,
          false,
        );
        cell.fx.strokePath();
      }
    }
  };

  /** The art an entry draws, as one comparable string. */
  const artKey = (entry: TalentBuffEntry): string => {
    const icon = entry.icon;
    if (!icon) return "glyph";
    return icon.sheet === "talent"
      ? `${icon.name}:${icon.tint ?? ""}`
      : icon.key;
  };

  const entryKey = (entries: readonly TalentBuffEntry[]) =>
    entries
      .map(
        (e) =>
          `${e.id}|${artKey(e)}|${buffStackText(e)}|${buffDurationText(e)}|${buffEndingSoon(e) ? "pulse" : ""}`,
      )
      .join("~");

  /** An icon texture may land after the first update; keep re-checking it. */
  const iconsPending = (entries: readonly TalentBuffEntry[]) =>
    entries.some((entry, i) => !cells[i]?.icon && iconArt(entry) !== null);

  const placeCell = (cell: Cell, entry: TalentBuffEntry, i: number) => {
    const left = tileLeft(i);
    const top = rowTop(i);
    const centerX = left + L.tile / 2;
    setIcon(cell, entry);
    cell.icon?.setPosition(centerX, top + L.tile / 2);
    cell.glyph.setPosition(centerX, top + L.tile / 2);
    const stack = buffStackText(entry);
    cell.stack
      .setPosition(left + L.tile - STACK_INSET, top + L.tile - STACK_INSET)
      .setText(stack)
      .setVisible(shown && stack.length > 0);
    const duration = buffDurationText(entry);
    cell.duration
      .setPosition(centerX, top + L.tile + DURATION_GAP)
      .setText(duration)
      .setVisible(shown && duration.length > 0);
    const target = cell.icon ?? cell.glyph;
    if (buffEndingSoon(entry)) startPulse(cell, target);
    else stopPulse(cell);
  };

  const update = (entries: readonly TalentBuffEntry[]) => {
    // Persistent buffs first, then the ones closest to lapsing; tiles wrap to
    // the next row when one row is full so no buff is hidden.
    const visible = sortedBuffEntries(entries);
    visibleEntries = visible;
    ensureCells(visible.length);
    // The plate follows its buff: it moves with the strip's ordering, re-reads
    // a label that changed in place (the coin's heads/tails) and closes when
    // the buff lapses.
    const openId = tooltip.openId();
    if (openId) {
      const at = visible.findIndex((entry) => entry.id === openId);
      if (at < 0) tooltip.close();
      else tooltip.sync(tooltipInfo(visible[at]!), tooltipAnchor(at));
    }
    const key = entryKey(visible);
    if (key !== lastKey || !shown || iconsPending(visible)) {
      lastKey = key;
      for (let i = 0; i < cells.length; i++) {
        const cell = cells[i]!;
        const entry = visible[i];
        if (entry) placeCell(cell, entry, i);
        else hideCell(cell);
      }
      syncZones();
    }
    // The ring drains every frame, even while the whole-second label holds.
    if (shown) {
      for (let i = 0; i < visible.length; i++) {
        drawCellFx(cells[i]!, visible[i]!, i);
      }
    }
  };

  return {
    roots,
    get layout() {
      return L;
    },
    update,
    setVisible: (next: boolean) => {
      shown = next;
      if (!next) {
        tooltip.close();
        for (const cell of cells) stopPulse(cell);
      }
      for (const root of roots) {
        (root as unknown as Phaser.GameObjects.Components.Visible).setVisible?.(
          next,
        );
      }
      // The loop above also shows empty tap zones; only filled slots get one.
      syncZones();
      if (next) lastKey = "";
    },
  };
}
