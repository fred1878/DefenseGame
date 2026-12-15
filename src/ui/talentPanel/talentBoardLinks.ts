import type { TalentCatalog, TalentTreeDef } from "../../talents/talentTypes";
import type { Connector, NodeSlot } from "./talentBoardGrid";
import { TALENT_LAYOUT } from "./talentLayoutMetrics";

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
      /* v8 ignore next -- a shipped tree's overlap always has a clear route */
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
export function buildConnectors(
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
