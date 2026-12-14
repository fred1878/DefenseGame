import { describe, expect, it } from "vitest";
import { gearFixture } from "../test/gearFixture";
import { GearMechanicsRuntime } from "./gearMechanics";
import { riderDamageMult } from "./gearRuntimeStats";
import { affixDisplayName } from "./itemGen";
import { resolveItem } from "./itemStats";
import { setProgressLabel } from "./setBonuses";
import { rollTraderStock, type ShopContext } from "./shops";
import { shopFixture } from "../test/shopFixture";
import { createRng } from "../core/rng";
import type { AffixDef, GearCatalog, ItemInstance } from "./gearTypes";

const catalog = gearFixture();

const inst = (
  uid: number,
  baseId: string,
  extra: Partial<ItemInstance> = {},
): ItemInstance => ({
  uid,
  baseId,
  rarity: "common",
  itemLevel: 1,
  affixes: [],
  ...extra,
});

function withAffix(id: string, effect: AffixDef["effect"]): GearCatalog {
  const def: AffixDef = {
    id,
    label: id,
    position: "prefix",
    types: ["helm"],
    weight: 1,
    pool: "mechanic",
    trigger: "hit",
    effect,
    tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
  };
  return { ...catalog, affixes: { ...catalog.affixes, [id]: def } };
}

describe("gear runtime edges", () => {
  it("reads a missing wallbond as no range and a ranged hit", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([], null);
    expect(rt.wallbondRangeWu).toBe(0);
    expect(rt.weaponHit(0, "ranged")).toBe(false);
  });

  it("skips a reaction when the target holds no opposite state", () => {
    const rt = new GearMechanicsRuntime();
    rt.setEffectHost({
      playerPosition: () => ({ x: 0, y: 0 }),
      enemiesNear: () => [],
      damageEnemy: () => {},
      isChilled: () => false,
      isBurning: () => false,
      applyStun: () => {},
      showArc: () => {},
      showAuraPulse: () => {},
    } as never);
    rt.configure(
      [
        {
          kind: "thermalShock",
          damageType: "fire",
          bonusPct: 50,
          stunMs: 100,
          cooldownMs: 1000,
        },
      ],
      null,
    );
    expect(
      rt.damageDealtMult(
        { id: "e", hp: 100, maxHp: 100, alive: true, team: "enemy" },
        {
          amount: 10,
          type: "fire",
          cause: "spell",
          origin: "player",
          delivery: "instant",
        } as never,
      ),
    ).toBe(1);
  });

  it("reports no spell echo without the mechanic", () => {
    const rt = new GearMechanicsRuntime();
    rt.configure([], null);
    expect(rt.spellEchoStats()).toBeNull();
  });

  it("reads class and physical rider rows", () => {
    expect(
      riderDamageMult(
        [{ stat: "classDamagePct", class: "physical", value: 20 }],
        "impact",
        "weapon",
      ),
    ).toBeCloseTo(1.2);
    expect(
      riderDamageMult([{ stat: "damagePct", value: 10 }], "impact", "spell"),
    ).toBeCloseTo(1.1);
  });

  it("names an unknown affix by its id", () => {
    expect(affixDisplayName(undefined, { id: "ghost", value: 1 })).toBe(
      "ghost",
    );
  });

  it("labels a set with no thresholds by its piece count", () => {
    expect(
      setProgressLabel({
        kind: "set",
        id: "s",
        label: "Set",
        pieces: 2,
        bonuses: [],
      }),
    ).toBe("Set 2/2");
  });

  it("resolves each affix mechanic kind", () => {
    const cases: [string, AffixDef["effect"]][] = [
      ["ex", { mechanic: { kind: "execute", belowPct: 30 } }],
      ["wb", { mechanic: { kind: "wallbond", rangeWu: 100 } }],
      [
        "fl",
        {
          mechanic: {
            kind: "flurry",
            weapon: "melee",
            maxStacks: 3,
            durationMs: 2000,
          },
        },
      ],
      [
        "mo",
        { mechanic: { kind: "momentum", maxStacks: 3, durationMs: 2000 } },
      ],
    ];
    for (const [id, effect] of cases) {
      const cat = withAffix(id, effect);
      const r = resolveItem(
        cat,
        inst(1, "cap", { affixes: [{ id, value: 5 }] }),
      )!;
      expect(r.mechanics).toHaveLength(1);
    }
  });

  it("claims a unique it rolls when a claimed set is passed", () => {
    const ctx: ShopContext = shopFixture();
    const magic: ShopContext = {
      ...ctx,
      catalog: {
        ...ctx.catalog,
        uniqueChanceByRarity: { magic: 100, rare: 0, epic: 0, legendary: 0 },
      },
      shops: {
        ...ctx.shops,
        trader: {
          ...ctx.shops.trader,
          itemCount: 1,
          rarityWeights: {
            common: 0,
            magic: 1,
            rare: 0,
            epic: 0,
            legendary: 0,
          },
          typeWeights: { weapons: 0, armour: 0, jewellery: 1 },
          typeSubtypeWeights: { jewellery: { ring: 1, trinket: 0 } },
          levels: [],
        },
      },
    };
    const stock = rollTraderStock(magic, 5, createRng(3), 0, new Set());
    const item = stock.find((o) => o.kind === "item");
    expect(item?.kind === "item" ? item.item.uniqueId : undefined).toBe(
      "spark_band",
    );
  });
});
