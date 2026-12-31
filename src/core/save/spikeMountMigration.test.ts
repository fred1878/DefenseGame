import { describe, expect, it } from "vitest";
import { migrateRawSave } from "./migrations";
import { SAVE_VERSION } from "./saveTypes";
import { structureSellRefund } from "../../structures/structureEconomy";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { useStructuresFixture } from "../../test/structuresFixture";

useStructuresFixture();

type Raw = Record<string, unknown>;

const migrate = (save: Raw) => {
  const r = migrateRawSave(7, save);
  expect(r.ok).toBe(true);
  if (!r.ok) throw new Error("migration failed");
  return r.save;
};

describe("v7 → v8 wall-mounted spike traps", () => {
  it("is the current save version", () => {
    expect(SAVE_VERSION).toBe(8);
  });

  it("mounts a saved spike beside a wall and keeps the rest of the save", () => {
    const save = migrate({
      gold: 40,
      night: 3,
      defense: {
        structures: [
          {
            uid: "w",
            typeId: "palisade",
            tileX: 2,
            tileY: 8,
            level: 1,
            hp: 90,
          },
          {
            uid: "t",
            typeId: "spike_trap",
            tileX: 2,
            tileY: 9,
            level: 1,
            hp: 0,
            charges: 5,
          },
        ],
        layouts: [],
      },
    });
    expect(save.gold).toBe(40);
    expect(save.night).toBe(3);
    const structures = (save.defense as { structures: Raw[] }).structures;
    expect(structures[1]).toMatchObject({
      uid: "t",
      anchorUid: "w",
      charges: 5,
    });
    expect(structures[0]).not.toHaveProperty("anchorUid");
  });

  it("drops a saved spike with no wall beside it and refunds its sell value", () => {
    const lone = {
      uid: "t",
      typeId: "spike_trap" as const,
      tileX: 6,
      tileY: 12,
      level: 2,
      hp: 0,
      charges: 8,
    };
    const refund = structureSellRefund(getStructuresConfig(), lone);
    expect(refund).toBeGreaterThan(0);
    const save = migrate({
      gold: 10,
      defense: {
        structures: [
          lone,
          {
            uid: "r",
            typeId: "spike_trap",
            tileX: 7,
            tileY: 14,
            level: 1,
            hp: 0,
            ruined: true,
          },
          { uid: "p", typeId: "tar_pit", tileX: 1, tileY: 12, level: 1, hp: 0 },
          {
            uid: "n",
            typeId: "spike_trap",
            tileX: 8,
            tileY: 15,
            level: 1,
            hp: 0,
          },
        ],
        layouts: [
          {
            id: "l1",
            name: "A",
            structures: [
              { typeId: "palisade", tileX: 2, tileY: 8, level: 1 },
              { typeId: "spike_trap", tileX: 2, tileY: 9, level: 1 },
              { typeId: "spike_trap", tileX: 6, tileY: 12, level: 1 },
              null,
            ],
          },
          null,
          { id: "l2", structures: "nope" },
        ],
      },
    });
    const bare = structureSellRefund(getStructuresConfig(), {
      typeId: "spike_trap",
      level: 1,
      hp: 0,
    });
    expect(save.gold).toBe(10 + refund + bare);
    const defense = save.defense as { structures: Raw[]; layouts: unknown[] };
    expect(defense.structures.map((s) => s.uid)).toEqual(["p"]);
    expect(defense.layouts[0]).toEqual({
      id: "l1",
      name: "A",
      structures: [
        { typeId: "palisade", tileX: 2, tileY: 8, level: 1 },
        { typeId: "spike_trap", tileX: 2, tileY: 9, level: 1 },
        null,
      ],
    });
    expect(defense.layouts[1]).toBeNull();
    expect(defense.layouts[2]).toEqual({ id: "l2", structures: "nope" });
  });

  it("leaves missing or malformed defense data alone", () => {
    expect(migrate({ gold: 3 })).toEqual({ gold: 3 });
    const odd = migrate({
      defense: { structures: "nope", layouts: "nope", note: 1 },
    });
    expect(odd.defense).toEqual({
      structures: "nope",
      layouts: "nope",
      note: 1,
    });
    const junk = migrate({
      gold: "x",
      defense: {
        structures: [
          null,
          { typeId: "spike_trap" },
          { uid: "", typeId: "spike_trap", tileX: 1, tileY: 1 },
          { uid: "a", typeId: "unknown", tileX: 1, tileY: 1 },
          { uid: "b", typeId: "spike_trap", tileX: 1.5, tileY: 1 },
          { uid: "c", typeId: "spike_trap", tileX: 6, tileY: 12 },
          { uid: "c", typeId: "palisade", tileX: 6, tileY: 13 },
          {
            uid: "d",
            typeId: "spike_trap",
            tileX: 0,
            tileY: 12,
            anchorUid: "zz",
            level: 99,
            hp: 3,
          },
        ],
        layouts: [{ structures: [{ typeId: "spike_trap" }, 4] }],
      },
    });
    const structures = (junk.defense as { structures: unknown[] }).structures;
    // The later duplicate uid "c" is ignored, and spike "c" mounts on the
    // palisade below it. Spike "d" has no wall beside it, so it is dropped
    // and refunded from a missing gold, counted as 0.
    expect(structures.map((s) => (s as Raw | null)?.uid ?? null)).toEqual([
      null,
      null,
      "",
      "a",
      "b",
      "c",
    ]);
    expect(junk.gold).toBeGreaterThan(0);
  });
});
