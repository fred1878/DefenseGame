import {
  cellBlockedByMask,
  cellToWorldCenter,
  markPeerBlockedCells,
  type NavGrid,
  type NavPeerAgent,
  type NavScratch,
  navScratch,
  nearestWalkableWhere,
  resetNavScratch,
  worldToCell,
} from "./grid";

export type PathPoint = { x: number; y: number };

export type PathFindResult = {
  path: PathPoint[];
  /** False when A* exhausts without reaching the goal cell (fallback points at nearest walkable to goal). */
  reachedGoal: boolean;
};

const NEIGHBORS = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
] as const;

/** Historical diagonal cost — keep it, `Math.SQRT2` changes tie-breaks and paths. */
// biome-ignore lint/suspicious/noApproximativeNumericConstant: keep the historical diagonal cost; Math.SQRT2 would change tie-breaks and enemy paths
const DIAGONAL_COST = 1.414;

function heuristic(col: number, row: number, gc: number, gr: number): number {
  return Math.abs(col - gc) + Math.abs(row - gr);
}

/**
 * Min-heap order: lowest f, earliest insertion on ties. Deterministic; where
 * the old stable sort broke a tie differently it yields an equal-cost path.
 */
function heapLess(s: NavScratch, a: number, b: number): boolean {
  const fa = s.fScore[a]!;
  const fb = s.fScore[b]!;
  if (fa !== fb) return fa < fb;
  return s.openOrder[a]! < s.openOrder[b]!;
}

function heapSwap(s: NavScratch, i: number, j: number): void {
  const a = s.heap[i]!;
  const b = s.heap[j]!;
  s.heap[i] = b;
  s.heap[j] = a;
  s.heapPos[a] = j;
  s.heapPos[b] = i;
}

function siftUp(s: NavScratch, from: number): void {
  let i = from;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (!heapLess(s, s.heap[i]!, s.heap[parent]!)) return;
    heapSwap(s, i, parent);
    i = parent;
  }
}

function siftDown(s: NavScratch, from: number): void {
  let i = from;
  for (;;) {
    const left = i * 2 + 1;
    if (left >= s.heapLength) return;
    const right = left + 1;
    const best =
      right < s.heapLength && heapLess(s, s.heap[right]!, s.heap[left]!)
        ? right
        : left;
    if (!heapLess(s, s.heap[best]!, s.heap[i]!)) return;
    heapSwap(s, i, best);
    i = best;
  }
}

/** Push a cell, or sift it up after its f dropped (decrease-key). */
function heapPush(s: NavScratch, node: number): void {
  const slot = s.heapPos[node]!;
  if (slot >= 0) {
    siftUp(s, slot);
    return;
  }
  s.pushSeq += 1;
  s.openOrder[node] = s.pushSeq;
  const i = s.heapLength;
  s.heapLength = i + 1;
  s.heap[i] = node;
  s.heapPos[node] = i;
  siftUp(s, i);
}

function heapPop(s: NavScratch): number {
  const root = s.heap[0]!;
  s.heapLength -= 1;
  const last = s.heap[s.heapLength]!;
  s.heapPos[root] = -1;
  if (s.heapLength > 0) {
    s.heap[0] = last;
    s.heapPos[last] = 0;
    siftDown(s, 0);
  }
  return root;
}

/** Record a cell as written this call (reset clearing is O(touched)). */
function touchCell(s: NavScratch, idx: number): void {
  if (s.nodeStamp[idx] === s.stamp) return;
  s.nodeStamp[idx] = s.stamp;
  s.touched[s.touchedCount] = idx;
  s.touchedCount += 1;
}

function relaxNeighbors(
  grid: NavGrid,
  s: NavScratch,
  current: number,
  goalCol: number,
  goalRow: number,
  isBlocked: (col: number, row: number) => boolean,
): void {
  const col = current % grid.cols;
  const row = (current - col) / grid.cols;
  const gCur = s.gScore[current]!;
  for (const [dc, dr] of NEIGHBORS) {
    const nc = col + dc;
    const nr = row + dr;
    if (isBlocked(nc, nr)) continue;
    const diagonal = dc !== 0 && dr !== 0;
    if (diagonal && (isBlocked(col + dc, row) || isBlocked(col, row + dr))) {
      continue;
    }
    const neighbor = nr * grid.cols + nc;
    const gNei = s.gScore[neighbor]!;
    const tentative = gCur + (diagonal ? DIAGONAL_COST : 1);
    if (tentative >= gNei) continue;
    touchCell(s, neighbor);
    s.gScore[neighbor] = tentative;
    // Float32 rounding can leave the stored cost unchanged; re-pushing then
    // would expand the same cell forever without making progress.
    if (!(s.gScore[neighbor]! < gNei)) continue;
    s.cameFrom[neighbor] = current;
    s.fScore[neighbor] = tentative + heuristic(nc, nr, goalCol, goalRow);
    heapPush(s, neighbor);
  }
}

function buildPath(grid: NavGrid, s: NavScratch, goalIdx: number): PathPoint[] {
  let count = 0;
  for (let idx = goalIdx; idx !== -1; idx = s.cameFrom[idx]!) count += 1;
  const path: PathPoint[] = new Array(count);
  let idx = goalIdx;
  for (let i = count - 1; i >= 0; i--) {
    const col = idx % grid.cols;
    const row = (idx - col) / grid.cols;
    path[i] = cellToWorldCenter(grid, col, row);
    idx = s.cameFrom[idx]!;
  }
  return path;
}

export function findPath(
  grid: NavGrid,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  peerAgents?: readonly NavPeerAgent[],
  agentClearancePx?: number,
): PathFindResult {
  const startCell = worldToCell(grid, startX, startY);
  const goalCell = worldToCell(grid, goalX, goalY);
  if (!startCell || !goalCell) {
    return { path: [], reachedGoal: false };
  }
  const s = navScratch(grid);
  resetNavScratch(s);
  markPeerBlockedCells(
    grid,
    peerAgents,
    agentClearancePx ?? grid.clearancePx,
    s,
  );
  const isBlocked = (col: number, row: number): boolean =>
    cellBlockedByMask(grid, col, row, s);

  const start = nearestWalkableWhere(
    grid,
    startCell.col,
    startCell.row,
    isBlocked,
  );
  const goal = nearestWalkableWhere(
    grid,
    goalCell.col,
    goalCell.row,
    isBlocked,
  );

  const startIdx = start.row * grid.cols + start.col;
  const goalIdx = goal.row * grid.cols + goal.col;
  touchCell(s, startIdx);
  s.gScore[startIdx] = 0;
  s.fScore[startIdx] = heuristic(start.col, start.row, goal.col, goal.row);
  s.cameFrom[startIdx] = -1;
  heapPush(s, startIdx);

  while (s.heapLength > 0) {
    const current = heapPop(s);
    if (current === goalIdx) {
      return { path: buildPath(grid, s, current), reachedGoal: true };
    }
    relaxNeighbors(grid, s, current, goal.col, goal.row, isBlocked);
  }

  const goalWorld = cellToWorldCenter(grid, goal.col, goal.row);
  return { path: [goalWorld], reachedGoal: false };
}
