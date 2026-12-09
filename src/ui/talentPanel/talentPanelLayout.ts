import type { TalentCatalog, TalentTreeDef } from "../../talents/talentTypes";

/**
 * Talent screen geometry in game pixels (540×1200 portrait, the same frame as
 * the Figma mockup). Pure so it can be unit tested.
 */
export const TALENT_LAYOUT = {
  pad: 16,
  headerY: 16,
  /**
   * Tall enough for the vigil pill at `HEADER_PILL.font`, with air above the
   * close button.
   */
  headerH: 64,
  /**
   * The red close, sized to the card's height the way `DgKit.header` sizes its
   * ornaments (65–76% of the card), so it does not crowd the card's edges.
   */
  headerCloseD: 38,
  /**
   * Close centre, measured in from the right edge: enough that the enamel
   * frame floats inside the card's border instead of hugging it.
   */
  headerCloseInset: 30,
  /** Scrollable tree chips. */
  barY: 88,
  barH: 44,
  chipW: 128,
  chipGap: 8,
  /** Vigil strip: remaining · this tree's spend · attunement. */
  stripY: 140,
  stripH: 32,
  /** One flat board, five stations. */
  boardY: 196,
  boardPad: 8,
  /** Room for a two-line name plus the lit band's edge between two orb rows. */
  stationPitch: 101,
  orbR: 30,
  /** Left gutter for the station numerals, so no orb can cover them. */
  stationGutter: 30,
  /**
   * Air between the outer orbs and the board frame's inner edge. A full row of
   * five would otherwise reach the frame on both sides (the widest orb's glow
   * even past it), so the column span tucks in by this much.
   */
  gridInset: 16,
  /**
   * Node names sit under their orb and wrap to a second line when the first is
   * wider than `labelWrapW`, so a long name never runs into the panel frame or
   * its neighbour.
   */
  labelDy: 11,
  labelLineH: 13,
  labelLines: 2,
  labelWrapW: 72,
  /** Air under the last station's names, inside the board frame. */
  boardBottomPad: 8,
  /**
   * Drop from a parent orb's edge to the sideways step a blocked link makes,
   * short enough to stay above the name below the orb.
   */
  connectorNeck: 5,
  /**
   * Air above a child's orb where a sideways run steps in from its parent. Deep
   * enough to clear the orb's glow, so a long run only crosses names.
   */
  connectorEntry: 18,
  /**
   * Air between a blocked drop and the orb that stands in it. That orb's edge
   * plus this gap is one lane's offset from the parent's column, which keeps the
   * lane off the orb, its rank badge and the next column's orb.
   */
  connectorLane: 10,
  /**
   * Step between entry tracks. A second link into one row steps across on its
   * own line, higher up, so two runs never meet end to end and read as one.
   */
  connectorTrack: 6,
  /**
   * The stack below the board. Every panel keeps the same `panelGap` of air, so
   * the screen reads as one evenly spaced column.
   */
  panelGap: 16,
  /** Pacts nav row under the board. */
  navY: 737,
  navH: 56,
  /** Node card: short enough that its spare air goes to the board instead. */
  detailY: 809,
  detailH: 177,
  /** Attunement box under the node card (tree view only). */
  attuneY: 1002,
  attuneH: 110,
  actionH: 56,
  bottomPad: 16,
  /** Learn / reset buttons; the status line sits in the gap above them. */
  actionCenterY: 1156,
  actionLabelY: 1120,
  /** Pacts screen: ring of trees inside the board area. */
  ringPad: 40,
  gemR: 14,
  treeDotR: 22,
} as const;

/**
 * Header vigil pill: vigils still available. The box grows with the label and
 * stays clear of the close button.
 */
export const HEADER_PILL = {
  font: 17,
  padX: 12,
  padY: 6,
  /** Floor so a short count still reads as a plate. */
  minW: 132,
  minH: 34,
  /** Air between the plate and the close button. */
  gap: 8,
} as const;

/** Plate around the header's available-vigil label. */
export function headerVigilBox(
  textW: number,
  textH: number,
  screenW: number,
): { x: number; y: number; w: number; h: number } {
  const L = TALENT_LAYOUT;
  const w = Math.max(
    HEADER_PILL.minW,
    Math.ceil(Math.max(0, textW) + HEADER_PILL.padX * 2),
  );
  const h = Math.max(
    HEADER_PILL.minH,
    Math.ceil(Math.max(0, textH) + HEADER_PILL.padY * 2),
  );
  const closeLeft = screenW - L.pad - L.headerCloseInset - L.headerCloseD / 2;
  const right = closeLeft - HEADER_PILL.gap;
  return {
    x: right - w,
    y: L.headerY + (L.headerH - h) / 2,
    w,
    h,
  };
}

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

function columnGrid(catalog: TalentCatalog, width: number): ColumnGrid {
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
function placeStation(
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

/** Every ordering of `0…n-1`, for the five-or-fewer nodes in one row. */
function orders(n: number): number[][] {
  if (n <= 1) return [[0]];
  const out: number[][] = [];
  for (const rest of orders(n - 1)) {
    for (let at = 0; at <= rest.length; at++) {
      const next = rest.slice();
      next.splice(at, 0, n - 1);
      out.push(next);
    }
  }
  return out;
}

/** Orbs of the rows between a parent and this one, sitting in `column`. */
function laneCost(
  tree: TalentTreeDef,
  placed: ReadonlyMap<string, { column: number; station: number }>,
  parentStation: number,
  station: number,
  column: number,
): number {
  let cost = 0;
  for (const other of tree.nodes) {
    const q = placed.get(other.id);
    if (!q || q.column !== column) continue;
    if (q.station > parentStation && q.station < station) cost += 0.5;
  }
  return cost;
}

/**
 * How badly `node` misses its parents when it sits in `column`. `anchor` is
 * where the greedy pass put an ungated node, which keeps the spread.
 */
function seatCost(
  placed: ReadonlyMap<string, { column: number; station: number }>,
  tree: TalentTreeDef,
  node: TalentTreeDef["nodes"][number],
  column: number,
  station: number,
  anchor: number,
  /** Candidate columns already chosen for this row, by node id. */
  inRow: ReadonlyMap<string, number>,
): number {
  let cost = 0;
  let gated = false;
  for (const r of node.requires) {
    const p = placed.get(r.node);
    if (!p) continue;
    gated = true;
    // A same-row parent is being placed in this same pass, so score against
    // where this ordering puts it, not where it sat before.
    const parentColumn = p.station === station ? inRow.get(r.node)! : p.column;
    // Squared, so one long run costs more than two short ones. A same-row chain
    // must end up side by side, so its distance outweighs every other pull.
    const step = column - parentColumn;
    cost += step * step * (p.station === station ? 40 : 1);
    cost += laneCost(tree, placed, p.station, station, column);
  }
  if (gated) return cost;
  // An ungated talent that gates the next row has no parent to sit under, so it
  // follows that child instead: the chain reads as one drop. The pull outweighs
  // the anchor, so the child wins over the greedy spread. Only the next row
  // counts: a longer drop may need the lane its own column holds.
  let childPull = 0;
  for (const child of tree.nodes) {
    if (child.station !== station + 1) continue;
    if (!child.requires.some((r) => r.node === node.id)) continue;
    const at = placed.get(child.id);
    if (at) childPull += Math.abs(column - at.column) * 0.8;
  }
  return childPull + Math.abs(column - anchor) * 0.6;
}

/** Every way to give `k` nodes distinct columns out of `total`. */
function columnGroups(total: number, k: number): number[][] {
  const out: number[][] = [];
  const pick = (start: number, chosen: number[]): void => {
    if (chosen.length === k) {
      out.push(chosen);
      return;
    }
    for (let c = start; c < total; c++) pick(c + 1, [...chosen, c]);
  };
  pick(0, []);
  return out;
}

/**
 * Re-seat one row over any columns of the grid, picking the arrangement that
 * puts each gated node closest to its parent. Greedy placement leaves a child
 * two columns off, which draws a long sideways run across the board.
 */
function lineupStation(
  tree: TalentTreeDef,
  placed: Map<string, { column: number; station: number }>,
  station: number,
  columns: number,
): void {
  const nodes = tree.nodes.filter((n) => placed.get(n.id)?.station === station);
  if (nodes.length < 2) return;
  const anchor = new Map(nodes.map((n) => [n.id, placed.get(n.id)!.column]));
  // The orderings do not depend on which columns are in play.
  const permutations = orders(nodes.length);
  let best: Array<[string, number]> | null = null;
  let bestCost = Number.POSITIVE_INFINITY;
  for (const group of columnGroups(columns, nodes.length)) {
    for (const order of permutations) {
      // `order[i]` is the node seated in `group[i]`.
      const inRow = new Map(
        order.map((node, i) => [nodes[node]!.id, group[i]!] as const),
      );
      let cost = 0;
      for (const [i, node] of order.entries()) {
        const n = nodes[node]!;
        cost += seatCost(
          placed,
          tree,
          n,
          group[i]!,
          station,
          anchor.get(n.id)!,
          inRow,
        );
      }
      if (cost < bestCost) {
        bestCost = cost;
        best = order.map((node, i) => [nodes[node]!.id, group[i]!]);
      }
    }
  }
  if (!best) return;
  for (const [id, column] of best) placed.set(id, { column, station });
}

type Segment = readonly [Point, Point];
type Point = { x: number; y: number };

/**
 * Air two links keep from one another. Nearer than this the strokes run into a
 * single line, and two chains read as joined at an orb neither of them reaches.
 * Keep it level with the 12 px the layout tests call a weld.
 */
const INK_CLEARANCE = 12;

/** Sideways link between two nodes of one station, orb edge to orb edge. */
function sameRowLink(parent: NodeSlot, child: NodeSlot): Connector {
  const L = TALENT_LAYOUT;
  const dir = child.x >= parent.x ? 1 : -1;
  return {
    parentId: parent.id,
    childId: child.id,
    points: [
      { x: parent.x + dir * L.orbR, y: parent.y },
      { x: child.x - dir * L.orbR, y: child.y },
    ],
  };
}

/**
 * Downward link: from the parent's orb edge, down its column, then across in the
 * air above the child. A drop in the child's own column is a straight line; a
 * blocked one runs down `laneX` and steps back in above the child.
 */
function dropLink(
  parent: NodeSlot,
  child: NodeSlot,
  entryY: number,
  laneX: number | null,
): Connector {
  const L = TALENT_LAYOUT;
  const childTop = child.y - L.orbR;
  const points: Point[] = [{ x: parent.x, y: parent.y + L.orbR }];
  if (laneX === null && parent.x === child.x) {
    points.push({ x: child.x, y: childTop });
  } else {
    if (laneX !== null) {
      const neckY = parent.y + L.orbR + L.connectorNeck;
      points.push(
        { x: parent.x, y: neckY },
        { x: laneX, y: neckY },
        { x: laneX, y: entryY },
      );
    } else {
      points.push({ x: parent.x, y: entryY });
    }
    points.push({ x: child.x, y: entryY }, { x: child.x, y: childTop });
  }
  return { parentId: parent.id, childId: child.id, points };
}

/**
 * Whether the parent's column below it already belongs to another orb: one
 * standing in the drop, or one beside the child in the child's own row that
 * takes its own link as a drop down this column. Either way the column is not
 * the parent's to run down to the child's entry band — the air above that orb
 * is where its own link steps in, so coming back down level with it lands an
 * elbow a stroke's width above that link's entry and the two read as one chain.
 * The drop steps aside at the neck instead.
 */
function dropBlocked(
  parent: NodeSlot,
  child: NodeSlot,
  treeNodes: readonly NodeSlot[],
  columnDrops: ReadonlySet<string>,
): boolean {
  return treeNodes.some(
    (n) =>
      n.id !== parent.id &&
      n.id !== child.id &&
      n.y > parent.y &&
      (n.y < child.y || (n.y === child.y && columnDrops.has(n.id))) &&
      Math.abs(n.x - parent.x) < TALENT_LAYOUT.orbR + 2,
  );
}

/**
 * Lanes a blocked drop can take, the child's side first: stepping back across
 * the blocked column is what draws a line over another chain. The far side, and
 * a second lane further out, are there for a gutter already spoken for.
 */
function laneCandidates(
  parent: NodeSlot,
  child: NodeSlot,
  width: number,
): number[] {
  const L = TALENT_LAYOUT;
  const side =
    child.x !== parent.x
      ? Math.sign(child.x - parent.x)
      : parent.x <= width / 2
        ? 1
        : -1;
  return [1, 2]
    .flatMap((n) => {
      const off = L.orbR + L.connectorLane * n;
      return [parent.x + side * off, parent.x - side * off];
    })
    .filter((x) => x >= L.pad && x <= width - L.pad);
}

/** Where two runs meet on one line. */
function sameInk([a1, a2]: Segment, [b1, b2]: Segment): boolean {
  const vertical = a1.x === a2.x && b1.x === b2.x;
  const horizontal = a1.y === a2.y && b1.y === b2.y;
  if (!vertical && !horizontal) return false;
  const apart = vertical ? Math.abs(a1.x - b1.x) : Math.abs(a1.y - b1.y);
  if (apart >= INK_CLEARANCE) return false;
  const [loA, hiA] = vertical ? [a1.y, a2.y] : [a1.x, a2.x];
  const [loB, hiB] = vertical ? [b1.y, b2.y] : [b1.x, b2.x];
  const gap =
    Math.min(Math.max(loA, hiA), Math.max(loB, hiB)) -
    Math.max(Math.min(loA, hiA), Math.min(loB, hiB));
  // A positive gap is an overlap; a negative one is the air between the runs.
  return gap > -INK_CLEARANCE;
}

function segmentsOf(c: Connector): Segment[] {
  return c.points.slice(1).map((p, i) => [c.points[i]!, p] as const);
}

/**
 * Whether two links would be drawn on one another. Two chains from one parent
 * may share their trunk — that is a fork, and it belongs to the parent — but no
 * other pair may, or the board shows a chain that does not exist.
 */
function sharesInk(a: Connector, b: Connector): boolean {
  if (a.parentId === b.parentId) return false;
  const theirs = segmentsOf(b);
  return segmentsOf(a).some((s) => theirs.some((t) => sameInk(s, t)));
}

/**
 * Entry tracks above a child's orb, best first: the designed air, then higher
 * up across the row's names, then one step down, tight to the orb. That last one
 * is the only way past a link already dropping into the row from above.
 */
const ENTRY_TRACKS = [0, 1, 2, 3, -1] as const;

/**
 * Every way a link can be drawn, best first: the plain elbow, then the entry
 * tracks a second run into the row can take, and any lane a blocked column
 * needs. `routeLink` picks the first that is clear of every link already drawn.
 */
function linkCandidates(
  parent: NodeSlot,
  child: NodeSlot,
  treeNodes: readonly NodeSlot[],
  width: number,
  columnDrops: ReadonlySet<string>,
  lanesAlways = false,
): Connector[] {
  const L = TALENT_LAYOUT;
  if (parent.y === child.y) return [sameRowLink(parent, child)];
  const childTop = child.y - L.orbR;
  const blocked = dropBlocked(parent, child, treeNodes, columnDrops);
  if (!blocked && parent.x === child.x && !lanesAlways) {
    return [dropLink(parent, child, childTop, null)];
  }
  const lanes =
    blocked || lanesAlways ? laneCandidates(parent, child, width) : [null];
  const neckY = parent.y + L.orbR + L.connectorNeck;
  const out: Connector[] = [];
  for (const track of ENTRY_TRACKS) {
    const entryY = childTop - (L.connectorEntry + track * L.connectorTrack);
    // Never step across level with the parent's own orb.
    if (entryY <= neckY) continue;
    for (const laneX of lanes) out.push(dropLink(parent, child, entryY, laneX));
  }
  return out;
}

/** The first way to draw a link that is clear of every link already drawn. */
function routeLink(
  parent: NodeSlot,
  child: NodeSlot,
  treeNodes: readonly NodeSlot[],
  placed: readonly Connector[],
  width: number,
  columnDrops: ReadonlySet<string>,
): Connector {
  const options = linkCandidates(parent, child, treeNodes, width, columnDrops);
  return (
    options.find((c) => !placed.some((p) => sharesInk(c, p))) ?? options[0]!
  );
}

/**
 * Nodes whose own link drops down their column. The air above such an orb is
 * spoken for: another link coming back down that column would have to squeeze
 * between the orb and its own entry, which reads as one chain.
 */
function columnDropIds(
  tree: TalentTreeDef,
  byId: ReadonlyMap<string, NodeSlot>,
): Set<string> {
  const ids = new Set<string>();
  for (const node of tree.nodes) {
    const child = byId.get(node.id);
    if (!child) continue;
    for (const req of node.requires) {
      const parent = byId.get(req.node);
      if (parent && parent.x === child.x && parent.y < child.y) {
        ids.add(child.id);
      }
    }
  }
  return ids;
}

/** A link as it is being drawn, kept beside its nodes for a re-route. */
type DrawnLink = { parent: NodeSlot; child: NodeSlot; connector: Connector };

/**
 * Two links can still land on one line, because the later one had nowhere else
 * to go. The link drawn first gives way: it is routed again over the entry
 * tracks and, if need be, out to a lane, keeping clear of every other link.
 */
function repairWelds(
  links: DrawnLink[],
  treeNodes: readonly NodeSlot[],
  width: number,
  columnDrops: ReadonlySet<string>,
): void {
  for (let round = 0; round < links.length; round++) {
    let repaired = false;
    for (let i = 0; i < links.length; i++) {
      const link = links[i]!;
      const others = links.filter((_, j) => j !== i);
      if (!others.some((o) => sharesInk(link.connector, o.connector))) continue;
      const clear = (c: Connector) =>
        !others.some((o) => sharesInk(c, o.connector));
      const free =
        linkCandidates(
          link.parent,
          link.child,
          treeNodes,
          width,
          columnDrops,
        ).find(clear) ??
        linkCandidates(
          link.parent,
          link.child,
          treeNodes,
          width,
          columnDrops,
          true,
        ).find(clear);
      if (free) {
        link.connector = free;
        repaired = true;
        break;
      }
    }
    if (!repaired) return;
  }
}

/** Every requirement link of every tree, in catalog order. */
function buildConnectors(
  catalog: TalentCatalog,
  byId: ReadonlyMap<string, NodeSlot>,
  width: number,
): Connector[] {
  const connectors: Connector[] = [];
  for (const tree of catalog.trees) {
    const treeNodes = tree.nodes
      .map((n) => byId.get(n.id))
      .filter((n): n is NodeSlot => n !== undefined);
    const columnDrops = columnDropIds(tree, byId);
    // One tree is on screen at a time, so only its own links have to stay clear.
    const links: DrawnLink[] = [];
    for (const node of tree.nodes) {
      const child = byId.get(node.id);
      if (!child) continue;
      for (const req of node.requires) {
        const parent = byId.get(req.node);
        if (!parent) continue;
        links.push({
          parent,
          child,
          connector: routeLink(
            parent,
            child,
            treeNodes,
            links.map((l) => l.connector),
            width,
            columnDrops,
          ),
        });
      }
    }
    repairWelds(links, treeNodes, width, columnDrops);
    connectors.push(...links.map((l) => l.connector));
  }
  return connectors;
}

/** A talent's seat: its station row and the column it stands in. */
type Seat = { column: number; station: number };
type Seats = Map<string, Seat>;

/**
 * What a tree's seating costs. `blocked` counts the links that must step around
 * a talent: one standing in a parent's column between it and its child, or one
 * in the child's row whose own link drops down that column. `distance` is the
 * sideways run every link needs, a same-row chain weighted so two orbs side by
 * side beat a long diagonal. `straight` breaks ties the way the eye reads the
 * board: a child under the talent that gates it.
 */
type SeatScore = { blocked: number; distance: number; straight: number };

/** The orbs whose own link drops down their column: they own the air above. */
function reservedIds(
  tree: TalentTreeDef,
  seats: ReadonlyMap<string, Seat>,
): Set<string> {
  const ids = new Set<string>();
  for (const node of tree.nodes) {
    if (reservesColumn(tree, seats, node.id)) ids.add(node.id);
  }
  return ids;
}

/** Whether a link has to step around an orb in its drop or over its entry. */
function steppedAround(
  tree: TalentTreeDef,
  seats: ReadonlyMap<string, Seat>,
  reserves: ReadonlySet<string>,
  parentId: string,
  childId: string,
): boolean {
  const parent = seats.get(parentId);
  const child = seats.get(childId);
  if (!parent || !child) return false;
  return tree.nodes.some((other) => {
    if (other.id === childId || other.id === parentId) return false;
    const at = seats.get(other.id);
    if (!at || at.column !== parent.column) return false;
    if (at.station > parent.station && at.station < child.station) return true;
    return at.station === child.station && reserves.has(other.id);
  });
}

function seatScore(
  tree: TalentTreeDef,
  seats: ReadonlyMap<string, Seat>,
): SeatScore {
  const reserves = reservedIds(tree, seats);
  let blocked = 0;
  let distance = 0;
  let straight = 0;
  for (const node of tree.nodes) {
    const child = seats.get(node.id);
    if (!child) continue;
    for (const req of node.requires) {
      const parent = seats.get(req.node);
      if (!parent) continue;
      const gap = Math.abs(parent.column - child.column);
      distance += parent.station === child.station ? 40 * gap * gap : gap * gap;
      if (gap === 0) straight++;
      // One link, one step-around: an orb in its drop is the same detour as an
      // orb over its entry, so the link is counted once however many stand there.
      if (steppedAround(tree, seats, reserves, req.node, node.id)) blocked++;
    }
  }
  return { blocked, distance, straight };
}

/** Columns of the row, nearest to `from` first: a small step, not a migration. */
function byDistance(from: number, columns: number): number[] {
  return Array.from({ length: columns }, (_, column) => column).sort(
    (a, b) => Math.abs(a - from) - Math.abs(b - from) || a - b,
  );
}

/** Whether a talent's own link drops straight down the column it stands in. */
function reservesColumn(
  tree: TalentTreeDef,
  seats: ReadonlyMap<string, Seat>,
  id: string,
): boolean {
  const node = tree.nodes.find((n) => n.id === id);
  const at = seats.get(id);
  if (!node || !at) return false;
  return node.requires.some((r) => {
    const parent = seats.get(r.node);
    return (
      !!parent && parent.column === at.column && parent.station < at.station
    );
  });
}

/** The orbs a link has to step around: a talent in its drop, or over its entry. */
function linkBlockers(
  tree: TalentTreeDef,
  seats: ReadonlyMap<string, Seat>,
  parentId: string,
  childId: string,
): string[] {
  const parent = seats.get(parentId);
  const child = seats.get(childId);
  if (!parent || !child) return [];
  const out: string[] = [];
  for (const other of tree.nodes) {
    if (other.id === parentId || other.id === childId) continue;
    const at = seats.get(other.id);
    if (!at || at.column !== parent.column) continue;
    const between = at.station > parent.station && at.station < child.station;
    const air =
      at.station === child.station && reservesColumn(tree, seats, other.id);
    if (between || air) out.push(other.id);
  }
  return out;
}

/** The talents some other talent requires: they gate a chain below them. */
function gatedIds(tree: TalentTreeDef): Set<string> {
  const ids = new Set<string>();
  for (const n of tree.nodes) {
    for (const r of n.requires) ids.add(r.node);
  }
  return ids;
}

/**
 * Stand one talent under the talent that gates it, and its own children under
 * it, so the chain reads as one drop. A seat held by a talent that gates
 * nothing is given up: that talent takes the seat just vacated, which keeps one
 * orb per column. A talent that gates another keeps its seat.
 */
function stack(
  tree: TalentTreeDef,
  seats: Seats,
  id: string,
  column: number,
  gates: ReadonlySet<string>,
): boolean {
  const at = seats.get(id);
  if (!at) return false;
  if (at.column !== column) {
    const holder = [...seats.entries()].find(
      ([other, seat]) =>
        other !== id && seat.station === at.station && seat.column === column,
    );
    if (holder) {
      if (gates.has(holder[0])) return false;
      seats.set(holder[0], { column: at.column, station: at.station });
    }
    seats.set(id, { column, station: at.station });
  }
  return tree.nodes
    .filter((n) => n.requires.some((r) => r.node === id))
    .every((child) => stack(tree, seats, child.id, column, gates));
}

/**
 * One step aside that clears a single step-around, or null. The blocker takes
 * the nearest column that works, giving up a seat nobody gates in — that talent
 * takes the vacated one — and the children it gates follow it down, so its own
 * chain keeps its straight drop. A step that would only move the step-around to
 * another link, or lengthen the board's runs, is not taken.
 */
/**
 * A step aside may take an empty seat, or swap with an immediate neighbour: a
 * talent that gates nothing gives up the seat to the blocker. Any other filled
 * seat is left alone, so a blocker never evicts a chain's parent.
 */
function openSeat(seats: ReadonlyMap<string, Seat>, at: Seat, column: number) {
  const filled = [...seats.values()].some(
    (seat) => seat.station === at.station && seat.column === column,
  );
  return !filled || Math.abs(column - at.column) <= 1;
}

/** One blocker's best step aside: the nearest column that clears a jog. */
function blockerStep(
  tree: TalentTreeDef,
  seats: Seats,
  blocker: string,
  columns: number,
  gates: ReadonlySet<string>,
  now: SeatScore,
): Seats | null {
  const at = seats.get(blocker);
  if (!at) return null;
  for (const column of byDistance(at.column, columns)) {
    if (column === at.column || !openSeat(seats, at, column)) continue;
    const candidate = new Map(seats);
    if (!stack(tree, candidate, blocker, column, gates)) continue;
    const next = seatScore(tree, candidate);
    if (next.blocked < now.blocked && next.distance <= now.distance) {
      return candidate;
    }
  }
  return null;
}

function nextClearance(
  tree: TalentTreeDef,
  seats: Seats,
  columns: number,
  gates: ReadonlySet<string>,
): Seats | null {
  const now = seatScore(tree, seats);
  for (const node of tree.nodes) {
    if (!seats.has(node.id)) continue;
    for (const req of node.requires) {
      for (const blocker of linkBlockers(tree, seats, req.node, node.id)) {
        const step = blockerStep(tree, seats, blocker, columns, gates, now);
        if (step) return step;
      }
    }
  }
  return null;
}

/**
 * Clear the links that would otherwise have to step around a talent, one at a
 * time, until no move clears one without moving it somewhere else.
 */
function settleJogs(tree: TalentTreeDef, seats: Seats, columns: number): void {
  const gates = gatedIds(tree);
  for (let moves = 0; moves < 20; moves++) {
    const next = nextClearance(tree, seats, columns, gates);
    if (!next) return;
    seats.clear();
    for (const [id, seat] of next) seats.set(id, seat);
  }
}

/**
 * The first same-row swap that scores better, or null. The lineup pass only
 * lifts a child under its parent, so a row can keep a link that pays a jog
 * where trading two of its seats would clear it.
 */
function betterSwap(
  tree: TalentTreeDef,
  seats: ReadonlyMap<string, Seat>,
  stations: number,
  now: SeatScore,
): Seats | null {
  for (let station = 1; station <= stations; station++) {
    const row = tree.nodes.filter(
      (n) => n.station === station && seats.has(n.id),
    );
    for (let i = 0; i < row.length; i++) {
      for (let j = i + 1; j < row.length; j++) {
        const a = row[i]!;
        const b = row[j]!;
        const candidate = new Map(seats);
        candidate.set(a.id, seats.get(b.id)!);
        candidate.set(b.id, seats.get(a.id)!);
        if (betterSeats(seatScore(tree, candidate), now)) return candidate;
      }
    }
  }
  return null;
}

/** Trade seats inside one row while that clears a step-around. */
function settleSwaps(
  tree: TalentTreeDef,
  seats: Seats,
  stations: number,
): void {
  for (let round = 0; round < 6; round++) {
    const next = betterSwap(tree, seats, stations, seatScore(tree, seats));
    if (!next) return;
    seats.clear();
    for (const [id, seat] of next) seats.set(id, seat);
  }
}

/** One pass: line every row up with its parents, then clear the jogs. */
function settleOnce(
  tree: TalentTreeDef,
  seats: Seats,
  stations: number,
  columns: number,
): void {
  for (let station = 1; station <= stations; station++) {
    lineupStation(tree, seats, station, columns);
  }
  settleJogs(tree, seats, columns);
  settleSwaps(tree, seats, stations);
}

/** The better of two seatings: fewer step-arounds first, then shorter runs. */
function betterSeats(a: SeatScore, b: SeatScore): boolean {
  if (a.blocked !== b.blocked) return a.blocked < b.blocked;
  return a.distance < b.distance;
}

/**
 * Seat one tree's stations, then line its rows up with their parents and settle
 * same-row chains. Returns each node's grid column.
 *
 * A row lines up against where its parents sit, and clearing a jog then moves a
 * parent, so one pass leaves a row lined up with a seat that has since moved:
 * the right column can stay with a talent whose parent left it. Passes repeat
 * while they score better, given up at the first pass that does not, so a tree
 * already settled keeps the seats it had.
 */
function placeTree(
  tree: TalentTreeDef,
  stations: number,
  columns: number,
): Map<string, { column: number; station: number }> {
  const placed = new Map<string, { column: number; station: number }>();
  for (let station = 1; station <= stations; station++) {
    const atStation = tree.nodes.filter((n) => n.station === station);
    if (!atStation.length) continue;
    for (const { id, column } of placeStation(atStation, placed, columns)) {
      placed.set(id, { column, station });
    }
  }
  settleOnce(tree, placed, stations, columns);
  for (let round = 0; round < 4; round++) {
    const candidate = new Map(placed);
    settleOnce(tree, candidate, stations, columns);
    if (!betterSeats(seatScore(tree, candidate), seatScore(tree, placed))) {
      break;
    }
    placed.clear();
    for (const [id, seat] of candidate) placed.set(id, seat);
  }
  return placed;
}

export function layoutTalentBoard(
  catalog: TalentCatalog,
  width: number,
  height: number,
): TalentBoardLayout {
  const L = TALENT_LAYOUT;
  const stations = catalog.config.rowGates.length;
  const stationCentersY = Array.from(
    { length: stations },
    (_, i) => L.boardY + L.boardPad + L.orbR + i * L.stationPitch,
  );
  const nodes: NodeSlot[] = [];
  const grid = columnGrid(catalog, width);
  const boardMid = (grid.xOf(0) + grid.xOf(grid.columns - 1)) / 2;
  for (const tree of catalog.trees) {
    const placed = placeTree(tree, stations, grid.columns);
    const treeNodes: NodeSlot[] = tree.nodes.flatMap((n) => {
      const p = placed.get(n.id);
      if (!p) return [];
      return [
        {
          id: n.id,
          station: n.station,
          x: grid.xOf(p.column),
          y: stationCentersY[n.station - 1]!,
        },
      ];
    });
    // Centre the tree's used columns as a block, so a grid with a spare column
    // on one side does not leave every row hugging the other edge.
    if (treeNodes.length) {
      const xs = treeNodes.map((n) => n.x);
      const shift = boardMid - (Math.min(...xs) + Math.max(...xs)) / 2;
      if (shift) for (const n of treeNodes) n.x += shift;
    }
    nodes.push(...treeNodes);
  }
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const connectors = buildConnectors(catalog, byId, width);
  // The frame has to clear the last row's two-line name, not just its orb.
  const boardBottom =
    stationCentersY.at(-1)! +
    L.orbR +
    L.labelDy +
    L.labelLines * L.labelLineH +
    L.boardBottomPad;
  void height;
  return { stations, boardBottom, nodes, connectors, stationCentersY };
}

export type PactRingPoint = {
  treeId: string;
  x: number;
  y: number;
};

export type PactChord = {
  pactId: string;
  from: { x: number; y: number };
  to: { x: number; y: number };
  /** The pact's gem, at its chord's midpoint so it reads on the line. */
  gem: { x: number; y: number };
};

/** Trees on the rim of an oval, one chord per pair, gem at each midpoint. */
export function layoutPactRing(
  catalog: TalentCatalog,
  width: number,
  height: number,
): {
  trees: PactRingPoint[];
  chords: PactChord[];
  center: { x: number; y: number };
} {
  const L = TALENT_LAYOUT;
  const center = { x: width / 2, y: (L.boardY + height) / 2 };
  const rx = width / 2 - L.pad - L.ringPad;
  const ry = (L.boardY + height) / 2 - L.boardY - L.ringPad;
  const n = Math.max(1, catalog.trees.length);
  const trees = catalog.trees.map((tree, i) => {
    const angle = -Math.PI / 2 + (i * 2 * Math.PI) / n;
    return {
      treeId: tree.id,
      x: center.x + Math.cos(angle) * rx,
      y: center.y + Math.sin(angle) * ry,
    };
  });
  const byTree = new Map(trees.map((t) => [t.treeId, t]));
  const chords: PactChord[] = [];
  for (const pact of catalog.pacts) {
    const a = byTree.get(pact.trees[0]);
    const b = byTree.get(pact.trees[1]);
    if (!a || !b) continue;
    chords.push({
      pactId: pact.id,
      from: { x: a.x, y: a.y },
      to: { x: b.x, y: b.y },
      // The gem rides the chord it belongs to, never a shared ring.
      gem: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    });
  }
  return { trees, chords, center };
}
