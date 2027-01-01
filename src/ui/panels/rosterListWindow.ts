/**
 * Which roster rows exist, and which of them are in the list container.
 *
 * The open builds only the lines that intersect the viewport. Later frames
 * build one missing header or tier row at a time, and a scroll builds whatever
 * the new window still lacks. Rows outside the window stay built but leave the
 * container, so the mask filter does not draw them.
 */
import type {
  EnemyLine,
  RosterGroupRow,
  RosterRowPart,
} from "./rosterGroupRows";
import { layoutRosterGroupRows } from "./rosterGroupRows";

export type RosterWindowMetrics = {
  rowH: number;
  rowStride: number;
  gap: number;
  viewportH: number;
};

type ListContainer = {
  add(child: unknown): unknown;
  remove(child: unknown): unknown;
};

type PartObj = RosterGroupRow["parts"][number]["obj"] & {
  parentContainer?: unknown;
  scene?: { children?: { remove?(child: unknown): void } };
  removeFromDisplayList?(): void;
  removeFromUpdateList?(): void;
  setActive?(value: boolean): unknown;
};

export type RosterWindowLayout = {
  contentHeight: number;
  maxScroll: number;
};

/**
 * Mount and parent a grouped roster. `rows` is the live array the panel
 * already owns; this only inserts into it.
 */
export class RosterListWindow<Row extends RosterGroupRow> {
  private readonly expanded = new Set<string>();
  private readonly builtIds = new Set<string>();
  private scrollY = 0;

  constructor(
    private readonly lines: readonly EnemyLine[],
    private readonly rows: Row[],
    private readonly mount: (
      enemyId: string,
      index: number,
      line: EnemyLine,
    ) => Row,
    private readonly container: ListContainer,
    private readonly metrics: RosterWindowMetrics,
  ) {}

  /** Full list height, including rows that are not built yet. */
  contentHeight(): number {
    let count = 0;
    for (const line of this.lines) {
      count += 1;
      if (this.expanded.has(line.baseId)) {
        count += Math.max(0, line.ids.length - 1);
      }
    }
    const { rowH, rowStride, gap } = this.metrics;
    if (count === 0) return rowH;
    return Math.max(rowH, count * rowStride - gap);
  }

  /**
   * Build every row from the top of the list through the viewport and parent
   * only the window. A prefix has to exist so packing rows from the top lands
   * them on the positions the scrollbar already uses.
   */
  sync(scrollY: number): RosterWindowLayout {
    this.scrollY = scrollY;
    const { rowH, rowStride, viewportH } = this.metrics;
    const viewBottom = scrollY + viewportH + rowStride;
    let top = 0;
    for (const line of this.lines) {
      this.mountThrough(line, 0, top, viewBottom);
      top += rowStride;
      if (!this.expanded.has(line.baseId)) continue;
      for (let i = 1; i < line.ids.length; i++) {
        this.mountThrough(line, i, top, viewBottom);
        top += rowStride;
      }
    }
    const contentHeight = Math.max(
      rowH,
      layoutRosterGroupRows(this.rows, this.expanded, this.metrics.gap),
      this.contentHeight(),
    );
    this.parentWindow(scrollY);
    return {
      contentHeight,
      maxScroll: Math.max(0, contentHeight - viewportH),
    };
  }

  /**
   * One header that is still missing, or one tier row. Returns whether more
   * remain. Tier rows are built even while their line is collapsed, so the
   * first chevron tap only shows them.
   */
  pump(): boolean {
    if (!this.mountNext()) return false;
    this.sync(this.scrollY);
    return this.hasPending();
  }

  /** Expand or collapse a line and rebuild the window around the current scroll. */
  toggle(baseId: string): RosterWindowLayout | null {
    const header = this.rows.find(
      (row) => row.isGroupHeader && row.baseId === baseId,
    );
    if (!header || header.variantIds.length === 0) return null;
    const open = !this.expanded.has(baseId);
    if (open) this.expanded.add(baseId);
    else this.expanded.delete(baseId);
    header.chevron?.setText(open ? "▾" : "▸");
    return this.sync(this.scrollY);
  }

  private mountThrough(
    line: EnemyLine,
    index: number,
    top: number,
    viewBottom: number,
  ): void {
    if (top >= viewBottom) return;
    this.mountIndex(line, index);
  }

  private mountNext(): boolean {
    for (const line of this.lines) {
      const header = line.ids[0];
      if (header && !this.builtIds.has(header)) {
        this.mountIndex(line, 0);
        return true;
      }
    }
    for (const line of this.lines) {
      for (let i = 1; i < line.ids.length; i++) {
        const id = line.ids[i];
        if (id && !this.builtIds.has(id)) {
          this.mountIndex(line, i);
          return true;
        }
      }
    }
    return false;
  }

  private hasPending(): boolean {
    for (const line of this.lines) {
      for (const id of line.ids) {
        if (id && !this.builtIds.has(id)) return true;
      }
    }
    return false;
  }

  private mountIndex(line: EnemyLine, index: number): void {
    const id = line.ids[index];
    if (!id || this.builtIds.has(id)) return;
    this.builtIds.add(id);
    const row = this.mount(id, index, line);
    this.insertRow(line, index, row);
  }

  /** Keep `rows` in line order so a later header does not pack above an earlier one. */
  private insertRow(line: EnemyLine, index: number, row: Row): void {
    if (index > 0) {
      const prev = line.ids[index - 1];
      const at = this.rows.findIndex((entry) => entry.enemyId === prev);
      this.rows.splice(at + 1, 0, row);
      return;
    }
    const lineAt = this.lines.findIndex(
      (entry) => entry.baseId === line.baseId,
    );
    const next = this.lines[lineAt + 1];
    const at = next
      ? this.rows.findIndex((entry) => entry.baseId === next.baseId)
      : -1;
    if (at < 0) this.rows.push(row);
    else this.rows.splice(at, 0, row);
  }

  private parentWindow(scrollY: number): void {
    const { rowStride, viewportH } = this.metrics;
    const topEdge = scrollY - rowStride;
    const bottomEdge = scrollY + viewportH + rowStride;
    for (const row of this.rows) {
      const top = row.centerY - row.rowH / 2;
      const show = row.visible && top + row.rowH > topEdge && top < bottomEdge;
      for (const part of row.parts) {
        this.parentPart(part, show);
      }
    }
  }

  private parentPart(part: RosterRowPart, show: boolean): void {
    const obj = part.obj as PartObj;
    const parented = obj.parentContainer === this.container;
    if (show && !parented) {
      obj.setActive?.(true);
      obj.setVisible(part.shown);
      this.container.add(obj);
      return;
    }
    if (!show) {
      obj.setVisible(false);
      obj.setActive?.(false);
      if (!parented) return;
      // Removing from a container puts the object back on the scene display
      // list. Take it off that list too, or idle-built rows leak into the scene.
      this.container.remove(obj);
      obj.removeFromDisplayList?.();
      obj.removeFromUpdateList?.();
      obj.scene?.children?.remove?.(obj);
    }
  }
}
