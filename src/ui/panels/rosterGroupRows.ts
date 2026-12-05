/**
 * Accordion rows shared by the Endless mode and Wave planner rosters: the
 * roster is grouped into enemy lines (a base body plus its tier variants), and
 * only a line's base row is shown until it is expanded.
 */
import Phaser from "phaser";
import { enemyTierBaseId } from "../../systems/endlessEnemyRoster";
import { DG_THEME, hexToInt } from "../theme/dgTheme";

/** One object that moves with its row, with its offset from the row center. */
export type RosterRowPart = {
  obj: Phaser.GameObjects.GameObject & {
    y: number;
    setVisible(value: boolean): unknown;
    visible?: boolean;
  };
  dy: number;
  /** Visibility the row wants for this part (fallback chrome can be hidden). */
  shown: boolean;
};

/** Row geometry + parts an accordion row needs to be laid out again. */
export type RosterGroupRow = {
  enemyId: string;
  /** Id of the line's base body (`grunt_t2` → `grunt`). */
  baseId: string;
  /** Base row of a line: always visible, expands its variants. */
  isGroupHeader: boolean;
  /** Variant ids revealed under this row. */
  variantIds: string[];
  rowH: number;
  rowStride: number;
  /** Center in list-content space (same as the row background's y). */
  centerY: number;
  /** Index among the visible rows, or -1 while collapsed. */
  slot: number;
  visible: boolean;
  parts: RosterRowPart[];
  /**
   * Expansion mark. Drawn as graphics (a canvas glyph here is its own texture
   * upload). `setText` still takes "▸" / "▾" so a repaint stays one call.
   */
  chevron:
    | (Phaser.GameObjects.Graphics & {
        setText(glyph: string): unknown;
      })
    | null;
};

export type EnemyLine = { baseId: string; ids: string[] };

/**
 * Group ordered roster ids into enemy lines, base body first. Ids already come
 * ordered from `listPlayableDefenseEnemyIds`, but a base id found later still
 * moves to the head of its line so the header is always the base body.
 */
export function enemyLines(ids: readonly string[]): EnemyLine[] {
  const byBase = new Map<string, EnemyLine>();
  const out: EnemyLine[] = [];
  for (const id of ids) {
    const baseId = enemyTierBaseId(id) ?? id;
    const line = byBase.get(baseId);
    if (!line) {
      const created = { baseId, ids: [id] };
      byBase.set(baseId, created);
      out.push(created);
    } else if (enemyTierBaseId(id) === undefined) {
      line.ids.unshift(id);
    } else {
      line.ids.push(id);
    }
  }
  return out;
}

/** Add a row's objects to the list and remember how far each sits from its center. */
export function addRosterRowParts(
  container: Phaser.GameObjects.Container,
  row: Pick<RosterGroupRow, "parts">,
  cy: number,
  parts: readonly (Phaser.GameObjects.GameObject | null)[],
): void {
  for (const part of parts) {
    if (!part) continue;
    const obj = part as RosterRowPart["obj"];
    row.parts.push({ obj, dy: obj.y - cy, shown: obj.visible !== false });
    container.add(part);
  }
}

/**
 * Pack the visible rows from the top of the list (base rows always, variant
 * rows only while their line is expanded) and return the content height.
 */
export function layoutRosterGroupRows(
  rows: readonly RosterGroupRow[],
  expanded: ReadonlySet<string>,
  gap: number,
): number {
  let top = 0;
  let slot = 0;
  for (const row of rows) {
    const show = row.isGroupHeader || expanded.has(row.baseId);
    row.visible = show;
    row.slot = show ? slot : -1;
    if (!show) {
      for (const part of row.parts) part.obj.setVisible(false);
      continue;
    }
    row.centerY = top + row.rowH / 2;
    for (const part of row.parts) {
      part.obj.y = row.centerY + part.dy;
      part.obj.setVisible(part.shown);
    }
    slot += 1;
    top += row.rowStride;
  }
  return Math.max(0, top - gap);
}

/**
 * Build a line's tier rows the first time it opens. A collapsed line only
 * draws its base body, so the open does not pay for variants the player has
 * not asked to see. Later opens of the same line find the rows already there.
 */
export function insertHiddenVariants<
  Row extends Pick<RosterGroupRow, "baseId" | "isGroupHeader">,
>(
  rows: Row[],
  line: EnemyLine,
  mount: (enemyId: string, index: number) => Row,
): void {
  if (line.ids.length < 2) return;
  const built = rows.some(
    (row) => row.baseId === line.baseId && !row.isGroupHeader,
  );
  if (built) return;
  const at = rows.findIndex(
    (row) => row.isGroupHeader && row.baseId === line.baseId,
  );
  if (at < 0) return;
  const made: Row[] = [];
  for (let i = 1; i < line.ids.length; i++) {
    const enemyId = line.ids[i];
    if (enemyId) made.push(mount(enemyId, i));
  }
  rows.splice(at + 1, 0, ...made);
}

/** A graphics object that accepts the same glyph string a text chevron did. */
export type RosterGlyph = Phaser.GameObjects.Graphics & {
  setText(glyph: string): RosterGlyph;
};

/**
 * Draw `glyph` into `g` without a canvas text. "☑" fills the box, "▾" points
 * down, anything else is an empty box or a right-pointing mark.
 */
export function paintRosterGlyph(
  g: Phaser.GameObjects.Graphics,
  glyph: string,
  px: number,
): void {
  if (typeof g.clear !== "function") return;
  g.clear();
  const on = glyph === "☑" || glyph === "▾";
  const color = hexToInt(on ? DG_THEME.accentGoldBright : DG_THEME.textMuted);
  const s = Math.max(8, px);
  g.lineStyle(2, color, 1);
  if (glyph === "▸" || glyph === "▾") {
    g.fillStyle(color, 1);
    if (glyph === "▾") g.fillTriangle(-s / 2, -s / 4, s / 2, -s / 4, 0, s / 3);
    else g.fillTriangle(-s / 4, -s / 2, -s / 4, s / 2, s / 3, 0);
    return;
  }
  g.strokeRect(-s / 2, -s / 2, s, s);
  if (glyph === "☑") {
    g.lineStyle(2, color, 1);
    g.beginPath();
    g.moveTo(-s / 4, 0);
    g.lineTo(-s / 10, s / 4);
    g.lineTo(s / 3, -s / 4);
    g.strokePath();
  }
}

/**
 * Remember `setText` and draw the glyph. A recording stand-in already has
 * `setText`; calling it keeps `last("setText")` assertions working.
 */
export function bindRosterGlyph(
  g: Phaser.GameObjects.Graphics,
  px: number,
  initial: string,
): RosterGlyph {
  const host = g as RosterGlyph;
  const prior = host.setText?.bind(host);
  host.setText = (glyph: string) => {
    paintRosterGlyph(g, glyph, px);
    if (prior && prior !== host.setText) prior(glyph);
    return host;
  };
  // Paint the first glyph without a setText call: the row's own repaint is
  // the first one a test (and a reopen) should see.
  paintRosterGlyph(g, initial, px);
  return host;
}

/**
 * Expansion chevron for a line's base row. Both pointer events are cancelled
 * so the list viewport / row background underneath does not also treat the tap
 * as a selection (Phaser only stops propagation via the event container).
 */
export function createGroupChevron(
  scene: Phaser.Scene,
  x: number,
  y: number,
  glyphPx: number,
  hit: { w: number; h: number },
  onToggle: () => void,
): RosterGlyph {
  const g = bindRosterGlyph(
    scene.add.graphics().setPosition(x, y),
    glyphPx,
    "▸",
  );
  return g
    .setInteractive(
      new Phaser.Geom.Rectangle(-hit.w / 2, -hit.h / 2, hit.w, hit.h),
      Phaser.Geom.Rectangle.Contains,
    )
    .on(
      "pointerdown",
      (
        _pointer: Phaser.Input.Pointer,
        _x: number,
        _y: number,
        event: Phaser.Types.Input.EventData,
      ) => event.stopPropagation(),
    )
    .on(
      "pointerup",
      (
        _pointer: Phaser.Input.Pointer,
        _x: number,
        _y: number,
        event: Phaser.Types.Input.EventData,
      ) => {
        event.stopPropagation();
        onToggle();
      },
    );
}

/** Checkbox drawn as a box (and a tick when `glyph` is "☑"), not a canvas text. */
export function createRosterCheck(
  scene: Phaser.Scene,
  x: number,
  y: number,
  px: number,
): RosterGlyph {
  return bindRosterGlyph(scene.add.graphics().setPosition(x, y), px, "☐");
}
