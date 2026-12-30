import { describe, expect, it } from "vitest";
import { createNewSave } from "../core/save/GameState";
import type { SaveGame } from "../core/save/saveTypes";
import { FortifyController } from "./fortifyController";
import { placementErrorText } from "./placement";
import {
  moveProblem,
  moveStructure,
  placeStructure,
  rebuildStructure,
  sellStructure,
  structureSellRefund,
} from "./structureEconomy";
import { getStructuresConfig } from "./structuresConfig";
import type { PlacedStructure } from "./structureTypes";
import { useStructuresFixture } from "../test/structuresFixture";

useStructuresFixture();

const cfg = () => getStructuresConfig();

const wall = (uid: string, tileX: number, tileY: number): PlacedStructure => ({
  uid,
  typeId: "palisade",
  tileX,
  tileY,
  level: 1,
  hp: 120,
});

const spike = (
  uid: string,
  tileX: number,
  tileY: number,
  anchorUid?: string,
  over: Partial<PlacedStructure> = {},
): PlacedStructure => ({
  uid,
  typeId: "spike_trap",
  tileX,
  tileY,
  level: 1,
  hp: 0,
  charges: 12,
  ...(anchorUid === undefined ? {} : { anchorUid }),
  ...over,
});

function layout(structures: PlacedStructure[], gold = 500): SaveGame {
  const save = createNewSave();
  return {
    ...save,
    gold,
    buildings: { ...save.buildings, yard: 3 },
    defense: { ...save.defense, structures },
  };
}

const find = (save: SaveGame, uid: string) =>
  save.defense.structures.find((s) => s.uid === uid);

describe("wall-mounted spike traps in Fortify", () => {
  it("refuses a spike in open ground and mounts one beside a wall", () => {
    const save = layout([wall("w", 2, 8)]);
    const open = placeStructure(cfg(), save, "spike_trap", 6, 12);
    expect(open.ok).toBe(false);
    expect(open.message).toBe("Spike traps must go beside a wall");
    expect(open.message).toBe(placementErrorText("needsWall"));
    const beside = placeStructure(cfg(), save, "spike_trap", 2, 9);
    expect(beside.ok).toBe(true);
    if (!beside.ok) return;
    expect(find(beside.save, beside.uid)?.anchorUid).toBe("w");
  });

  it("selling a wall also sells its mounted spikes, each at its own refund", () => {
    const save = layout(
      [
        wall("w", 2, 8),
        spike("a", 2, 9, "w"),
        spike("b", 3, 8, "w"),
        spike("c", 6, 9, "x"),
      ],
      0,
    );
    const ctl = new FortifyController(cfg(), save, () => {});
    ctl.select("w");
    const expected =
      structureSellRefund(cfg(), wall("w", 2, 8)) +
      2 * structureSellRefund(cfg(), spike("a", 2, 9));
    expect(ctl.sellRefund()).toBe(expected);
    const r = sellStructure(cfg(), save, "w");
    expect(r.ok).toBe(true);
    expect(r.save.gold).toBe(expected);
    expect(r.message).toBe(
      `Sold for ${expected}g (with 2 mounted spike traps)`,
    );
    expect(r.save.defense.structures.map((s) => s.uid)).toEqual(["c"]);
    const one = sellStructure(
      cfg(),
      layout([wall("w", 2, 8), spike("a", 2, 9, "w")]),
      "w",
    );
    expect(one.message).toContain("with 1 mounted spike trap)");
  });

  it("selling a spike alone leaves its wall", () => {
    const r = sellStructure(
      cfg(),
      layout([wall("w", 2, 8), spike("a", 2, 9, "w")]),
      "a",
    );
    expect(r.save.defense.structures.map((s) => s.uid)).toEqual(["w"]);
  });

  it("moving a wall carries its mounted spikes along", () => {
    const save = layout([wall("w", 2, 8), spike("a", 2, 9, "w")]);
    const r = moveStructure(cfg(), save, "w", 5, 8);
    expect(r.ok).toBe(true);
    expect(r.message).toBe("Moved with 1 mounted spike trap");
    expect(find(r.save, "w")).toMatchObject({ tileX: 5, tileY: 8 });
    expect(find(r.save, "a")).toMatchObject({
      tileX: 5,
      tileY: 9,
      anchorUid: "w",
    });
    const plain = moveStructure(cfg(), save, "w", 5, 12);
    expect(plain.message).toBe("Moved with 1 mounted spike trap");
  });

  it("refuses to move a wall where a mounted spike cannot follow", () => {
    const save = layout([
      wall("w", 2, 8),
      spike("a", 2, 9, "w"),
      wall("o", 5, 10),
    ]);
    expect(moveProblem(cfg(), save, "w", 5, 9)).toBe("spikeFollow");
    const r = moveStructure(cfg(), save, "w", 5, 9);
    expect(r.ok).toBe(false);
    expect(r.message).toBe("A mounted spike trap can't follow");
    expect(moveProblem(cfg(), save, "zz", 5, 9)).toBeNull();
    // The wall's own destination problem wins when the wall itself is blocked.
    expect(moveProblem(cfg(), save, "w", 5, 10)).toBe("heroClearing");
  });

  it("moving a spike re-mounts it on the wall beside its new tile", () => {
    const save = layout([
      wall("w1", 2, 8),
      wall("w2", 6, 8),
      spike("a", 2, 9, "w1"),
    ]);
    const r = moveStructure(cfg(), save, "a", 6, 9);
    expect(r.ok).toBe(true);
    expect(find(r.save, "a")?.anchorUid).toBe("w2");
    const open = moveStructure(cfg(), save, "a", 6, 12);
    expect(open.ok).toBe(false);
    expect(open.message).toBe("Spike traps must go beside a wall");
  });

  it("a spike ruin rebuilds only beside a standing wall", () => {
    const lost = layout([
      wall("w", 2, 8),
      spike("a", 2, 9, "w", { ruined: true }),
    ]);
    const ok = rebuildStructure(cfg(), lost, "a");
    expect(ok.ok).toBe(true);
    expect(find(ok.save, "a")?.anchorUid).toBe("w");
    expect(find(ok.save, "a")?.ruined).toBeUndefined();
    const orphan = layout([
      { ...wall("w", 2, 8), hp: 0, ruined: true },
      spike("a", 2, 9, "w", { ruined: true }),
    ]);
    const no = rebuildStructure(cfg(), orphan, "a");
    expect(no.ok).toBe(false);
    expect(no.message).toBe("Spike traps must go beside a wall");
  });
});

describe("moving a wall with two mounted spikes", () => {
  it("names both spikes in the move message", () => {
    const save = layout([
      wall("w", 2, 8),
      spike("a", 2, 9, "w"),
      spike("b", 3, 8, "w"),
    ]);
    const r = moveStructure(cfg(), save, "w", 5, 8);
    expect(r.ok).toBe(true);
    expect(r.message).toBe("Moved with 2 mounted spike traps");
    expect(find(r.save, "b")).toMatchObject({ tileX: 6, tileY: 8 });
  });
});
