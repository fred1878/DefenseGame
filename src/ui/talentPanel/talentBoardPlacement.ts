import type { TalentCatalog, TalentTreeDef } from "../../talents/talentTypes";
import {
  columnGrid,
  placeStation,
  type NodeSlot,
  type TalentBoardLayout,
} from "./talentBoardGrid";
import { buildConnectors } from "./talentBoardLinks";
import { TALENT_LAYOUT } from "./talentLayoutMetrics";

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
  /* v8 ignore next -- a row holds no more talents than the widest row gives columns */
  if (!best) return;
  for (const [id, column] of best) placed.set(id, { column, station });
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
  /* v8 ignore next -- seatScore asks only about links whose two ends are seated */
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
  /* v8 ignore next -- every talent of a seated row is in the map */
  if (!at) return false;
  /* v8 ignore next -- a blocker's child starts in another column, so the move always runs */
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
  /* v8 ignore next -- blockerStep is only called for a blocker it just read from the seats */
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
