import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import type { TalentCatalog } from "../../talents/talentTypes";
import { gearFixture } from "../../test/gearFixture";
import { asScene, type FakeGameObject, fakeScene } from "../../test/fakeScene";
import type { SaveGame } from "../../core/save/saveTypes";
import { renderSpellCard, spellCardModel } from "./SpellBarSortSpellCard";
import { mechanicLabel, paperButton } from "./spellCardDraw";

const catalog = gearFixture();
const emptyGear = { items: [], equipped: {}, nextUid: 1 };
const noTalents = { ranks: {}, earned: 0 };

/** One-node talent trees, so a learned rank shows up as a contributor line. */
const talentCatalog = {
  config: {},
  pacts: [],
  trees: [
    {
      id: "destruction",
      name: "Destruction",
      icon: "fire",
      attunement: [],
      nodes: [
        {
          id: "deep_focus",
          name: "Deep Focus",
          icon: "focus",
          station: 1,
          maxRank: 3,
          requires: [],
          description: "",
          perRank: {
            modifiers: [{ stat: "spellPowerPct", value: 5 }],
            procs: [],
          },
        },
        {
          id: "quick_cast",
          name: "Quick Cast",
          icon: "haste",
          station: 1,
          maxRank: 2,
          requires: [],
          description: "",
          perRank: {
            modifiers: [{ stat: "cooldownPct", value: 10 }],
            procs: [],
          },
        },
        {
          id: "kindling",
          name: "Kindling",
          icon: "flame",
          station: 1,
          maxRank: 2,
          requires: [],
          description: "",
          perRank: {
            modifiers: [{ stat: "dotDamagePct", value: 25 }],
            procs: [],
          },
        },
        {
          id: "static_charge",
          name: "Static Charge",
          icon: "static",
          station: 2,
          maxRank: 1,
          requires: [],
          description: "",
          perRank: {
            modifiers: [],
            procs: [],
            abilities: [
              {
                kind: "stillness",
                rampMs: 2500,
                maxSpellDamagePct: 100,
                lightningKnockbackPct: 150,
              },
            ],
          },
        },
      ],
    },
  ],
} as unknown as TalentCatalog;

const spell = {
  id: "fixture_bolt",
  name: "Fixture Bolt",
  mechanicType: "projectile",
  cooldownMs: 4000,
  channelMs: 0,
  implementationPhase: 1,
  iconFile: "test.png",
  baseDamage: 40,
  damageType: "lightning",
} as unknown as SpellDefinition;

/** A spell with a burn, so Kindling adds a second contributor line. */
const burnSpell = {
  ...spell,
  id: "fixture_burn",
  damageType: "fire",
  onHit: { dotDps: 8, dotMs: 2500 },
} as unknown as SpellDefinition;

/** A spell with every tag the card can print, so the tag row wraps. */
const taggedSpell = {
  ...spell,
  castMs: 400,
  blastRadiusWu: 3,
  knockbackWu: 2,
  requireEnemyTarget: true,
  targetMode: "ground",
} as unknown as SpellDefinition;

const modelOf = (
  definition: SpellDefinition,
  over: {
    gear?: SaveGame["gear"];
    talents?: { ranks: Record<string, number>; earned: number };
  } = {},
) =>
  spellCardModel(definition, {
    gear: over.gear ?? emptyGear,
    talents: over.talents ?? noTalents,
    gearCatalog: catalog,
    talentCatalog,
  });

const bandedGear = {
  items: [
    {
      uid: 1,
      baseId: "band",
      rarity: "common" as const,
      itemLevel: 1,
      affixes: [],
    },
  ],
  equipped: { ring1: 1 },
  nextUid: 2,
};

/**
 * Draw a card into a fresh scene and return what the layer actually holds.
 * The scene's creation log keeps destroyed objects, so only `layer.list` can
 * tell whether a clipped line was dropped.
 */
function render(
  definition: SpellDefinition | null,
  band: number,
  over: Parameters<typeof modelOf>[1] = {},
): string[] {
  const scene = fakeScene();
  const layer = scene.add.container!(0, 0);
  renderSpellCard(
    asScene(scene),
    layer as unknown as Phaser.GameObjects.Container,
    100,
    {
      spell: definition,
      autoCast: false,
      model: definition ? modelOf(definition, over) : null,
      onClear: vi.fn(),
    },
    band,
  );
  return (layer.list as unknown as { kind: string; args: unknown[] }[])
    .filter((o) => o.kind === "text")
    .map((o) => String(o.args[2]));
}

describe("spellCardDraw clips what the band cannot hold", () => {
  it("destroys the untouched note when the band ends under it", () => {
    const labels = render(spell, 20);
    expect(labels).not.toContain("No gear or talent bonuses touch this spell.");
    // The same card at its natural height does show the note.
    expect(render(spell, 300)).toContain(
      "No gear or talent bonuses touch this spell.",
    );
  });

  it("drops the tag row when it would cross the band", () => {
    const tags = modelOf(taggedSpell).tags.join("  ·  ");
    expect(tags).not.toBe("");
    const labels = render(taggedSpell, 124);
    expect(labels).not.toContain(tags);
    expect(labels.some((l) => /^\+\d+ more$/.test(l))).toBe(false);
    expect(render(taggedSpell, 300)).toContain(tags);
  });

  it("drops the live-bonus note when it would cross the band", () => {
    const over = { talents: { ranks: { static_charge: 1 }, earned: 1 } };
    const labels = render(spell, 80, over);
    expect(labels.some((l) => l.includes("Static Charge"))).toBe(false);
    expect(
      render(spell, 300, over).some((l) => l.includes("Static Charge")),
    ).toBe(true);
  });

  it("drops the '+N more' line when even that would cross the band", () => {
    const labels = render(spell, 20);
    expect(labels.some((l) => /^\+\d+ more$/.test(l))).toBe(false);
    expect(render(spell, 120).some((l) => /^\+\d+ more$/.test(l))).toBe(true);
  });

  it("draws both build columns and their source rows", () => {
    const over = {
      gear: bandedGear,
      talents: {
        ranks: { deep_focus: 3, quick_cast: 2, kindling: 2 },
        earned: 7,
      },
    };
    const labels = render(burnSpell, 250, over);
    expect(labels.filter((l) => l === "GEAR")).toHaveLength(2);
    expect(labels.filter((l) => l === "TALENTS")).toHaveLength(2);
    expect(labels.some((l) => l.startsWith("Deep Focus —"))).toBe(true);
  });

  it("drops a source row that does not fit and counts it", () => {
    const over = {
      gear: bandedGear,
      talents: {
        ranks: {
          deep_focus: 3,
          quick_cast: 2,
          kindling: 2,
          static_charge: 1,
        },
        earned: 8,
      },
    };
    // The box gets whatever the band leaves, so the exact cut moves with the
    // card's own height: any band that keeps both headings, drops a source row
    // and draws the count proves the trim.
    const trimmed = [200, 210, 220, 230, 240, 250, 260, 270, 280, 290]
      .map((band) => render(spell, band, over))
      .find(
        (labels) =>
          labels.filter((l) => l === "GEAR").length === 2 &&
          !labels.some((l) => l.startsWith("Deep Focus —")) &&
          labels.some((l) => /^\+\d+ more$/.test(l)),
      );
    expect(trimmed).toBeDefined();
  });

  it("draws no skeleton bar for an empty card with no band left", () => {
    const labels = render(null, 0);
    expect(labels).toEqual([]);
  });
});

describe("spellCardDraw labels and buttons", () => {
  it("spells out an unknown mechanic, including a bare aoe", () => {
    expect(mechanicLabel("ground_aoe")).toBe("Ground AoE");
    expect(mechanicLabel("ice_wall")).toBe("Wall");
  });

  it("leaves an unnamed button unnamed and names a named one", () => {
    const scene = fakeScene();
    const layer = scene.add.container!(
      0,
      0,
    ) as unknown as Phaser.GameObjects.Container;
    const plain = paperButton(
      asScene(scene),
      layer,
      { x: 0, y: 0, w: 20, h: 10 },
      { label: "Ok", fontSize: 6, onPress: vi.fn() },
    );
    expect(
      (plain as unknown as FakeGameObject).last("setName"),
    ).toBeUndefined();
    const press = vi.fn();
    const named = paperButton(
      asScene(scene),
      layer,
      { x: 0, y: 20, w: 20, h: 10 },
      { label: "Go", fontSize: 6, name: "go-button", onPress: press },
    );
    expect((named as unknown as FakeGameObject).last("setName")).toEqual([
      "go-button",
    ]);
    named.emit("pointerdown");
    expect(press).toHaveBeenCalledTimes(1);
  });
});

describe("spellCardDraw school tones", () => {
  it("paints a card for every pool school", () => {
    for (const damageType of [
      "water",
      "frost",
      "fire",
      "lightning",
      "arcane",
    ]) {
      const def = { ...spell, damageType } as unknown as SpellDefinition;
      expect(render(def, 300)).toContain("STAT");
    }
    // Water damage rolls up to frost, so the water tone is reached by an
    // authored pool school rather than by a damage type.
    const authored = {
      ...spell,
      poolSchool: "water",
    } as unknown as SpellDefinition;
    expect(render(authored, 300)).toContain("STAT");
  });
});

describe("spellCardDraw build box columns", () => {
  it("draws a column that has sources but no total line", () => {
    const scene = fakeScene();
    const layer = scene.add.container!(
      0,
      0,
    ) as unknown as Phaser.GameObjects.Container;
    const base = modelOf(spell);
    renderSpellCard(
      asScene(scene),
      layer,
      100,
      {
        spell,
        autoCast: false,
        model: {
          ...base,
          untouched: false,
          gear: {
            title: "Gear",
            totals: "",
            rows: [{ name: "Band", text: "+0%" }],
          },
        },
        onClear: () => {},
      },
      300,
    );
    const drawn = (layer.list as unknown as { kind: string; args: unknown[] }[])
      .filter((o) => o.kind === "text")
      .map((o) => String(o.args[2]));
    expect(drawn).toContain("GEAR");
    expect(drawn).toContain("Band — +0%");
  });
});
