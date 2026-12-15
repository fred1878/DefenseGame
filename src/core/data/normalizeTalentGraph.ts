/**
 * Tree-level checks on a loaded talent catalog: unique node ids, a station the
 * row gates can open, one attunement row per tier, chains that only point down
 * the same tree, and a `requires` graph with no loop.
 */
import type {
  TalentConfig,
  TalentNodeDef,
  TalentRequirement,
  TalentTreeDef,
} from "../../talents/talentTypes";
import { ATTUNEMENT_TIERS } from "../../talents/talentTypes";
import { ConfigLoadError } from "./configValidation";

type NodeIndex = Map<string, { station: number; treeId: string }>;

/** Tree-level checks, and the id index every chain is resolved against. */
export function indexNodes(
  trees: TalentTreeDef[],
  config: TalentConfig,
): NodeIndex {
  const ids: NodeIndex = new Map();
  for (const tree of trees) {
    requireAttunement(tree);
    const groups = new Map<string, number>();
    for (const node of tree.nodes) {
      requireKnownStation(node, config, ids);
      indexGroup(node, groups);
      ids.set(node.id, { station: node.station, treeId: tree.id });
    }
  }
  return ids;
}

function requireAttunement(tree: TalentTreeDef): void {
  if (tree.attunement.length === ATTUNEMENT_TIERS) return;
  throw new ConfigLoadError(
    `Tree ${tree.id} lists ${tree.attunement.length} attunement tiers, expected ${ATTUNEMENT_TIERS}`,
  );
}

function requireKnownStation(
  node: TalentNodeDef,
  config: TalentConfig,
  ids: NodeIndex,
): void {
  if (ids.has(node.id)) {
    throw new ConfigLoadError(`Duplicate talent id ${node.id}`);
  }
  if (node.station <= config.rowGates.length) return;
  throw new ConfigLoadError(
    `Talent ${node.id} sits at station ${node.station} but config.rowGates lists ${config.rowGates.length}`,
  );
}

/** A pick-one group must stay on one station, or it would lock two rows at once. */
function indexGroup(node: TalentNodeDef, groups: Map<string, number>): void {
  if (!node.group) return;
  const seen = groups.get(node.group);
  if (seen !== undefined && seen !== node.station) {
    throw new ConfigLoadError(
      `Pick-one group ${node.group} spans stations ${seen} and ${node.station}`,
    );
  }
  groups.set(node.group, node.station);
}

/**
 * Chains point down the same tree: a parent may sit on the child's station or a
 * lower one, never below it. Same-station links are what make the dependency
 * graph possibly cyclic, so `requireAcyclic` runs after this.
 */
export function validateChains(trees: TalentTreeDef[], ids: NodeIndex): void {
  for (const tree of trees) {
    for (const node of tree.nodes) {
      for (const req of node.requires) {
        requireChainParent(tree, node, req, ids);
      }
    }
  }
}

function requireChainParent(
  tree: TalentTreeDef,
  node: TalentNodeDef,
  req: TalentRequirement,
  ids: NodeIndex,
): void {
  const parent = ids.get(req.node);
  if (!parent) {
    throw new ConfigLoadError(`Talent ${node.id} requires unknown ${req.node}`);
  }
  if (parent.treeId !== tree.id) {
    throw new ConfigLoadError(
      `Talent ${node.id} requires ${req.node} from another tree`,
    );
  }
  if (parent.station > node.station) {
    throw new ConfigLoadError(
      `Talent ${node.id} requires ${req.node} at station ${parent.station}, which is below station ${node.station}`,
    );
  }
}

/** Same-station chains can loop; every tree's `requires` graph must stay acyclic. */
export function requireAcyclic(trees: TalentTreeDef[]): void {
  for (const tree of trees) {
    const byId = new Map(tree.nodes.map((n) => [n.id, n]));
    const state = new Map<string, "visiting" | "done">();
    const visit = (id: string): void => {
      const seen = state.get(id);
      if (seen === "done") return;
      if (seen === "visiting") {
        throw new ConfigLoadError(`Talent ${id} has a dependency cycle`);
      }
      state.set(id, "visiting");
      for (const req of byId.get(id)?.requires ?? []) visit(req.node);
      state.set(id, "done");
    };
    for (const node of tree.nodes) visit(node.id);
  }
}
