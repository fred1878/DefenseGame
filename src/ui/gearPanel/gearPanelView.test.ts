import { describe, expect, it } from "vitest";
import { AFFIX_ROLL_COLORS } from "../../gear/affixQuality";
import type { ConsumableDef } from "../../gear/consumableTypes";
import type { AffixDef, GearCatalog, SetBonus } from "../../gear/gearTypes";
import { itemInfoView } from "../../gear/itemInfo";
import { resolveItem } from "../../gear/itemStats";
import { equipDiff } from "../../gear/gearText";
import { gearFixture } from "../../test/gearFixture";
import { owned, panelCatalog, panelSave } from "../../test/gearPanelFixture";
import { DG_THEME } from "../theme/dgTheme";
import {
  consumableLines,
  consumableSubline,
  consumableTile,
  consumableTypeLabel,
  draftItemCompare,
  itemDetailLines,
  itemEffectLines,
  itemKeyStatParts,
  itemStatText,
  itemSubline,
  itemTile,
  ownedItemCompare,
  setProgressDetailLines,
  splitRollValue,
  totalStatRows,
} from "./gearPanelView";

const catalog = gearFixture();
const r = (i: ReturnType<typeof owned>) => resolveItem(catalog, i)!;
const consumables: Record<string, ConsumableDef> = {
  pot: {
    id: "pot",
    name: "Pot",
    kind: "heal",
    price: 10,
    maxStack: 5,
    cooldownMs: 1500,
    healHp: 40,
  },
  boom: {
    id: "boom",
    name: "Boom",
    kind: "bomb",
    price: 20,
    maxStack: 3,
    cooldownMs: 2000,
  },
};

describe("gearPanelView", () => {
  it("summarises weapons and gear in one card line", () => {
    expect(itemStatText(catalog, r(owned(1, "blade")))).toBe(
      "20 dmg · 0.40s · 100 reach",
    );
    expect(itemStatText(catalog, r(owned(1, "bow", { itemLevel: 2 })))).toBe(
      "10 dmg · 0.45s · 400 range",
    );
    expect(itemStatText(catalog, r(owned(1, "cap")))).toBe(
      "+10 Armour · +5 Max HP",
    );
    // Every stat is listed (no two-stat cap), and a weapon's rolls follow its
    // damage so a well-rolled weapon reads as one next to armour.
    const rolled = r(
      owned(5, "blade", {
        rarity: "magic",
        affixes: [
          { id: "of_haste", value: 10 },
          { id: "of_burning", value: 4 },
        ],
      }),
    );
    expect(itemStatText(catalog, rolled)).toBe(
      "20 dmg · 0.40s · 100 reach · +10% Attack speed · Burn 4/s",
    );
    // Cards and night-end rows share the compact wording, so the rolled number
    // stays on the line instead of sitting behind "100% on hit:" prose.
    expect(
      itemKeyStatParts(catalog, rolled)
        .map((p) => p.text)
        .join(""),
    ).toBe("20 dmg · 0.40s · 100 reach · +10% Attack speed · Burn 4/s");
    const bareCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        bare: { ...catalog.bases.cap!, modifiers: [] },
      },
    };
    expect(
      itemStatText(bareCatalog, resolveItem(bareCatalog, owned(1, "bare"))!),
    ).toBe("No bonuses");
  });

  it("writes sublines and tagged affix / proc lines", () => {
    const blade = r(
      owned(1, "blade", {
        rarity: "magic",
        affixes: [
          { id: "hot", value: 3 },
          { id: "of_burning", value: 4 },
          { id: "of_chill", value: 30 },
          { id: "of_jolt", value: 300 },
          { id: "missing", value: 1 },
        ],
      }),
    );
    expect(itemSubline(blade)).toMatch(
      /^Magic melee weapon · item level 1 · 20 dmg · 0.4s swing · reach 100$/,
    );
    expect(itemSubline(r(owned(1, "bow", { itemLevel: 2 })))).toMatch(
      /0.45s shot · range 400$/,
    );
    expect(itemSubline(r(owned(1, "cap")))).toBe("Common helm · item level 1");
    const lines = itemDetailLines(catalog, blade);
    expect(lines.map((l) => [l.icon, l.tag])).toEqual([
      ["flame", "Hot"],
      ["flame", "of Burning"],
      ["snowflake", "of Chill"],
      ["zap", "of Jolt"],
    ]);
    expect(lines[0]!.iconColor).toBe("#FB923C");
    // "Hot" is a single-value tier, so its roll is perfect and legendary.
    expect(lines[0]!.valueColor).toBe(AFFIX_ROLL_COLORS.legendary);
    // Proc affixes colour only the rolled number, not chance or duration.
    const burn = lines.find((l) => l.tag === "of Burning")!;
    expect(burn.segments).toEqual([
      { text: "100% on hit: Burn " },
      { text: "4", value: true },
      { text: "/s for 1s" },
    ]);
    expect(burn.valueColor).toBe(AFFIX_ROLL_COLORS.legendary);
    const ring = r(
      owned(2, "band", {
        affixes: [
          { id: "of_mastery", value: 15, spell: "fire_bolt" },
          { id: "tough", value: 2 },
        ],
      }),
    );
    const rl = itemDetailLines(catalog, ring);
    // The built-in stats lead as one iconless, dimmed row.
    expect(rl.map((l) => l.icon)).toEqual([undefined, "sparkles", "shield"]);
    expect(rl[0]!.color).toBe(rl[0]!.iconColor);
    expect(rl[1]!.iconColor).toBe("#A78BFA");
    // Two top-band affixes on one item: the tile and name glow.
    expect(itemTile(ring).glow).toBe(true);
    const unique = r(
      owned(3, "blade", {
        rarity: "legendary",
        itemLevel: 6,
        uniqueId: "flamebrand",
      }),
    );
    // One built-in row plus the unique's proc: nothing is tagged with an affix.
    expect(itemDetailLines(catalog, unique).map((l) => l.tag)).toEqual([
      "",
      "",
    ]);
    // A base's own elemental stat joins the iconless built-in row.
    const idol = r(owned(4, "idol", { itemLevel: 4 }));
    const idolLines = itemDetailLines(catalog, idol);
    expect(idolLines[0]!.icon).toBeUndefined();
    expect(idolLines[0]!.text).toBe("+20% Fire damage");
  });

  it("sums shared built-in stats into one row", () => {
    const prism = r(
      owned(7, "cap", { rarity: "epic", itemLevel: 5, uniqueId: "prism_cap" }),
    );
    expect(itemDetailLines(catalog, prism)[0]!.text).toBe(
      "+10 Armour · +17 Max HP",
    );
    expect(itemStatText(catalog, prism)).toBe(
      itemDetailLines(catalog, prism)[0]!.text,
    );
    expect(itemStatText(catalog, prism).match(/Armour/g)?.length).toBe(1);
  });

  it("sums each built-in stat type and keeps separate keys apart", () => {
    const mergedCatalog: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        cap: {
          ...catalog.bases.cap!,
          modifiers: [
            { stat: "elementDamagePct", element: "fire", value: 5 },
            { stat: "elementDamagePct", element: "frost", value: 2 },
            { stat: "classDamagePct", class: "physical", value: 4 },
            { stat: "spellDamagePct", spell: "fire_bolt", value: 10 },
            { stat: "spellCooldownPct", school: "fire", value: 5 },
            { stat: "spellCooldownPct", spell: "fire_bolt", value: 6 },
            { stat: "spellCooldownPct", school: "heal", value: 10 },
            { stat: "spellCooldownPct", spell: "heal", value: 4 },
            { stat: "maxHp", value: 10 },
            { stat: "maxHpPct", value: 5 },
            { stat: "cooldownPct", value: 8 },
            { stat: "attackSpeedPct", value: 5 },
          ],
        },
      },
      uniques: {
        ...catalog.uniques,
        prism_cap: {
          ...catalog.uniques.prism_cap!,
          modifiers: [
            { stat: "elementDamagePct", element: "fire", value: 3 },
            { stat: "classDamagePct", class: "physical", value: 2 },
            { stat: "spellDamagePct", spell: "fire_bolt", value: 5 },
            { stat: "spellCooldownPct", school: "fire", value: 4 },
            { stat: "spellCooldownPct", spell: "fire_bolt", value: 3 },
            { stat: "maxHp", value: 5 },
            { stat: "maxHpPct", value: 5 },
            { stat: "cooldownPct", value: 2 },
            { stat: "attackSpeedPct", value: 5 },
          ],
        },
      },
    };
    const prism = resolveItem(
      mergedCatalog,
      owned(7, "cap", { rarity: "epic", itemLevel: 5, uniqueId: "prism_cap" }),
    )!;
    const inherent = itemDetailLines(mergedCatalog, prism)[0]!.text;
    expect(inherent).toBe(
      "+8% Fire damage · +2% Frost damage · +6% Physical damage · +15% Fire Bolt damage · −9% Fire cooldown · −9% Fire Bolt cooldown · −10% Healing cooldown · −4% Heal cooldown · +15 Max HP · +10% Max HP · −10% Spell cooldowns · +10% Attack speed",
    );
    expect(itemStatText(mergedCatalog, prism)).toBe(inherent);
  });

  it("marks rolled card stats apart from base stats", () => {
    const ring = r(
      owned(2, "band", {
        affixes: [{ id: "of_mastery", value: 15, spell: "fire_bolt" }],
      }),
    );
    const parts = itemKeyStatParts(catalog, ring);
    expect(parts[0]).toEqual({ text: "+10% Spell power" });
    expect(parts[1]).toMatchObject({ text: " · ", color: DG_THEME.textMuted });
    // Rolled number bold + band colour; its label plain.
    expect(parts[2]).toMatchObject({
      text: "+15%",
      bold: true,
      color: AFFIX_ROLL_COLORS.legendary,
    });
    expect(parts[3]).toEqual({ text: " Fire Bolt damage" });
  });

  it("puts a unique's mechanic on its card, tagged and toned", () => {
    const aura: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        spark_band: {
          ...catalog.uniques.spark_band!,
          mechanics: [
            {
              kind: "arcAura",
              intervalMs: 1200,
              damage: 6,
              radiusWu: 100,
              damageType: "lightning",
            },
          ],
        },
      },
    };
    const band = resolveItem(
      aura,
      owned(5, "band", { rarity: "magic", uniqueId: "spark_band" }),
    )!;
    // The slip leads with the aura: the base stats alone do not explain it.
    expect(
      itemKeyStatParts(aura, band)
        .map((p) => p.text)
        .join(""),
    ).toContain("6 aura / 1.2s");
    expect(itemEffectLines(band)).toEqual([
      {
        icon: "star",
        text: expect.stringContaining("Every 1.2s: 6 Lightning"),
        iconColor: DG_THEME.textPrimary,
        tag: "Unique",
        tagColor: DG_THEME.rarityEpic,
      },
    ]);
  });

  it("splits the leading rolled number off a stat line", () => {
    expect(splitRollValue("+6% Fire damage")).toEqual({
      value: "+6%",
      rest: "Fire damage",
    });
    expect(splitRollValue("−6% Spell cooldowns")).toEqual({
      value: "−6%",
      rest: "Spell cooldowns",
    });
    expect(splitRollValue("25% on hit: Stun 2s")).toBeNull();
    expect(splitRollValue("No bonuses")).toBeNull();
  });

  it("compares owned and shop items against what they replace", () => {
    const gear = {
      items: [
        owned(1, "cap"),
        owned(2, "cap", {
          rarity: "magic",
          affixes: [{ id: "vital", value: 4 }],
        }),
      ],
      equipped: { helm: 1 },
      nextUid: 10,
    };
    const swap = ownedItemCompare(catalog, gear, 2);
    expect(swap).toMatchObject({
      title: "Compared with equipped",
      against: "Cap (Common)",
    });
    expect(swap.rows.find((x) => x.label === "Max HP")?.delta).toBe("▲4");
    const off = ownedItemCompare(catalog, gear, 1);
    expect(off).toMatchObject({
      title: "If unequipped",
      against: "Empty slot",
    });
    expect(off.rows.find((x) => x.label === "Armour")?.better).toBe(false);
    expect(ownedItemCompare(catalog, gear, 99).against).toBe("Empty slot");
    const draft = draftItemCompare(catalog, gear, r(owned(0, "blade")));
    expect(draft.against).toBe("Empty slot");
    expect(draft.rows.length).toBeGreaterThan(0);
  });

  it("lets rings and trinkets compare against either of their two slots", () => {
    const ringA = owned(1, "band", { affixes: [{ id: "tough", value: 2 }] });
    const ringB = owned(2, "band", { affixes: [{ id: "vital", value: 4 }] });
    const ringC = owned(3, "band", {
      affixes: [{ id: "of_haste", value: 10 }],
    });
    const gear = {
      items: [ringA, ringB, ringC],
      equipped: { ring1: 1, ring2: 2 },
      nextUid: 10,
    };
    const nameA = r(ringA).name;
    const nameB = r(ringB).name;
    const first = ownedItemCompare(catalog, gear, 3);
    expect(first.against).toBe(`${nameA} (Common)`);
    expect(first.slots).toEqual([
      { slot: "ring1", label: "Ring 1", selected: true },
      { slot: "ring2", label: "Ring 2", selected: false },
    ]);

    const second = ownedItemCompare(catalog, gear, 3, 1, "ring2");
    expect(second.against).toBe(`${nameB} (Common)`);
    expect(second.slots).toEqual([
      { slot: "ring1", label: "Ring 1", selected: false },
      { slot: "ring2", label: "Ring 2", selected: true },
    ]);
    expect(second.rows).not.toEqual(first.rows);

    // A slot that does not fit falls back to the default target.
    const wrongSlot = ownedItemCompare(catalog, gear, 3, 1, "trinket2");
    expect(wrongSlot.against).toBe(`${nameA} (Common)`);
    expect(wrongSlot.slots?.[0]?.selected).toBe(true);
    // A worn ring is compared with taking it off, so it has no slot toggle.
    expect(ownedItemCompare(catalog, gear, 1).slots).toBeUndefined();

    const draftItem = r(
      owned(0, "band", { affixes: [{ id: "vital", value: 4 }] }),
    );
    const draft = draftItemCompare(catalog, gear, draftItem, 1, "ring2");
    expect(draft.against).toBe(`${nameB} (Common)`);
    expect(draft.slots?.[1]?.selected).toBe(true);

    const idolGear = {
      items: [owned(4, "idol"), owned(5, "idol"), owned(6, "idol")],
      equipped: { trinket1: 4, trinket2: 5 },
      nextUid: 10,
    };
    const trinket = ownedItemCompare(catalog, idolGear, 6, 1, "trinket2");
    expect(trinket.slots?.map((option) => option.label)).toEqual([
      "Trinket 1",
      "Trinket 2",
    ]);
    expect(trinket.slots?.[1]?.selected).toBe(true);
  });

  it("describes consumables and tiles", () => {
    const s = panelSave();
    s.consumables = { pot: 2 };
    const pot = consumables.pot!;
    const boom = consumables.boom!;
    expect(consumableTypeLabel(pot)).toBe("Potion");
    expect(consumableTypeLabel(boom)).toBe("Bomb");
    expect(consumableSubline(pot)).toBe("Potion");
    expect(consumableSubline(boom)).toBe("Bomb");
    expect(consumableLines(s, pot).map((l) => l.text)).toEqual([
      "Heals 40 HP",
      "Carrying 2/5",
      "1.5s cooldown",
    ]);
    expect(consumableTile(pot, 2)).toMatchObject({
      icon: "potion",
      badge: "×2",
    });
    expect(consumableTile(boom, 0).badge).toBe("");
    expect(itemTile(r(owned(1, "band", { itemLevel: 3 })))).toEqual({
      icon: "ring",
      color: "#ffffff",
      badge: "3",
    });
  });

  it("lists unique procs, an active ability and move speed", () => {
    const brand = r(
      owned(3, "blade", {
        rarity: "legendary",
        itemLevel: 6,
        uniqueId: "flamebrand",
      }),
    );
    expect(
      itemKeyStatParts(catalog, brand)
        .map((p) => p.text)
        .join(""),
    ).toContain("Burn 5/s");

    const rallyCatalog: GearCatalog = {
      ...catalog,
      uniques: {
        ...catalog.uniques,
        rally_band: {
          ...catalog.uniques.spark_band!,
          id: "rally_band",
          active: {
            id: "rally",
            name: "Rally",
            cooldownMs: 8000,
            effect: {
              kind: "rally",
              healPct: 25,
              attackSpeedPct: 20,
              durationMs: 4000,
            },
          },
        },
      },
    };
    const rally = resolveItem(
      rallyCatalog,
      owned(4, "band", { rarity: "magic", uniqueId: "rally_band" }),
    )!;
    expect(itemEffectLines(rally)).toEqual([
      {
        icon: "star",
        text: expect.stringContaining("Rally (tap)"),
        iconColor: DG_THEME.schoolArcane,
        tag: "Active",
        tagColor: DG_THEME.schoolArcane,
      },
    ]);

    const bootsCatalog: GearCatalog = {
      ...catalog,
      bases: {
        ...catalog.bases,
        boots: {
          id: "boots",
          name: "Boots",
          type: "boots",
          minItemLevel: 1,
          price: 10,
          modifiers: [{ stat: "moveSpeedPct", value: 10 }],
        },
      },
    };
    const rows = totalStatRows(
      bootsCatalog,
      { items: [owned(1, "boots")], equipped: { boots: 1 }, nextUid: 2 },
      20,
    );
    expect(rows.find((x) => x.label === "Move speed")?.value).toBe("+10%");
  });

  it("names an affix by its rolled tier band, not its first band", () => {
    const banded: AffixDef = {
      id: "of_static_gen2",
      label: "of Thunder",
      position: "suffix",
      types: ["meleeWeapon"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      tierBands: [
        { from: 1, name: "of Thunder" },
        { from: 2, name: "of Tempests" },
        { from: 3, name: "of Lightning" },
      ],
      tiers: [
        { minItemLevel: 9, min: 10, max: 15 },
        { minItemLevel: 12, min: 12, max: 17 },
        { minItemLevel: 15, min: 15, max: 20 },
      ],
      effect: { split: "convert", from: "physical", to: "lightning" },
    };
    const bandedCatalog: GearCatalog = {
      ...catalog,
      affixes: { ...catalog.affixes, of_static_gen2: banded },
    };
    const item = resolveItem(
      bandedCatalog,
      owned(31, "blade", {
        rarity: "magic",
        itemLevel: 16,
        affixes: [
          {
            id: "of_static_gen2",
            value: 18,
            roll: { raw: 18, min: 15, max: 20, tier: 15 },
          },
        ],
      }),
    )!;
    // The title already names the rolled band; every card must match it.
    expect(item.name).toBe("Blade of Lightning");
    const lines = itemDetailLines(bandedCatalog, item).filter((l) => l.tag);
    expect(lines.map((l) => l.tag)).toEqual(["of Lightning"]);
    const rollSection = itemInfoView(bandedCatalog, item).sections.find((s) =>
      s.title.startsWith("Roll #"),
    );
    expect(rollSection?.title).toBe("Roll #1 · of Lightning");
  });

  it("reads split affixes on the card, detail box, tooltip and sheet", () => {
    const def = (
      id: string,
      label: string,
      effect: AffixDef["effect"],
      min: number,
      max: number,
    ): AffixDef => ({
      id,
      label,
      position: "suffix",
      types: ["meleeWeapon"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      tiers: [{ minItemLevel: 1, min, max }],
      effect,
    });
    const splitCatalog: GearCatalog = {
      ...catalog,
      affixes: {
        ...catalog.affixes,
        of_kindling: def(
          "of_kindling",
          "of Kindling",
          {
            split: "gain",
            from: "physical",
            to: "fire",
            scope: "weapon",
            splashPct: 50,
            radiusWu: 150,
          },
          10,
          20,
        ),
        of_tides: def(
          "of_tides",
          "of Tides",
          { split: "convert", from: "physical", to: "water" },
          10,
          30,
        ),
      },
    };
    const blade = owned(1, "blade", {
      rarity: "magic",
      affixes: [
        { id: "of_kindling", value: 20 },
        { id: "of_tides", value: 30 },
      ],
    });
    const item = resolveItem(splitCatalog, blade)!;
    expect(itemStatText(splitCatalog, item)).toBe(
      "20 dmg · 0.40s · 100 reach · Gain 20% Fire · Convert 30% Water",
    );
    const lines = itemDetailLines(splitCatalog, item).filter((l) => l.tag);
    expect(lines.map((l) => [l.icon, l.text, l.tag])).toEqual([
      [
        "flame",
        "20% of physical damage added as fire on weapon hits · splash 50% within 150 wu",
        "of Kindling",
      ],
      ["droplet", "30% of physical damage becomes water", "of Tides"],
    ]);
    expect(lines[0]!.segments).toEqual([
      { text: "20%", value: true },
      {
        text: " of physical damage added as fire on weapon hits · splash 50% within 150 wu",
      },
    ]);
    const sheet = totalStatRows(
      splitCatalog,
      { items: [blade], equipped: { meleeWeapon: 1 }, nextUid: 2 },
      20,
    );
    const by = Object.fromEntries(sheet.map((row) => [row.label, row.value]));
    expect(by["Fire gain"]).toBe("20% of physical");
    expect(by["Water conversion"]).toBe("30% of physical");
    const diff = equipDiff(
      splitCatalog,
      { items: [blade], equipped: {}, nextUid: 2 },
      1,
    );
    expect(diff.find((d) => d.label === "Fire gain")).toMatchObject({
      text: "+20% Fire gain",
      better: true,
    });
    expect(diff.find((d) => d.label === "Water conversion")).toMatchObject({
      text: "+30% Water conversion",
      better: true,
    });
  });

  it("counts percent damage bonuses in the hero damage rows", () => {
    const rowsFor = (affixes: { id: string; value: number }[]) =>
      totalStatRows(
        catalog,
        {
          items: [owned(1, "cap", { affixes })],
          equipped: { helm: 1 },
          nextUid: 2,
        },
        20,
      );
    const stat = (rows: { label: string; value: string }[], label: string) =>
      Number(rows.find((r) => r.label === label)!.value);
    for (const label of ["Melee damage", "Ranged damage"]) {
      const plain = stat(rowsFor([]), label);
      const boosted = stat(rowsFor([{ id: "late", value: 20 }]), label);
      expect(boosted).toBeCloseTo(plain * 1.2, 1);
      expect(boosted).toBeGreaterThan(plain);
    }
  });

  it("totals stats with optional extras, capped to the list size", () => {
    const empty = totalStatRows(catalog, {
      items: [],
      equipped: {},
      nextUid: 1,
    });
    expect(empty.map((x) => x.label)).toEqual([
      "Max HP",
      "Armour",
      "Melee damage",
      "Ranged damage",
      "Attack speed",
    ]);
    expect(empty[1]!.value).toBe("0 · 0% DR");
    const gear = {
      items: [
        owned(1, "cap", { affixes: [{ id: "of_haste", value: 10 }] }),
        owned(2, "idol", { itemLevel: 4 }),
        owned(3, "band"),
        owned(4, "blade", {
          rarity: "legendary",
          itemLevel: 6,
          uniqueId: "flamebrand",
        }),
      ],
      equipped: { helm: 1, trinket1: 2, ring1: 3, meleeWeapon: 4 },
      nextUid: 10,
    };
    const rows = totalStatRows(catalog, gear, 20);
    const by = Object.fromEntries(rows.map((x) => [x.label, x.value]));
    expect(by.Armour).toBe("10 · 11.11% DR");
    expect(by["Attack speed"]).toBe("+10%");
    expect(by["Fire damage"]).toBe("+20%");
    expect(by["Spell power"]).toBe("+10%");
    expect(by.Lifesteal).toMatch(/%$/);
    expect(by["On-hit effects"]).toBe("1");
    expect(totalStatRows(catalog, gear)).toHaveLength(rows.length);
    expect(rows.length).toBeGreaterThan(8);
    const fast = {
      items: [owned(1, "cap"), owned(2, "boots")],
      equipped: { helm: 1 },
      nextUid: 3,
    };
    expect(
      totalStatRows(catalog, fast).some((x) => x.label === "Move speed"),
    ).toBe(false);
  });
});

describe("set progress lines", () => {
  const armourBonus: SetBonus = {
    pieces: 1,
    label: "+8 armour",
    modifiers: [{ stat: "armour", value: 8 }],
  };
  const mailCatalog = (bonuses: SetBonus[]): GearCatalog => ({
    ...panelCatalog,
    subtypeSets: {
      mail: {
        id: "mail",
        label: "Mail",
        match: { family: "mail" },
        bonuses,
      },
    },
  });
  const linesFor = (catalog: GearCatalog, item: ReturnType<typeof owned>) => {
    const save = panelSave(1, 5000, [item], { helm: 1 });
    return setProgressDetailLines(
      catalog,
      save.gear,
      resolveItem(catalog, item)!,
    );
  };

  it("dims an incomplete set and colours the rows it has earned", () => {
    const withSets = mailCatalog([
      armourBonus,
      {
        pieces: 2,
        label: "+10 max HP",
        modifiers: [{ stat: "maxHp", value: 10 }],
      },
    ]);
    const lines = linesFor(withSets, owned(1, "iron_helm"));
    expect(lines.map((line) => line.text)).toEqual([
      "Mail 1/2",
      "1 piece · +8 armour",
      "2 pieces · +10 max HP",
    ]);
    expect(lines[0]!.icon).toBe("star");
    // Incomplete: a dim headline, the earned row gold, the pending row dim.
    expect(lines[0]!.color).toBe(DG_THEME.textSecondary);
    expect(lines[1]!.color).toBe(DG_THEME.accentGoldBright);
    expect(lines[1]!.size).toBe(12);
    expect(lines[2]!.color).toBe(DG_THEME.textMuted);
  });

  it("colours a completed set gold", () => {
    const lines = linesFor(mailCatalog([armourBonus]), owned(1, "iron_helm"));
    expect(lines[0]!.text).toBe("Mail 1/1");
    expect(lines[0]!.color).toBe(DG_THEME.accentGold);
  });

  it("shows no set lines on an item outside the set", () => {
    const withSets = mailCatalog([armourBonus]);
    expect(linesFor(withSets, owned(2, "iron_sword"))).toEqual([]);
  });
});
