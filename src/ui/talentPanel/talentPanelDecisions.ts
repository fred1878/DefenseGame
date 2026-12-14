import type { EconomyPolicy } from "../../core/economyPolicy";
import { lockLine } from "../../talents/talentText";
import { canLearn, canResetTalents } from "../../talents/talentLearning";
import {
  findTalent,
  nodeState,
  talentParents,
  talentRank,
} from "../../talents/talentRanks";
import type {
  SaveTalents,
  TalentCatalog,
  TalentTreeDef,
} from "../../talents/talentTypes";

/** Which half of the screen a paint came from. */
export type TalentView = "tree" | "pacts";

/** A tree opens on its station-1 node, or its first node when it has no gate. */
export function firstNodeId(tree: TalentTreeDef): string {
  return tree.nodes.find((n) => n.station === 1)?.id ?? tree.nodes[0]?.id ?? "";
}

/** The node a tree opens on, or null when the catalog has no such tree. */
export function treeFirstNode(
  catalog: TalentCatalog,
  treeId: string,
): string | null {
  const tree = catalog.trees.find((t) => t.id === treeId);
  return tree ? firstNodeId(tree) : null;
}

/**
 * The status line under the card when a node's parents are unmet: naming the
 * first one is the cheap answer to "where do I go?". Empty when the node is
 * reachable or unknown.
 */
export function prereqHint(
  catalog: TalentCatalog,
  talents: SaveTalents,
  nodeId: string,
): string {
  const loc = findTalent(catalog, nodeId);
  if (!loc || nodeState(catalog, talents, loc) !== "prereqLocked") return "";
  const unmet = talentParents(catalog, loc.node).find(
    (p) => talentRank(talents, p.node.id) < p.minRank,
  );
  return unmet ? `Needs ${unmet.node.name}` : "";
}

/**
 * Why a Learn tap was refused, for the status line. A dry purse says nothing:
 * the header plate already carries the count.
 */
export function learnRefusalText(
  catalog: TalentCatalog,
  talents: SaveTalents,
  nodeId: string,
  freePoints: number,
): string {
  if (freePoints < 1) return "";
  const loc = findTalent(catalog, nodeId);
  // `lockLine` answers with text for every locked node, and this runs only for
  // a node the tap reached.
  /* v8 ignore next -- lockLine always returns a line here */
  return loc ? (lockLine(catalog, talents, loc) ?? "") : "";
}

/** Everything a repaint draws, so an unchanged screen can keep its paint. */
export type TalentPaintKeyInput = {
  view: TalentView;
  treeId: string;
  nodeId: string;
  pactId: string;
  resetArmed: boolean;
  talents: SaveTalents;
  free: number;
  artReady: boolean;
};

/** One action button, as the repaint draws it. */
export type TalentButtonState = {
  label: string;
  visible: boolean;
  enabled: boolean;
};

/**
 * Learn and reset buttons: what each says and whether a tap would do anything.
 * The greyed state is the panel's own alpha, so this stays a plain answer.
 */
export function talentActionState(
  catalog: TalentCatalog,
  talents: SaveTalents,
  input: {
    view: TalentView;
    tree: TalentTreeDef;
    nodeId: string;
    resetArmed: boolean;
    policy?: EconomyPolicy;
  },
): { learn: TalentButtonState; reset: TalentButtonState } {
  const loc = findTalent(catalog, input.nodeId);
  const maxed = loc
    ? talentRank(talents, loc.node.id) >= loc.node.maxRank
    : true;
  return {
    learn: {
      label: maxed ? "MAXED" : "LEARN · 1 VIGIL",
      visible: input.view === "tree" && input.tree.nodes.length > 0,
      enabled: loc
        ? canLearn(catalog, talents, loc.node.id, input.policy)
        : false,
    },
    reset: {
      label: input.resetArmed ? "CONFIRM RESET" : "RESET · FREE",
      enabled: canResetTalents(talents),
      visible: true,
    },
  };
}

export function talentPaintKey(input: TalentPaintKeyInput): string {
  return JSON.stringify({
    view: input.view,
    tree: input.treeId,
    node: input.nodeId,
    pact: input.pactId,
    reset: input.resetArmed,
    ranks: input.talents.ranks,
    earned: input.talents.earned,
    free: input.free,
    art: input.artReady,
  });
}
