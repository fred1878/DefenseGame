/**
 * Overlapping unique sets for the codex: a set is a list of unique ids and a
 * gold reward paid once per run. One unique may sit in more than one set, so
 * the lists are many-to-many and a found card can name every set it completes.
 *
 * The data is authored here rather than in `items.json` because these sets are
 * a collection rule, not an equipped-gear rule: they never grant stats, and
 * nothing about them is stored on an item.
 */
export type UniqueSetDef = {
  id: string;
  name: string;
  /** Unique ids; a unique may sit in more than one set. */
  members: readonly string[];
  /** Gold paid once per run, when every member is found. */
  reward: number;
};

export const UNIQUE_SETS: readonly UniqueSetDef[] = [
  {
    id: "embers",
    name: "Emberwake",
    members: [
      "emberbrand",
      "cinder_blade",
      "ember_charm",
      "emberglass_lens",
      "cinderweave_grips",
    ],
    reward: 250,
  },
  {
    id: "north_wall",
    name: "North Wall",
    members: [
      "stonebound_plate",
      "bulwark_plate",
      "heart_of_the_wall",
      "worldsplitter",
    ],
    reward: 400,
  },
  {
    id: "storm",
    name: "Stormbound",
    members: [
      "stormcallers_loop",
      "stormcaller_band",
      "static_cuff",
      "stormward_plate",
    ],
    reward: 350,
  },
  {
    id: "reactions",
    name: "Primal Reactions",
    members: [
      "emberglass_lens",
      "cinderweave_grips",
      "hoarfrost_idol",
      "rimeglass_bead",
    ],
    reward: 250,
  },
];

/** Unique id → the sets it belongs to, built once from the authored lists. */
const BY_UNIQUE = new Map<string, UniqueSetDef[]>();
for (const set of UNIQUE_SETS) {
  for (const id of set.members) {
    const rows = BY_UNIQUE.get(id) ?? [];
    rows.push(set);
    BY_UNIQUE.set(id, rows);
  }
}

/** The sets one unique belongs to (empty for a unique in no set). */
export function setsForUnique(uniqueId: string): readonly UniqueSetDef[] {
  return BY_UNIQUE.get(uniqueId) ?? [];
}

export type UniqueSetStatus = {
  id: string;
  name: string;
  memberIds: readonly string[];
  found: number;
  total: number;
  complete: boolean;
  reward: number;
};

/** Every set's progress, from the unique ids a run has found. */
export function uniqueSetStatus(found: ReadonlySet<string>): UniqueSetStatus[] {
  return UNIQUE_SETS.map((set) => {
    const count = set.members.filter((id) => found.has(id)).length;
    return {
      id: set.id,
      name: set.name,
      memberIds: set.members,
      found: count,
      total: set.members.length,
      complete: count === set.members.length,
      reward: set.reward,
    };
  });
}
