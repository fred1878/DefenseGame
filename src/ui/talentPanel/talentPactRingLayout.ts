import type { TalentCatalog } from "../../talents/talentTypes";
import { TALENT_LAYOUT } from "./talentLayoutMetrics";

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
