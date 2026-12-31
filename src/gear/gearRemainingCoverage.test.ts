import { afterEach, describe, expect, it, vi } from "vitest";
import {
  applyDamage,
  playerWeaponHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { basePlayerTuning } from "../config/player";
import { normalizeItems } from "../core/data/normalizeItems";
import { createNewSave } from "../core/save/GameState";
import { emptyAbilities } from "../talents/talentAbilities";
import { resetTalentCombat, setTalentAbilities } from "../talents/talentCombat";
import { gearFixture, gearFixtureRaw } from "../test/gearFixture";
import { shopFixture } from "../test/shopFixture";
import { compareGear } from "./gearCompare";
import {
  applyGearLoadout,
  gearFlushDeferredHits,
  gearNoteEnemyKilled,
  gearNoteSkillUsed,
  gearNoteWeaponHit,
  gearSpellEchoRoll,
  setGearEffectHost,
  setGearPlayerLookup,
} from "./gearRuntime";
import {
  gearElementDamagePct,
  gearSpellCooldownMul,
  syncLiveMaxHp,
} from "./gearRuntimeStats";
import { diffGear } from "./gearText";
import { equipItem } from "./inventory";
import { itemInfoView } from "./itemInfo";
import { rerollBannedAffixes } from "./itemGen";
import { resolveItem } from "./itemStats";
import { buildNightReport } from "./nightReportView";
import { createEmptyGear, normalizeSaveGear } from "./saveGear";
import { setTotals, type SetPiece } from "./setBonuses";
import { buyOffer, traderGearCategoryShares } from "./shops";
import { uniqueCodexEntries } from "./uniqueCodex";
import type {
  AffixDef,
  GearCatalog,
  GearEffectHost,
  ItemInstance,
  ItemTraitDef,
  SaveGear,
  UniqueDef,
} from "./gearTypes";
import type { NightTelemetrySnapshot } from "../combat/nightTelemetry";
import type { NightLootSummary } from "./nightLootSummary";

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

const gearOf = (items: ItemInstance[], slots: string[] = []): SaveGear => ({
  items,
  equipped: Object.fromEntries(slots.map((s, i) => [s, i + 1])),
  nextUid: 100,
});

const trait = (patch: Partial<ItemTraitDef> = {}): ItemTraitDef => ({
  id: "hollow",
  label: "Hollow",
  weight: 1,
  minRarity: "common",
  stackable: true,
  learnable: false,
  pricePoints: 0,
  effects: {},
  ...patch,
});

/** The fixture catalog with one extra affix definition. */
function withAffix(cat: GearCatalog, def: AffixDef): GearCatalog {
  return { ...cat, affixes: { ...cat.affixes, [def.id]: def } };
}

const affix = (patch: Partial<AffixDef> & { id: string }): AffixDef => ({
  label: patch.id,
  position: "prefix",
  types: ["helm"],
  weight: 1,
  pool: "stat",
  trigger: "hit",
  effect: { stat: "armour" },
  tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
  ...patch,
});

describe("compare rows with no timing", () => {
  it("reads a zero swing and shot time as zero DPS", () => {
    const tune = {
      ...basePlayerTuning(),
      meleeWindupMs: 0,
      meleeActiveMs: 0,
      meleeRecoveryMs: 0,
      rangedWindupMs: 0,
      rangedActiveMs: 0,
      rangedRecoveryMs: 0,
    };
    const after = equipItem(
      catalog,
      gearOf([inst(1, "blade")], ["meleeWeapon"]),
      1,
    );
    const rows = compareGear(catalog, gearOf([]), after, tune);
    // The bare side divides by a zero swing time: it reads 0, never NaN.
    expect(rows.map((r) => r.label)).toContain("Melee DPS");
    expect(rows.every((r) => !`${r.from}${r.to}`.includes("NaN"))).toBe(true);
  });

  it("reads a unique with no mechanics list and the same one twice", () => {
    const spark = catalog.uniques.spark_band!;
    const cat: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        plain_band: {
          ...spark,
          id: "plain_band",
          mechanics: undefined as never,
        },
        stinging_band: {
          ...spark,
          id: "stinging_band",
          mechanics: [
            {
              kind: "flurry",
              weapon: "melee",
              perStackPct: 5,
              maxStacks: 2,
              durationMs: 1000,
            },
          ],
        },
      },
    };
    const plain = equipItem(
      cat,
      gearOf([inst(1, "band", { rarity: "magic", uniqueId: "plain_band" })]),
      1,
    );
    expect(
      compareGear(cat, gearOf([]), plain).some((r) =>
        r.label.startsWith("Unique ·"),
      ),
    ).toBe(false);

    const stinging = gearOf([
      inst(2, "band", { rarity: "magic", uniqueId: "stinging_band" }),
    ]);
    // Both sides carry the same mechanic, so neither loop emits a row.
    const same = compareGear(
      cat,
      equipItem(cat, stinging, 2),
      equipItem(cat, stinging, 2),
    );
    expect(same.some((r) => r.label.startsWith("Unique ·"))).toBe(false);
  });
});

describe("item info rows the card rarely shows", () => {
  it("suffixes implicit percent stats in the rolled row", () => {
    const cat: GearCatalog = {
      ...catalog,
      subtypes: {
        ...catalog.subtypes,
        sword: {
          ...catalog.subtypes.sword!,
          implicit: { stat: "critChancePct", min: 1, max: 10 },
        },
      },
    };
    const r = resolveItem(cat, inst(1, "blade", { implicit: 5 }))!;
    const view = itemInfoView(cat, r!);
    const implicit = view.sections.find((s) => s.title === "Implicit")!;
    expect(implicit.fields.find((f) => f.label === "rolled")!.value).toBe("5%");
  });

  it("prints a trait's exclusive group", () => {
    const r = resolveItem(catalog, inst(1, "cap"))!;
    const view = itemInfoView(catalog, {
      ...r,
      traits: [trait({ exclusiveGroup: "oath", stackable: false })],
    });
    const row = view.sections
      .flatMap((s) => s.fields)
      .find((f) => f.label === "stackable / group")!;
    expect(row.value).toBe("no · oath");
  });

  it("prints a spell a roll was keyed to and a roll with no tier", () => {
    const r = resolveItem(catalog, inst(1, "cap"))!;
    const view = itemInfoView(catalog, {
      ...r,
      affixes: [
        {
          id: "of_mastery",
          value: 15,
          spell: "fire_bolt",
          roll: { raw: 15, min: 10, max: 20, tier: undefined as never },
        },
      ],
    });
    const section = view.sections.find((s) => s.title.startsWith("Roll #1"))!;
    expect(section.fields.find((f) => f.label === "spell")!.value).toContain(
      "fire_bolt",
    );
    expect(section.fields.find((f) => f.label === "tier")!.value).toBe(
      "min ilvl ? · range 10–20",
    );
  });

  it("lists a base type with no group table", () => {
    const cat: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        relic: {
          ...catalog.bases.idol!,
          id: "relic",
          type: "relic" as never,
        },
      },
    };
    const r = resolveItem(cat, inst(1, "relic"))!;
    const view = itemInfoView(cat, r);
    const row = view.sections
      .flatMap((s) => s.fields)
      .find((f) => f.label === "groups")!;
    expect(row.value).toBe("relic");
  });
});

describe("resolve edges", () => {
  it("reads a water cooldown roll as frost", () => {
    const r = resolveItem(
      catalog,
      inst(1, "cap", {
        affixes: [{ id: "of_quick", value: 25, school: "water" as never }],
      }),
    )!;
    expect(r.modifiers).toContainEqual({
      stat: "spellCooldownPct",
      school: "frost",
      value: 25,
    });
  });

  it("keeps a class damage row through a ramp", () => {
    const cat = withAffix(
      catalog,
      affix({
        id: "classy",
        effect: {
          stat: "classDamagePct",
          class: "physical",
          ramp: {
            source: "consecutiveHit",
            perStack: 2,
            maxStacks: 2,
            decayMs: 1000,
          },
        },
      }),
    );
    const r = resolveItem(
      cat,
      inst(1, "cap", { affixes: [{ id: "classy", value: 2 }] }),
    )!;
    expect(r.ramps).toHaveLength(1);
    expect(r.ramps[0]!.modifier).toEqual({
      stat: "classDamagePct",
      class: "physical",
      value: 2,
    });
  });

  it("drops an implicit a trait bans and keeps one with no definition", () => {
    const banned: GearCatalog = {
      ...catalog,
      subtypes: {
        ...catalog.subtypes,
        sword: {
          ...catalog.subtypes.sword!,
          implicit: { stat: "armour", min: 0, max: 0 },
        },
      },
      traits: {
        ...catalog.traits,
        hollow: trait({ effects: { banStats: ["armour"] } }),
      },
    };
    const item = inst(1, "blade", { implicit: 5, traits: ["hollow"] });
    expect(resolveItem(banned, item)!.implicit).toBeUndefined();

    const { implicit: _implicit, ...plainSword } = catalog.subtypes.sword!;
    const noDef: GearCatalog = {
      ...catalog,
      subtypes: { ...catalog.subtypes, sword: plainSword },
    };
    expect(resolveItem(noDef, item)!.implicit).toBeUndefined();
  });

  it("falls back to the raw subtype id when the subtype is gone", () => {
    const cat: GearCatalog = { ...catalog, subtypes: {} as never };
    const r = resolveItem(cat, inst(1, "cap"))!;
    expect(r.subtypeLabel).toBe("leather");
  });
});

describe("reroll of banned affixes", () => {
  it("skips a capped pool, prefers the same pool and drops a lost roll", () => {
    const cat = withAffix(
      withAffix(
        catalog,
        affix({
          id: "zap",
          pool: "mechanic",
          position: "prefix",
          types: ["helm"],
          effect: { mechanic: { kind: "execute", belowPct: 30 } },
        }),
      ),
      affix({ id: "tough", effect: { stat: "armour" } }),
    );
    const bounded: GearCatalog = {
      ...cat,
      generation: {
        ...cat.generation,
        pools: {
          stat: { maxPerItemByRarity: { magic: 0 } },
          mechanic: { maxPerItemByRarity: { magic: 0 } },
        },
      },
    };
    const base = bounded.bases.cap!;
    const item = inst(1, "cap", {
      rarity: "magic",
      affixes: [{ id: "tough", value: 5 }],
    });
    // Every stat candidate is capped out, so the banned roll is dropped.
    expect(
      rerollBannedAffixes(bounded, item, base, "magic", new Set(["armour"])),
    ).toEqual([]);
  });

  it("swaps a banned roll for a like-for-like affix", () => {
    const cat = withAffix(
      catalog,
      affix({ id: "tough", effect: { stat: "armour" } }),
    );
    const item = inst(1, "cap", {
      rarity: "magic",
      affixes: [{ id: "tough", value: 5 }],
    });
    const out = rerollBannedAffixes(
      cat,
      item,
      cat.bases.cap!,
      "magic",
      new Set(["armour"]),
    );
    expect(out).toHaveLength(1);
    expect(out[0]!.id).not.toBe("tough");
  });
});

describe("saved gear", () => {
  it("keeps a traits array on a loaded item", () => {
    const cat: GearCatalog = {
      ...catalog,
      traits: {
        ...catalog.traits,
        hollow: trait({ effects: { banStats: ["maxHp"] } }),
      },
    };
    const gear = normalizeSaveGear(
      {
        items: [
          {
            uid: 1,
            baseId: "cap",
            rarity: "common",
            itemLevel: 1,
            affixes: [],
            traits: ["hollow", "hollow", "ghost"],
          },
        ],
        equipped: {},
      },
      cat,
    );
    expect(gear.items[0]!.traits).toEqual(["hollow"]);
  });
});

describe("set totals", () => {
  it("keeps a threshold that grants a mechanic and a stat", () => {
    const cat: GearCatalog = {
      ...catalog,
      affixes: {
        ...catalog.affixes,
        kin: { ...catalog.affixes.tough!, id: "kin", family: "kin" },
      },
      families: {
        kin: {
          id: "kin",
          label: "Kin",
          bonuses: [
            {
              pieces: 1,
              modifiers: [{ stat: "armour", value: 5 }],
              mechanics: [{ kind: "thorns", flat: 4 }],
            },
          ],
        },
      },
    };
    const piece: SetPiece = {
      item: inst(1, "cap", { affixes: [{ id: "kin", value: 5 }] }),
      affixes: [{ id: "kin", value: 5 }],
    };
    const totals = setTotals(cat, [piece]);
    expect(totals.mechanics).toHaveLength(1);
    expect(totals.progress[0]!.label).toBe("Kin");
  });

  it("skips a set and a family the catalog no longer has", () => {
    const unique: UniqueDef = {
      ...(catalog.uniques.spark_band as UniqueDef),
      id: "ghost_band",
      setId: "ghost_set",
    };
    const cat: GearCatalog = {
      ...catalog,
      affixes: {
        ...catalog.affixes,
        kin: { ...catalog.affixes.tough!, id: "kin", family: "ghost_family" },
      },
      families: {},
      sets: {},
    };
    const piece: SetPiece = {
      item: inst(1, "band", { rarity: "magic", uniqueId: "ghost_band" }),
      unique,
      affixes: [{ id: "kin", value: 5 }],
    };
    expect(setTotals(cat, [piece]).progress).toEqual([]);
  });
});

describe("codex order", () => {
  it("puts a found unique before every unfound one", () => {
    const save = createNewSave();
    save.discoveredUniques = { spark_band: 1 } as never;
    const entries = uniqueCodexEntries(catalog, save);
    expect(entries[0]!.id).toBe("spark_band");
    expect(entries[0]!.found).toBe(true);
  });
});

describe("shop rows", () => {
  it("counts no category for a base type outside the shop buckets", () => {
    const cat: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        relic: {
          ...catalog.bases.idol!,
          id: "relic",
          type: "relic" as never,
        },
      },
    };
    const shares = traderGearCategoryShares(cat, [
      { kind: "item", item: inst(1, "relic"), qty: 1 },
    ]);
    expect(shares).toEqual({ weapons: 0, armour: 0, jewellery: 0 });
  });

  it("buys a plain item with no set reward line", () => {
    const ctx = shopFixture();
    const save = createNewSave();
    save.gold = 1000;
    save.shops.trader = [{ kind: "item", item: inst(1, "cap"), qty: null }];
    const result = buyOffer(save, ctx, "trader", 0);
    expect(result.ok).toBe(true);
    expect(result.message).not.toContain("set reward");
  });

  it("names the gold a completed unique set paid on the purchase", () => {
    const ctx = shopFixture();
    const spark = ctx.catalog.uniques.spark_band!;
    const members = [
      "stonebound_plate",
      "bulwark_plate",
      "heart_of_the_wall",
      "worldsplitter",
    ];
    const cat: GearCatalog = {
      ...ctx.catalog,
      uniques: Object.fromEntries(
        members.map((id) => [
          id,
          { ...spark, id, name: id, baseId: "band", rarity: "magic" as const },
        ]),
      ),
    };
    const save = createNewSave();
    save.gold = 5000;
    save.discoveredUniques = Object.fromEntries(
      members.slice(0, 3).map((id) => [id, 1]),
    ) as never;
    save.claimedUniqueSets = [];
    save.shops.trader = [
      {
        kind: "item",
        item: inst(1, "band", { rarity: "magic", uniqueId: "worldsplitter" }),
        qty: null,
      },
    ];
    const result = buyOffer(save, { ...ctx, catalog: cat }, "trader", 0);
    expect(result.ok).toBe(true);
    expect(result.message).toContain("set reward +400g");
  });
});

const damageable = (hp: number, maxHp = hp): Damageable => ({
  id: "player",
  hp,
  maxHp,
  alive: hp > 0,
  team: "player",
});

const effectHost = (patch: Partial<GearEffectHost> = {}): GearEffectHost =>
  ({
    playerPosition: () => ({ x: 0, y: 0 }),
    enemiesNear: () => [],
    damageEnemy: vi.fn(),
    isChilled: () => false,
    isBurning: () => false,
    applyStun: vi.fn(),
    showArc: vi.fn(),
    showAuraPulse: vi.fn(),
    showDetonation: vi.fn(),
    ...patch,
  }) as GearEffectHost;

afterEach(() => {
  applyGearLoadout(createEmptyGear(), catalog);
  setGearPlayerLookup(null);
  setGearEffectHost(null);
  resetTalentCombat();
});

describe("runtime edges", () => {
  it("reads a target with no max HP when a hit lands", () => {
    applyGearLoadout(createEmptyGear(), catalog);
    const target: Damageable = {
      id: "e0",
      hp: 0,
      maxHp: 0,
      alive: true,
      team: "enemy",
    };
    applyDamage(target, playerWeaponHit(10, "impact", "melee"));
    expect(target.hp).toBe(0);
  });

  it("lands a split splash only when an enemy stands near", () => {
    const cat = withAffix(
      catalog,
      affix({
        id: "splashy",
        effect: {
          split: "gain",
          from: "physical",
          to: "fire",
          scope: "any",
          splashPct: 50,
          radiusWu: 100,
        },
      }),
    );
    const gear = gearOf(
      [
        inst(1, "cap", {
          rarity: "magic",
          affixes: [{ id: "splashy", value: 10 }],
        }),
      ],
      ["helm"],
    );
    applyGearLoadout(gear, cat);
    const damageEnemy = vi.fn();
    setGearEffectHost(effectHost({ damageEnemy }));
    const target: Damageable = {
      id: "e1",
      hp: 100,
      maxHp: 100,
      alive: true,
      team: "enemy",
    };
    applyDamage(target, playerWeaponHit(10, "impact", "melee"));
    expect(damageEnemy).not.toHaveBeenCalled();
    expect(target.hp).toBeLessThan(100);
  });

  it("skips a blast with no host or no damage", () => {
    const spark = catalog.uniques.spark_band!;
    const cat: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        pyre_band: {
          ...spark,
          id: "pyre_band",
          mechanics: [
            {
              kind: "soulflare",
              damagePctMaxHp: 50,
              radiusWu: 100,
              damageType: "fire",
              cooldownMs: 0,
            },
          ],
        },
      },
    };
    applyGearLoadout(
      gearOf(
        [inst(1, "band", { rarity: "magic", uniqueId: "pyre_band" })],
        ["ring1"],
      ),
      cat,
    );
    const host = effectHost();
    setGearEffectHost(host);
    // A victim with no max HP gives the blast nothing to scale from.
    gearNoteEnemyKilled(1000, { id: "gone", x: 0, y: 0, maxHp: 0 });
    gearFlushDeferredHits();
    expect(host.showDetonation).not.toHaveBeenCalled();
    // The same queued blast is dropped when the scene is already gone.
    gearNoteEnemyKilled(2000, { id: "gone", x: 0, y: 0, maxHp: 0 });
    setGearEffectHost(null);
    gearFlushDeferredHits();
    expect(host.damageEnemy).not.toHaveBeenCalled();
  });

  it("heals nothing when a kill heal rounds to zero", () => {
    const spark = catalog.uniques.spark_band!;
    const cat: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        sip_band: {
          ...spark,
          id: "sip_band",
          mechanics: [{ kind: "killHeal", healPct: 1 }],
        },
      },
    };
    applyGearLoadout(
      gearOf(
        [inst(1, "band", { rarity: "magic", uniqueId: "sip_band" })],
        ["ring1"],
      ),
      cat,
    );
    const player = damageable(5, 10);
    setGearPlayerLookup(() => player);
    expect(gearNoteEnemyKilled(1000)).toBe(0);
    expect(player.hp).toBe(5);
  });

  it("rolls an echo from a talent alone", () => {
    applyGearLoadout(createEmptyGear(), catalog);
    setTalentAbilities({
      ...emptyAbilities(),
      spellEcho: { chancePct: 100, powerPct: 40, chain: false },
    });
    expect(gearSpellEchoRoll(() => 0)).toEqual({ powerPct: 40, chain: false });
  });

  it("rolls an echo from the gear alone", () => {
    const spark = catalog.uniques.spark_band!;
    const cat: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        echo_band: {
          ...spark,
          id: "echo_band",
          mechanics: [{ kind: "spellEcho", chancePct: 50, powerPct: 30 }],
        },
      },
    };
    applyGearLoadout(
      gearOf(
        [inst(1, "band", { rarity: "magic", uniqueId: "echo_band" })],
        ["ring1"],
      ),
      cat,
    );
    setTalentAbilities(emptyAbilities());
    resetTalentCombat();
    expect(gearSpellEchoRoll(() => 0)).toEqual({ powerPct: 30, chain: false });
  });

  it("reads a zero max HP as a full fraction and live ramps", () => {
    const verge: GearCatalog = (() => {
      const raw = gearFixtureRaw();
      const affixes = raw.affixes as Record<string, unknown>;
      const ramp = (source: "consecutiveHit" | "skillUsed") => ({
        source,
        perStack: 4,
        maxStacks: 2,
        decayMs: 4000,
      });
      affixes.fire_ramp = {
        label: "Fired",
        position: "prefix",
        types: ["helm"],
        weight: 1,
        effect: {
          stat: "elementDamagePct",
          element: "fire",
          ramp: ramp("consecutiveHit"),
        },
        tiers: [{ minItemLevel: 1, min: 4, max: 4 }],
      };
      affixes.frost_ramp = {
        label: "Chilled",
        position: "prefix",
        types: ["helm"],
        weight: 1,
        effect: {
          stat: "elementDamagePct",
          element: "frost",
          ramp: ramp("consecutiveHit"),
        },
        tiers: [{ minItemLevel: 1, min: 4, max: 4 }],
      };
      affixes.cd_ramp = {
        label: "Swift",
        position: "prefix",
        types: ["helm"],
        weight: 1,
        effect: { stat: "cooldownPct", ramp: ramp("skillUsed") },
        tiers: [{ minItemLevel: 1, min: 5, max: 5 }],
      };
      affixes.stout_rider = {
        label: "Stout",
        position: "prefix",
        types: ["helm"],
        weight: 1,
        effect: {
          stat: "maxHp",
          rider: { condition: "whileBelowHpPct", args: { pct: 50 }, value: 40 },
        },
        tiers: [{ minItemLevel: 1, min: 40, max: 40 }],
      };
      return normalizeItems(raw);
    })();
    const item = inst(1, "cap", {
      rarity: "magic",
      affixes: [
        { id: "fire_ramp", value: 4 },
        { id: "frost_ramp", value: 4 },
        { id: "cd_ramp", value: 5 },
      ],
    });
    applyGearLoadout(gearOf([item], ["helm"]), verge);
    gearNoteWeaponHit(1000, "melee");
    // The frost ramp stays out of the fire total.
    expect(gearElementDamagePct("fire")).toBeGreaterThan(0);
    expect(gearElementDamagePct("frost")).toBeGreaterThan(0);
    gearNoteSkillUsed(1100);
    expect(gearSpellCooldownMul("fire_bolt")).toBeLessThan(1);

    // A player with no max HP yet keeps the whole grown pool.
    const stats = applyGearLoadout(
      gearOf(
        [
          inst(1, "cap", {
            rarity: "magic",
            affixes: [{ id: "stout_rider", value: 40 }],
          }),
        ],
        ["helm"],
      ),
      verge,
    );
    expect(stats.riders.map((r) => r.modifier.stat)).toContain("maxHp");
    const player = damageable(0, 0);
    setGearPlayerLookup(() => player);
    syncLiveMaxHp();
    expect(player.maxHp).toBeGreaterThan(0);
  });
});

describe("diff rows", () => {
  it("reads a slower swing as a positive time change", () => {
    const before = gearOf([
      inst(1, "cap", {
        rarity: "magic",
        affixes: [{ id: "of_haste", value: 50 }],
      }),
    ]);
    const rows = diffGear(catalog, equipItem(catalog, before, 1), gearOf([]));
    const swing = rows.find((r) => r.label === "Swing time");
    expect(swing?.text.startsWith("+")).toBe(true);
  });
});

const summary = (patch: Partial<NightLootSummary> = {}): NightLootSummary => ({
  won: true,
  night: 4,
  headline: "Night 4 defended!",
  flavor: "Dawn.",
  progressNote: "",
  goldEarned: 10,
  goldTotal: 100,
  goldEarnedText: "+10 gold",
  goldTotalText: "100 gold",
  items: [],
  emptyLootText: null,
  soldCount: 0,
  soldGold: 0,
  soldNote: "",
  wallHp: 100,
  wallHpMax: 100,
  wallDamage: 0,
  wallText: "100 / 100 HP",
  wallRatio: 1,
  wallFill: 0x4ade80,
  structureNote: "",
  vigilsEarned: 0,
  ...patch,
});

const emptyTelemetry: NightTelemetrySnapshot = {
  dealt: {},
  taken: {},
  kills: {},
  spellSchools: {},
  landed: {},
  mitigation: { incoming: 0, landed: 0, dodged: 0, healed: 0, lifesteal: 0 },
};

describe("night report rows", () => {
  it("says one ally was raised in the singular", () => {
    const report = buildNightReport(summary(), {
      slain: 1,
      spawned: 1,
      playerHp: 100,
      playerHpMax: 100,
      telemetry: {
        ...emptyTelemetry,
        allies: { raised: 1, lost: 0, kills: 0, damage: 0 },
      },
    });
    expect(report.spells?.sub).toContain("1 ally raised");
  });
});

describe("codex ties", () => {
  it("sorts a found unique first and same-name rows by id", () => {
    const spark = catalog.uniques.spark_band!;
    const cat: GearCatalog = {
      ...catalog,
      uniques: {
        a_twin: { ...spark, id: "a_twin", name: "Twin", rarity: "magic" },
        z_twin: { ...spark, id: "z_twin", name: "Twin", rarity: "magic" },
        p_plain: { ...spark, id: "p_plain", name: "Plain", rarity: "magic" },
      },
    };
    const save = createNewSave();
    save.discoveredUniques = { z_twin: 1 } as never;
    const ids = uniqueCodexEntries(cat, save).map((e) => e.id);
    expect(ids[0]).toBe("z_twin");

    // With nothing else in the codex the two twins meet in the comparator and
    // fall back to the id order.
    const twins: GearCatalog = {
      ...catalog,
      uniques: {
        z_twin: { ...spark, id: "z_twin", name: "Twin", rarity: "magic" },
        a_twin: { ...spark, id: "a_twin", name: "Twin", rarity: "magic" },
      },
    };
    expect(uniqueCodexEntries(twins, createNewSave()).map((e) => e.id)).toEqual(
      ["a_twin", "z_twin"],
    );
  });
});

describe("reroll pool choice", () => {
  it("swaps a stat roll for a mechanic one when the stat pool is capped", () => {
    const cat = withAffix(
      withAffix(
        catalog,
        affix({
          id: "zap",
          pool: "mechanic",
          position: "prefix",
          effect: { mechanic: { kind: "execute", belowPct: 30 } },
        }),
      ),
      affix({ id: "tough", effect: { stat: "armour" } }),
    );
    const bounded: GearCatalog = {
      ...cat,
      generation: {
        ...cat.generation,
        pools: {
          stat: { maxPerItemByRarity: { magic: 0 } },
          mechanic: {},
        },
      },
    };
    const item = inst(1, "cap", {
      rarity: "magic",
      affixes: [{ id: "tough", value: 5 }],
    });
    const out = rerollBannedAffixes(
      bounded,
      item,
      bounded.bases.cap!,
      "magic",
      new Set(["armour"]),
    );
    expect(out.map((a) => a.id)).toEqual(["zap"]);
  });
});
