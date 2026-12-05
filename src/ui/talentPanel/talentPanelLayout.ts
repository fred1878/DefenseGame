import type { TalentCatalog } from "../../talents/talentTypes";

/**
 * Talent screen geometry in game pixels (540×1200 portrait, the same frame as
 * the Figma mockup). Pure so it can be unit tested.
 */
export const TALENT_LAYOUT = {
  pad: 16,
  headerY: 16,
  /**
   * Tall enough for the vigil pill's two lines (spent, then available) at
   * `HEADER_PILL.font`, with air above the close button.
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
   * Drop from a parent orb's edge to the requirement crossbar. It stays in
   * the gap above the name (`labelDy`), so the link is not drawn through the
   * station's labels.
   */
  connectorNeck: 5,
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
 * Header vigil pill: total spent over vigils still available. The box grows
 * with the label and stays clear of the close button.
 */
export const HEADER_PILL = {
  font: 17,
  padX: 12,
  padY: 6,
  /** Floor so a short count still reads as a two-line plate. */
  minW: 132,
  minH: 50,
  /** Air between the plate and the close button. */
  gap: 8,
} as const;

/** Plate around the header's spent / available label. */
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
   * Parent bottom → elbow → child top, drawn behind the orbs. A same-station
   * chain has two points instead: orb edge to orb edge, straight across.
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

  for (const n of atStation.filter((n) => kind(n) === "earlier")) {
    takeNearParent(n);
  }
  const free = atStation.filter((n) => kind(n) === "free");
  spreadCols(free.length, columns).forEach((want, i) => {
    const column = used.has(want) ? nearestColumn(want, used, columns) : want;
    if (column >= 0) take(free[i]!, column);
  });
  // Two passes: a row-local chain needs its parent's column first.
  for (let pass = 0; pass < 2; pass++) {
    for (const n of atStation.filter((n) => kind(n) === "row")) {
      if (!columnOf.has(n.id)) takeNearParent(n);
    }
  }
  return atStation.flatMap((n) => {
    const column = columnOf.get(n.id);
    return column === undefined ? [] : [{ id: n.id, column }];
  });
}

/** Downward elbow from a parent orb to its child, or a sideways link in one row. */
function connectorFor(
  parentId: string,
  childId: string,
  parent: NodeSlot,
  child: NodeSlot,
  width: number,
): Connector {
  const L = TALENT_LAYOUT;
  if (parent.y === child.y) {
    const dir = child.x >= parent.x ? 1 : -1;
    return {
      parentId,
      childId,
      points: [
        { x: parent.x + dir * L.orbR, y: parent.y },
        { x: child.x - dir * L.orbR, y: child.y },
      ],
    };
  }
  // Crossbar in the gap under the parent orb, above its name.
  const neckY = parent.y + L.orbR + L.connectorNeck;
  const childTop = child.y - L.orbR;
  // A same-column drop would bisect the name. Step it outside the name's
  // wrap width, toward the middle of the board so it stays on the card.
  if (parent.x === child.x) {
    const sideX = connectorSideX(parent.x, L.labelWrapW, width);
    const approachY = childTop - L.connectorNeck;
    return {
      parentId,
      childId,
      points: [
        { x: parent.x, y: parent.y + L.orbR },
        { x: parent.x, y: neckY },
        { x: sideX, y: neckY },
        { x: sideX, y: approachY },
        { x: child.x, y: approachY },
        { x: child.x, y: childTop },
      ],
    };
  }
  return {
    parentId,
    childId,
    points: [
      { x: parent.x, y: parent.y + L.orbR },
      { x: parent.x, y: neckY },
      { x: child.x, y: neckY },
      { x: child.x, y: childTop },
    ],
  };
}

/**
 * X of a same-column link's side run. `nameWidth` is the drawn label (0 uses
 * the wrap width). The run stays on the card.
 */
/**
 * Same-column links step outside the names they pass. A measured width of 0
 * (or a link that is not a same-column drop) keeps the geometry it was given.
 */
export function fitConnectorPoints(
  c: Connector,
  nodes: readonly { id: string; x: number; y: number }[],
  nameW: ReadonlyMap<string, number>,
  screenW: number,
): Connector["points"] {
  if (c.points.length < 6) return c.points;
  const parent = nodes.find((n) => n.id === c.parentId);
  const child = nodes.find((n) => n.id === c.childId);
  if (!parent || !child || parent.x !== child.x) return c.points;
  let widest = 0;
  for (const n of nodes) {
    if (n.x !== parent.x || n.y < parent.y || n.y >= child.y) continue;
    widest = Math.max(widest, nameW.get(n.id) ?? 0);
  }
  const sideX = connectorSideX(parent.x, widest, screenW);
  return c.points.map((p, i) =>
    i === 2 || i === 3 ? { x: sideX, y: p.y } : p,
  );
}

export function connectorSideX(
  parentX: number,
  nameWidth: number,
  screenW: number,
): number {
  const L = TALENT_LAYOUT;
  const half = (nameWidth > 0 ? nameWidth : L.labelWrapW) / 2;
  const dir = parentX <= screenW / 2 ? 1 : -1;
  const raw = parentX + dir * (half + 6);
  return Math.max(L.pad + 6, Math.min(screenW - L.pad - 6, raw));
}

/** Every requirement link of every tree, in catalog order. */
function buildConnectors(
  catalog: TalentCatalog,
  byId: ReadonlyMap<string, NodeSlot>,
  width: number,
): Connector[] {
  const connectors: Connector[] = [];
  for (const tree of catalog.trees) {
    for (const node of tree.nodes) {
      const child = byId.get(node.id);
      if (!child) continue;
      for (const req of node.requires) {
        const parent = byId.get(req.node);
        if (!parent) continue;
        connectors.push(connectorFor(req.node, node.id, parent, child, width));
      }
    }
  }
  return connectors;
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
    const placed = new Map<string, { x: number; column: number }>();
    const treeNodes: NodeSlot[] = [];
    for (let station = 1; station <= stations; station++) {
      const atStation = tree.nodes.filter((n) => n.station === station);
      if (!atStation.length) continue;
      const y = stationCentersY[station - 1]!;
      for (const { id, column } of placeStation(
        atStation,
        placed,
        grid.columns,
      )) {
        const x = grid.xOf(column);
        treeNodes.push({ id, station, x, y });
        placed.set(id, { x, column });
      }
    }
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
  /** The pact's gem, on one of the two inner rings (chords still cross). */
  gem: { x: number; y: number };
};

/**
 * Gems for `count` pacts on two concentric rings inside the tree rim. With 21
 * pairs (seven trees) the chord midpoints all crowd the centre, so the gems get
 * their own rings with even spacing instead.
 */
function pactGems(
  count: number,
  center: { x: number; y: number },
  rx: number,
  ry: number,
): Array<{ x: number; y: number }> {
  const outerCount = Math.ceil(count / 2);
  return Array.from({ length: count }, (_, i) => {
    const inner = i >= outerCount;
    const onRing = inner ? count - outerCount : outerCount;
    const k = inner ? i - outerCount : i;
    // Half a step off the vertical axis, so no gem sits on top of the rim
    // tree's own label, and the inner ring is staggered against the outer.
    const angle =
      -Math.PI / 2 +
      (k * 2 * Math.PI) / Math.max(1, onRing) +
      Math.PI / Math.max(1, onRing);
    const scale = inner ? 0.42 : 0.72;
    return {
      x: center.x + Math.cos(angle) * rx * scale,
      y: center.y + Math.sin(angle) * ry * scale,
    };
  });
}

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
  const gems = pactGems(catalog.pacts.length, center, rx, ry);
  const chords: PactChord[] = [];
  catalog.pacts.forEach((pact, i) => {
    const a = byTree.get(pact.trees[0]);
    const b = byTree.get(pact.trees[1]);
    const gem = gems[i];
    if (!a || !b || !gem) return;
    chords.push({
      pactId: pact.id,
      from: { x: a.x, y: a.y },
      to: { x: b.x, y: b.y },
      gem,
    });
  });
  return { trees, chords, center };
}
