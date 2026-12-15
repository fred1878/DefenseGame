import Phaser from "phaser";
import { scaleUiX, scaleUiY } from "../../config/uiScale";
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
 * left underneath as a bare number. The state lives in
 * `talents/talentCombat.ts`; this module only draws what it is handed, so the
 * geometry and the text format are unit-testable.
 */
export type TalentBuffIcon =
  /** White silhouette from the talent strip (`talent-icons-48.png`), tinted. */
  | { sheet: "talent"; name: string; tint?: number }
  /** Spell art from `assets/spells/icons`, already coloured. */
  | { sheet: "spell"; key: string };

export type TalentBuffEntry = {
  /** Stable id (`armourStacks`, `grit`, `thunderousRebuke`, …). */
  id: string;
  label: string;
  /** Omitted by the strip's own overflow tile, which draws its label's first
   * character instead. */
  icon?: TalentBuffIcon;
  stacks?: number;
  stacksMax?: number;
  /** Remaining and full duration: the number under the tile. */
  remainingMs?: number;
  durationMs?: number;
  counter?: { current: number; max: number };
  /** One-line explanation shown when the tooltip is expanded. */
  detail?: string;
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

export function talentBuffBarLayout(
  bounds: TalentBuffBarBounds,
): TalentBuffBarLayout {
  return {
    ...bounds,
    tile: BUFF_TILE_PX,
    gap: BUFF_TILE_GAP,
    maxCells: MAX_CELLS,
    height: BUFF_TILE_PX + DURATION_GAP + DURATION_FONT_PX,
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

export function sortedBuffEntries(
  entries: readonly TalentBuffEntry[],
): TalentBuffEntry[] {
  return entries.slice().sort((a, b) => urgency(a) - urgency(b));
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

/** The tile that stands in for buffs the strip has no room for. */
const MORE_ID = "__more";

function overflowEntry(hidden: readonly TalentBuffEntry[]): TalentBuffEntry {
  return {
    // The tile draws the label's first character ("+") with no art behind it.
    id: MORE_ID,
    label: `+${hidden.length} more buffs`,
    detail: hidden
      .map((entry) => {
        const status = buffStatusText(entry);
        return status ? `${entry.label} (${status})` : entry.label;
      })
      .join(" · "),
  };
}

/**
 * The tiles the strip actually draws: the most urgent buffs, and — when more
 * are live than it holds — one last tile standing in for the rest, so a buff
 * past the strip's width is never a buff the player cannot see or tap.
 */
export function stripEntries(
  entries: readonly TalentBuffEntry[],
  maxCells = MAX_CELLS,
): TalentBuffEntry[] {
  const sorted = sortedBuffEntries(entries);
  if (sorted.length <= maxCells) return sorted;
  return [
    ...sorted.slice(0, maxCells - 1),
    overflowEntry(sorted.slice(maxCells - 1)),
  ];
}

/** Cache key prefix for the rounded copies baked from the source art. */
const ROUNDED_PREFIX = "buff_round_";

/** Texture key (+ optional frame) the buff bar draws for one entry icon. */
export function talentBuffIconArt(
  scene: Phaser.Scene,
  icon: TalentBuffIcon,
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
  icon: TalentBuffIcon,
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
  icons: readonly TalentBuffIcon[],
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
  // the same depth: lift every label one step so the stacks stay readable over
  // the art.
  const textDepth = depth + 1;
  const makeCell = (): Cell => {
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
    return { icon: null, art: "", glyph, stack, duration };
  };

  const cells: Cell[] = Array.from({ length: MAX_CELLS }, makeCell);
  let visibleEntries: readonly TalentBuffEntry[] = [];
  let shown = true;
  let lastKey = "";

  const tileLeft = (i: number): number => L.left + i * (L.tile + L.gap);
  const tooltipInfo = (entry: TalentBuffEntry): BuffTooltipInfo => {
    const base: BuffTooltipInfo = {
      name: entry.label,
      status: buffStatusText(entry),
      detail: entry.detail ?? "",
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
    top: L.top,
    height: L.height,
  });

  // One tap target per tile, placed once and shown only while the slot holds a
  // buff: tapping a tile opens its tooltip, and tapping another switches it.
  const zones = Array.from({ length: MAX_CELLS }, (_, i) => {
    const zone = keep(
      scene.add
        .zone(tileLeft(i), L.top, L.tile, L.tile)
        .setOrigin(0, 0)
        .setVisible(false)
        .setInteractive({ useHandCursor: true }),
    );
    zone.on("pointerdown", () => {
      const entry = visibleEntries[i];
      if (entry) tooltip.open(entry.id, tooltipInfo(entry), tooltipAnchor(i));
    });
    return zone;
  });

  const tooltip = createTalentBuffTooltip(scene, depth + 2, registerUi);

  const syncZones = (): void => {
    for (let i = 0; i < zones.length; i++) {
      zones[i]!.setVisible(shown && visibleEntries[i] !== undefined);
    }
  };

  /** The strip's own tap band, so a buff tap never counts as "elsewhere". */
  const insideStrip = (x: number, y: number): boolean => {
    if (y < L.top - STRIP_SLOP || y > L.top + L.height + STRIP_SLOP) {
      return false;
    }
    const right = tileLeft(Math.max(1, visibleEntries.length) - 1) + L.tile;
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

  const hideCell = (cell: Cell) => {
    cell.art = "";
    cell.icon?.setVisible(false);
    cell.glyph.setVisible(false);
    cell.stack.setVisible(false);
    cell.duration.setVisible(false);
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
          `${e.id}|${artKey(e)}|${buffStackText(e)}|${buffDurationText(e)}`,
      )
      .join("~");

  /** An icon texture may land after the first update; keep re-checking it. */
  const iconsPending = (entries: readonly TalentBuffEntry[]) =>
    entries.some((entry, i) => !cells[i]?.icon && iconArt(entry) !== null);

  const placeCell = (cell: Cell, entry: TalentBuffEntry, i: number) => {
    const left = tileLeft(i);
    const centerX = left + L.tile / 2;
    setIcon(cell, entry);
    cell.icon?.setPosition(centerX, L.top + L.tile / 2);
    cell.glyph.setPosition(centerX, L.top + L.tile / 2);
    const stack = buffStackText(entry);
    cell.stack
      .setPosition(left + L.tile - STACK_INSET, L.top + L.tile - STACK_INSET)
      .setText(stack)
      .setVisible(shown && stack.length > 0);
    const duration = buffDurationText(entry);
    cell.duration
      .setPosition(centerX, L.top + L.tile + DURATION_GAP)
      .setText(duration)
      .setVisible(shown && duration.length > 0);
  };

  const update = (entries: readonly TalentBuffEntry[]) => {
    // Persistent buffs first, then the ones closest to lapsing; anything past
    // the strip's width rides on a last tile instead of going unseen.
    const visible = stripEntries(entries, L.maxCells);
    visibleEntries = visible;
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
  };

  return {
    roots,
    get layout() {
      return L;
    },
    update,
    setVisible: (next: boolean) => {
      shown = next;
      if (!next) tooltip.close();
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
