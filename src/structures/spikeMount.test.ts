import { describe, expect, it } from "vitest";
import { useStructuresFixture } from "../test/structuresFixture";
import { validatePlacement } from "./placement";
import {
  attachSpikes,
  attachedSpikeUids,
  canMountSpike,
  dropUnmountedLayoutSpikes,
  isLivingAnchor,
  isSpikeAnchorType,
  pickSpikeAnchor,
  type MountItem,
} from "./spikeMount";
import { getStructuresConfig } from "./structuresConfig";
import type { PlacedStructure, StructureTypeId } from "./structureTypes";

useStructuresFixture();

const cfg = () => getStructuresConfig();

const at = (
  uid: string,
  typeId: StructureTypeId,
  tileX: number,
  tileY: number,
  over: Partial<MountItem & { anchorUid?: string }> = {},
): MountItem & { anchorUid?: string } => ({
  uid,
  typeId,
  tileX,
  tileY,
  hp: typeId === "spike_trap" ? 0 : 100,
  ...over,
});

describe("spike mounting", () => {
  it("counts every player-built solid as an anchor, never traps", () => {
    for (const t of [
      "palisade",
      "wall",
      "powder_keg",
      "arrow_turret",
      "ballista",
      "catapult",
    ] as const) {
      expect(isSpikeAnchorType(cfg(), t), t).toBe(true);
    }
    expect(isSpikeAnchorType(cfg(), "spike_trap")).toBe(false);
    expect(isSpikeAnchorType(cfg(), "tar_pit")).toBe(false);
  });

  it("a ruin or a solid at 0 HP is not a living anchor", () => {
    expect(isLivingAnchor(cfg(), at("a", "wall", 1, 6))).toBe(true);
    expect(isLivingAnchor(cfg(), at("a", "wall", 1, 6, { ruined: true }))).toBe(
      false,
    );
    expect(isLivingAnchor(cfg(), at("a", "wall", 1, 6, { hp: 0 }))).toBe(false);
  });

  it("only mounts beside a living solid structure, on its four sides", () => {
    const wall = at("w", "palisade", 3, 6);
    expect(canMountSpike(cfg(), [wall], 3, 7)).toBe(true);
    expect(canMountSpike(cfg(), [wall], 4, 6)).toBe(true);
    expect(canMountSpike(cfg(), [wall], 4, 7)).toBe(false); // diagonal
    expect(canMountSpike(cfg(), [wall], 3, 8)).toBe(false);
    expect(canMountSpike(cfg(), [], 0, 6)).toBe(false); // field edge
    expect(
      canMountSpike(cfg(), [at("w", "palisade", 3, 6, { ruined: true })], 3, 7),
    ).toBe(false);
    expect(canMountSpike(cfg(), [at("t", "tar_pit", 3, 6)], 3, 7)).toBe(false);
  });

  it("mounts on the footprint of a 2x2 siege engine", () => {
    const engine = at("b", "ballista", 3, 6);
    expect(pickSpikeAnchor(cfg(), [engine], 5, 7)).toBe("b");
    expect(pickSpikeAnchor(cfg(), [engine], 4, 8)).toBe("b");
    expect(pickSpikeAnchor(cfg(), [engine], 5, 8)).toBeNull();
  });

  it("prefers a gap flank, then a palisade or wall, then north east south west", () => {
    // Gap flank: solids west and east of the spike beat the turret to the north.
    const flank = [
      at("n", "arrow_turret", 3, 5),
      at("w", "arrow_turret", 2, 6),
      at("e", "powder_keg", 4, 6),
    ];
    expect(pickSpikeAnchor(cfg(), flank, 3, 6)).toBe("e");
    // No flank: the palisade to the south beats the turret to the north.
    const wallWins = [at("n", "arrow_turret", 3, 5), at("s", "wall", 3, 7)];
    expect(pickSpikeAnchor(cfg(), wallWins, 3, 6)).toBe("s");
    // Same class: north before east before south before west.
    const order = [
      at("w", "palisade", 2, 6),
      at("s", "palisade", 3, 7),
      at("e", "palisade", 4, 6),
    ];
    expect(pickSpikeAnchor(cfg(), order, 3, 6)).toBe("e");
    expect(
      pickSpikeAnchor(cfg(), [...order, at("n", "palisade", 3, 5)], 3, 6),
    ).toBe("n");
    // Two flanks of the same class: the earlier side wins.
    const cross = [
      at("n", "wall", 3, 5),
      at("s", "wall", 3, 7),
      at("e", "wall", 4, 6),
      at("w", "wall", 2, 6),
    ];
    expect(pickSpikeAnchor(cfg(), cross, 3, 6)).toBe("n");
  });

  it("lists the spikes mounted on one anchor", () => {
    const list = [
      { uid: "w", typeId: "palisade" as const },
      { uid: "a", typeId: "spike_trap" as const, anchorUid: "w" },
      { uid: "b", typeId: "spike_trap" as const, anchorUid: "x" },
      { uid: "c", typeId: "spike_trap" as const },
      { uid: "d", typeId: "tar_pit" as const, anchorUid: "w" },
    ];
    expect(attachedSpikeUids(list, "w")).toEqual(["a"]);
  });

  it("keeps a valid anchor, re-mounts a stale one, and drops the rest", () => {
    const list = [
      at("w1", "palisade", 2, 6),
      at("w2", "palisade", 4, 6),
      at("keep", "spike_trap", 3, 6, { anchorUid: "w2" }),
      at("stale", "spike_trap", 2, 7, { anchorUid: "gone" }),
      at("far", "spike_trap", 7, 12),
      at("ruin", "spike_trap", 7, 14, { ruined: true }),
      at("dead", "palisade", 6, 12, { hp: 0 }),
    ];
    const r = attachSpikes(cfg(), list);
    const byUid = new Map(r.structures.map((s) => [s.uid, s]));
    expect(byUid.get("keep")?.anchorUid).toBe("w2");
    expect(byUid.get("stale")?.anchorUid).toBe("w1");
    expect(r.dropped.map((s) => s.uid)).toEqual(["far", "ruin"]);
    expect(byUid.get("w1")?.anchorUid).toBeUndefined();
  });

  it("drops layout spikes that touch no solid structure", () => {
    const items = [
      { typeId: "spike_trap" as const, tileX: 3, tileY: 7 },
      { typeId: "palisade" as const, tileX: 3, tileY: 6 },
      { typeId: "spike_trap" as const, tileX: 7, tileY: 12 },
      { typeId: "tar_pit" as const, tileX: 0, tileY: 12 },
    ];
    expect(dropUnmountedLayoutSpikes(cfg(), items).map((s) => s.tileY)).toEqual(
      [7, 6, 12],
    );
  });

  it("refuses a spike trap in open ground with a clear reason", () => {
    const rules = { yardLevel: 1, sandbox: false };
    expect(
      validatePlacement(cfg(), rules, [], {
        typeId: "spike_trap",
        tileX: 3,
        tileY: 12,
      }),
    ).toBe("needsWall");
    const wall: PlacedStructure = {
      uid: "w",
      typeId: "palisade",
      tileX: 3,
      tileY: 11,
      level: 1,
      hp: 120,
    };
    expect(
      validatePlacement(cfg(), rules, [wall], {
        typeId: "spike_trap",
        tileX: 3,
        tileY: 12,
      }),
    ).toBeNull();
  });
});
