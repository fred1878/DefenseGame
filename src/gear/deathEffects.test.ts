import { describe, expect, it } from "vitest";
import type { SaveGame } from "../core/save/saveTypes";
import { destroyFragileOnDeath } from "./deathEffects";
import type { GearCatalog, ItemInstance } from "./gearTypes";

const catalog = {
  traits: {
    fragile: { effects: { onDeath: "destroy" } },
    cursed: { label: "Cursed", effects: { cannotUnequip: true } },
    hollow: { effects: { banStats: ["armour"] } },
    plain: { effects: {} },
  },
} as unknown as GearCatalog;

const item = (uid: number, traits: string[] = []): ItemInstance => ({
  uid,
  baseId: "cap",
  rarity: "rare",
  itemLevel: 1,
  affixes: [],
  ...(traits.length > 0 ? { traits } : {}),
});

const saveWith = (
  items: ItemInstance[],
  equipped: Record<string, number>,
): SaveGame =>
  ({ gear: { items, equipped, nextUid: 9 } }) as unknown as SaveGame;

describe("destroyFragileOnDeath", () => {
  it("tears the worn Fragile piece off the save and empties its slot", () => {
    const save = saveWith([item(1, ["fragile"]), item(2, ["hollow"])], {
      helm: 1,
    });

    const out = destroyFragileOnDeath(catalog, save);

    expect(out.destroyed.map((i) => i.uid)).toEqual([1]);
    expect(out.save.gear.items.map((i) => i.uid)).toEqual([2]);
    expect(out.save.gear.equipped).toEqual({});
    // The input save is never mutated.
    expect(save.gear.items).toHaveLength(2);
    expect(save.gear.equipped).toEqual({ helm: 1 });
  });

  it("keeps slot-locked gear that is not Fragile", () => {
    const save = saveWith([item(1, ["cursed"]), item(2)], { helm: 1 });
    const out = destroyFragileOnDeath(catalog, save);
    expect(out.destroyed).toEqual([]);
    expect(out.save.gear.equipped).toEqual({ helm: 1 });
  });

  it("destroys Fragile even when the piece is also slot-locked", () => {
    const save = saveWith([item(1, ["fragile", "cursed"])], { helm: 1 });
    const out = destroyFragileOnDeath(catalog, save);
    expect(out.destroyed.map((i) => i.uid)).toEqual([1]);
    expect(out.save.gear.items).toEqual([]);
  });

  it("leaves a bag piece and gear without the trait alone", () => {
    const save = saveWith(
      [item(1, ["fragile"]), item(2, ["hollow"]), item(3)],
      { helm: 3 },
    );
    const out = destroyFragileOnDeath(catalog, save);
    expect(out.destroyed).toEqual([]);
    expect(out.save).toBe(save);
  });
});
