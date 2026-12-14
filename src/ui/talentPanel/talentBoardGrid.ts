import type { TalentCatalog } from "../../talents/talentTypes";
import { TALENT_LAYOUT } from "./talentLayoutMetrics";

export type NodeSlot = {
  id: string;
  station: number;
  /** Orb centre. */
  x: number;
  y: number;
};

export type Connector = {
  parentId: string;
  childId: string;
  /**
   * Parent bottom → elbow → child top, drawn behind the orbs. A same-column or
   * same-station chain is two points instead (orb edge to orb edge), unless an
   * orb stands in the drop and the line steps around it.
   */
  points: Array<{ x: number; y: number }>;
};

export type TalentBoardLayout = {
  stations: number;
  boardBottom: number;
  nodes: NodeSlot[];
  connectors: Connector[];
  /** Orb centre for each station row (for the numeral gutter). */
  stationCentersY: number[];
};

type StationNode = TalentCatalog["trees"][number]["nodes"][number];

/** Shared column grid: chains read as vertical lines, rows never collide. */
type ColumnGrid = {
  columns: number;
  xOf(col: number): number;
};

export function columnGrid(catalog: TalentCatalog, width: number): ColumnGrid {
  const L = TALENT_LAYOUT;
  // Widest station of any tree decides the grid.
  const widest = Math.max(
    1,
    ...catalog.trees.map((tree) => {
      const perStation = new Map<number, number>();
      for (const n of tree.nodes) {
        perStation.set(n.station, (perStation.get(n.station) ?? 0) + 1);
      }
      return Math.max(1, ...perStation.values());
    }),
  );
  // One column per name, no spare: the widest station decides, and every row
  // gets the whole span, so a five-wide row splits the board into five equal
  // cells. A spare column used to squeeze those cells under a long name.
  const columns = widest;
  // Inset equally on both sides, so the grid still centres on the board.
  const span =
    width - 2 * L.pad - 2 * L.orbR - L.stationGutter - 2 * L.gridInset;
  const minX = L.pad + L.orbR + L.stationGutter + L.gridInset;
  const step = columns > 1 ? span / (columns - 1) : 0;
  return {
    columns,
    xOf: (col) => (columns > 1 ? minX + col * step : width / 2),
  };
}

/** Columns for `count` ungated nodes: spread evenly around the centre. */
function spreadCols(count: number, columns: number): number[] {
  const mid = (columns - 1) / 2;
  const step = Math.min(2, (columns - 1) / Math.max(1, count - 1));
  return Array.from({ length: count }, (_, i) =>
    Math.min(
      columns - 1,
      Math.max(0, Math.round(mid + (i - (count - 1) / 2) * step)),
    ),
  );
}

/** The free column closest to `want` (lower wins ties); -1 for a full row. */
function nearestColumn(
  want: number,
  used: ReadonlySet<number>,
  columns: number,
): number {
  let best = -1;
  let bestDist = Number.POSITIVE_INFINITY;
  for (let c = 0; c < columns; c++) {
    if (used.has(c)) continue;
    const d = Math.abs(c - want);
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

/**
 * One station on the grid. A node gated by an earlier station takes the column
 * nearest its parent(s) first, ungated nodes spread out across what is left,
 * then same-row chains settle beside their parent.
 */
export function placeStation(
  atStation: readonly StationNode[],
  placed: ReadonlyMap<string, { column: number }>,
  columns: number,
): Array<{ id: string; column: number }> {
  const inRow = new Set(atStation.map((n) => n.id));
  const kind = (n: StationNode): "earlier" | "row" | "free" => {
    if (n.requires.some((r) => placed.has(r.node))) return "earlier";
    if (n.requires.some((r) => inRow.has(r.node))) return "row";
    return "free";
  };
  const used = new Set<number>();
  const columnOf = new Map<string, number>();
  const take = (n: StationNode, column: number) => {
    used.add(column);
    columnOf.set(n.id, column);
  };
  const takeNearParent = (n: StationNode) => {
    const parents = n.requires
      .map((r) => columnOf.get(r.node) ?? placed.get(r.node)?.column)
      .filter((c): c is number => c !== undefined);
    // Only an "earlier" node comes here, and that kind needs a placed parent
    // whose column the map already holds.
    /* v8 ignore next -- an earlier node always has a placed parent */
    if (!parents.length) return;
    const want = Math.round(
      parents.reduce((a, b) => a + b, 0) / parents.length,
    );
    const column = nearestColumn(want, used, columns);
    if (column >= 0) take(n, column);
  };

  const free = atStation.filter((n) => kind(n) === "free");
  const row = atStation.filter((n) => kind(n) === "row");
  /** Row-local children whose parent already has a column. */
  const settleRowChains = () => {
    for (const n of row) {
      if (columnOf.has(n.id)) continue;
      if (!n.requires.some((r) => columnOf.has(r.node))) continue;
      takeNearParent(n);
    }
  };
  for (const n of atStation.filter((n) => kind(n) === "earlier")) {
    takeNearParent(n);
  }
  // Chains claim their parent's neighbour before ungated nodes spread out, so
  // a pair reads side by side instead of across the row.
  settleRowChains();
  spreadCols(free.length, columns).forEach((want, i) => {
    const column = used.has(want) ? nearestColumn(want, used, columns) : want;
    if (column >= 0) take(free[i]!, column);
  });
  // A chain whose parent was itself ungated settles beside it now.
  settleRowChains();
  return atStation.flatMap((n) => {
    const column = columnOf.get(n.id);
    return column === undefined ? [] : [{ id: n.id, column }];
  });
}
