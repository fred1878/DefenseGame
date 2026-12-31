import { describe, expect, it } from "vitest";
import saveV1 from "./fixtures/save-v1.json";
import saveV2 from "./fixtures/save-v2.json";
import saveV3 from "./fixtures/save-v3.json";
import saveV4 from "./fixtures/save-v4.json";
import saveV5 from "./fixtures/save-v5.json";
import { migrateRawSave, SAVE_MIGRATIONS } from "./migrations";
import { SAVE_VERSION } from "./saveTypes";
import { structureSellRefund } from "../../structures/structureEconomy";
import { getStructuresConfig } from "../../structures/structuresConfig";
import { useStructuresFixture } from "../../test/structuresFixture";

useStructuresFixture();

describe("save migrations", () => {
  it("has a step from every historical version up to the current one", () => {
    for (let v = 1; v < SAVE_VERSION; v++) {
      expect(SAVE_MIGRATIONS[v], `missing migration from v${v}`).toBeTypeOf(
        "function",
      );
    }
  });

  it("v1 → v2 drops player.weaponId and keeps everything else", () => {
    const r = migrateRawSave(1, saveV1.save);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(1);
    expect(r.save.player).toEqual({ hp: 80, hpMax: 100 });
    expect(r.save.night).toBe(5);
    expect(r.save.flags).toEqual(["met_blacksmith"]);
    // pure: the input is untouched
    expect(saveV1.save.player.weaponId).toBe("sword");
  });

  it("v3 → v4 turns an old ballista above L1 into the catapult below it", () => {
    const r = migrateRawSave(3, saveV3.save);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(3);
    const defense = r.save.defense as {
      structures: { typeId: string; level: number }[];
      layouts: { structures: { typeId: string; level: number }[] }[];
    };
    expect(defense.structures.map((s) => [s.typeId, s.level])).toEqual([
      ["ballista", 1],
      ["catapult", 1],
      ["catapult", 2],
    ]);
    expect(
      defense.layouts[0]?.structures.map((s) => [s.typeId, s.level]),
    ).toEqual([["catapult", 2]]);
    // pure: the fixture is untouched
    expect(saveV3.save.defense.structures[1]?.typeId).toBe("ballista");
  });

  it("v4 → v5 reshapes the palisade ladder and leaves the ballista tier", () => {
    const r = migrateRawSave(4, saveV4.save, SAVE_MIGRATIONS, 5);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(4);
    const defense = r.save.defense as {
      structures: { typeId: string; level: number }[];
      layouts: { structures: { typeId: string; level: number }[] }[];
    };
    expect(defense.structures.map((s) => [s.typeId, s.level])).toEqual([
      ["palisade", 1],
      ["wall", 1],
      ["palisade", 2],
      ["ballista", 2],
    ]);
    expect(
      defense.layouts[0]?.structures.map((s) => [s.typeId, s.level]),
    ).toEqual([
      ["wall", 1],
      ["palisade", 2],
    ]);
    // pure: the fixture is untouched
    expect(saveV4.save.defense.structures[2]?.typeId).toBe("palisade");
  });

  it("v4 → v5 leaves missing or malformed defense data alone", () => {
    const noDefense = migrateRawSave(4, { night: 2, gold: 5 });
    expect(noDefense.ok && noDefense.save.gold).toBe(5);
    const r = migrateRawSave(4, {
      defense: {
        structures: [
          null,
          { typeId: "palisade" },
          { typeId: "palisade", level: 7 },
        ],
        layouts: [null, { structures: "nope" }],
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const defense = r.save.defense as {
      structures: unknown[];
      layouts: unknown[];
    };
    expect(defense.structures).toEqual([
      null,
      { typeId: "palisade" },
      { typeId: "wall", level: 2 },
    ]);
    expect(defense.layouts).toEqual([null, { structures: "nope" }]);
  });

  it("v6 → v7 turns a saved palisade above L1 into wall", () => {
    const r = migrateRawSave(6, {
      defense: {
        structures: [
          { typeId: "palisade", level: 1 },
          { typeId: "palisade", level: 2 },
          { typeId: "wall", level: 1 },
        ],
        layouts: [
          {
            structures: [{ typeId: "palisade", level: 2 }],
          },
        ],
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const defense = r.save.defense as {
      structures: { typeId: string; level: number }[];
      layouts: { structures: { typeId: string; level: number }[] }[];
    };
    expect(defense.structures.map((s) => [s.typeId, s.level])).toEqual([
      ["palisade", 1],
      ["wall", 2],
      ["wall", 1],
    ]);
    expect(defense.layouts[0]?.structures).toEqual([
      { typeId: "wall", level: 2 },
    ]);
  });

  it("v3 → v4 leaves missing or malformed defense data alone", () => {
    const noDefense = migrateRawSave(3, { night: 1, gold: 0 });
    expect(noDefense.ok && noDefense.save.night).toBe(1);

    const r = migrateRawSave(3, {
      defense: {
        structures: [
          null,
          { typeId: "ballista" },
          { typeId: "ballista", level: 2 },
        ],
        layouts: [null, { structures: "nope" }],
      },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const defense = r.save.defense as {
      structures: unknown[];
      layouts: unknown[];
    };
    expect(defense.structures).toEqual([
      null,
      { typeId: "ballista" },
      { typeId: "catapult", level: 1 },
    ]);
    expect(defense.layouts).toEqual([null, { structures: "nope" }]);
  });

  it("v5 → v6 bumps the version without adding daytime fields", () => {
    const r = migrateRawSave(5, saveV5.save);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(5);
    // docs/ADVENTURE.md: older saves are not migrated for daytime fields.
    expect("day" in r.save).toBe(false);
    expect("tonight" in r.save).toBe(false);
    expect(r.save.night).toBe(saveV5.save.night);
    // pure: the fixture is untouched
    expect("day" in saveV5.save).toBe(false);
  });

  it("passes a current-version save through unchanged", () => {
    const r = migrateRawSave(SAVE_VERSION, saveV2.save);
    expect(r).toEqual({ ok: true, save: saveV2.save, migratedFrom: null });
  });

  it("rejects unknown, newer and unmigratable versions", () => {
    expect(migrateRawSave(undefined, {})).toEqual({
      ok: false,
      reason: "unknownVersion",
    });
    expect(migrateRawSave(0, {})).toMatchObject({ reason: "unknownVersion" });
    expect(migrateRawSave(1.5, {})).toMatchObject({ reason: "unknownVersion" });
    expect(migrateRawSave(SAVE_VERSION + 1, {})).toMatchObject({
      reason: "newerVersion",
    });
    // A hole in the chain is a refusal, never a success with a reason attached.
    expect(migrateRawSave(1, {}, {}, 3)).toEqual({
      ok: false,
      reason: "noMigration",
    });
  });

  it("chains steps in order", () => {
    const r = migrateRawSave(
      1,
      { night: 1, gold: 0, log: [] },
      {
        1: (s) => ({ ...s, log: [...(s.log as string[]), "1→2"] }),
        2: (s) => ({ ...s, log: [...(s.log as string[]), "2→3"] }),
      },
      3,
    );
    expect(r.ok && r.save.log).toEqual(["1→2", "2→3"]);
  });

  it("handles a v1 save without a player block", () => {
    const r = migrateRawSave(1, { night: 2, gold: 3 });
    expect(r.ok && r.save).toEqual({ night: 2, gold: 3, learnedTraits: [] });
  });

  it("v2 → v3 adds item trait arrays and the learned-trait list", () => {
    const r = migrateRawSave(2, saveV2.save);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.migratedFrom).toBe(2);
    expect(r.save.learnedTraits).toEqual([]);
    // The shipped v2 fixture has no gear, so check the item mapping directly.
    const withItem = migrateRawSave(2, {
      gear: {
        items: [
          { uid: 1, baseId: "x", itemLevel: 1, rarity: "magic", affixes: [] },
        ],
      },
    });
    expect(withItem.ok).toBe(true);
    if (!withItem.ok) return;
    const items = (withItem.save.gear as { items: { traits?: unknown }[] })
      .items;
    expect(items[0]!.traits).toEqual([]);
  });

  it("v7 → v8 mounts on a living wall and drops a spike on a dead one", () => {
    const wall = (hp: number) => ({
      uid: "w",
      typeId: "wall",
      tileX: 2,
      tileY: 8,
      level: 1,
      hp,
    });
    const spike = {
      uid: "t",
      typeId: "spike_trap",
      tileX: 2,
      tileY: 9,
      level: 1,
      hp: 0,
      charges: 12,
    };
    // A non-finite wall hp counts as full hp, so the wall is still living.
    const mounted = migrateRawSave(7, {
      gold: 40,
      defense: { structures: [wall(Number.NaN), spike], layouts: [] },
    });
    expect(mounted.ok).toBe(true);
    if (!mounted.ok) return;
    const mountedStructures = (
      mounted.save.defense as {
        structures: { uid: string; anchorUid?: string }[];
      }
    ).structures;
    expect(mountedStructures.map((s) => s.uid)).toEqual(["w", "t"]);
    expect(mountedStructures[1]).toMatchObject({ uid: "t", anchorUid: "w" });
    expect(mounted.save.gold).toBe(40);
    // A wall at 0 hp is not living, so the spike is dropped and refunded.
    const dropped = migrateRawSave(7, {
      gold: 40,
      defense: { structures: [wall(0), spike], layouts: [] },
    });
    expect(dropped.ok).toBe(true);
    if (!dropped.ok) return;
    const droppedStructures = (
      dropped.save.defense as { structures: { uid: string }[] }
    ).structures;
    expect(droppedStructures.map((s) => s.uid)).toEqual(["w"]);
    expect(dropped.save.gold).toBe(
      40 +
        structureSellRefund(getStructuresConfig(), {
          typeId: "spike_trap",
          level: 1,
          hp: 0,
          charges: 12,
        }),
    );
  });

  it("v7 → v8 refunds a dropped standing spike but not a dropped ruin", () => {
    const cfg = getStructuresConfig();
    const standing = {
      uid: "s",
      typeId: "spike_trap",
      tileX: 6,
      tileY: 12,
      level: 1,
      hp: 0,
      charges: 12,
    };
    const ruined = {
      uid: "r",
      typeId: "spike_trap",
      tileX: 8,
      tileY: 12,
      level: 1,
      hp: 0,
      charges: 6,
      ruined: true,
    };
    const refundFor = (charges: number) =>
      structureSellRefund(cfg, {
        typeId: "spike_trap",
        level: 1,
        hp: 0,
        charges,
      });
    const standingRefund = refundFor(standing.charges);
    const ruinedRefund = refundFor(ruined.charges);
    expect(standingRefund).toBeGreaterThan(0);
    expect(ruinedRefund).toBeGreaterThan(0);
    expect(standingRefund).not.toBe(ruinedRefund);
    const r = migrateRawSave(7, {
      defense: { structures: [standing, ruined], layouts: [] },
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const defense = r.save.defense as { structures: unknown[] };
    expect(defense.structures).toEqual([]);
    // Missing gold counts as 0, so the standing spike refund is the new total.
    expect(r.save.gold).toBe(standingRefund);
  });
});
