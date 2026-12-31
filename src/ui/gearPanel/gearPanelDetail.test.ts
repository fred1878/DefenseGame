import type Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import type { EquipSlot } from "../../gear/gearTypes";
import { asScene, type FakeGameObject, fakeScene } from "../../test/fakeScene";
import { DG_THEME } from "../theme/dgTheme";
import { SHOP_SKINS } from "../theme/shopTheme";
import { DgKit } from "./dgPanelKit";
import { createDetailBox } from "./gearPanelDetail";
import { emptyDetail } from "./shopPanelView";

function makeDetail(onCompareSlot?: (slot: EquipSlot) => void) {
  const scene = fakeScene();
  const root = (
    scene.add as unknown as {
      container: (...args: unknown[]) => unknown;
    }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  const detail = createDetailBox(
    kit,
    500,
    700,
    () => undefined,
    undefined,
    onCompareSlot ?? null,
  );
  /** Created with this glyph as their text, oldest first. */
  const glyph = (ch: string) =>
    scene.made("text").filter((t) => t.args[2] === ch);
  return { scene, detail, glyph };
}

/** Enough stat lines and compare rows to grow the card over its base top. */
function longView() {
  const d = emptyDetail();
  d.name = "Longsword";
  d.lines = Array.from({ length: 12 }, (_, i) => ({
    text: `stat ${i}`,
    iconColor: "#ffffff",
    tag: "",
  }));
  d.compareTitle = "COMPARED WITH EQUIPPED";
  d.rows = Array.from({ length: 8 }, (_, i) => ({
    label: `row ${i}`,
    from: "1",
    to: "2",
    delta: "▲1",
    better: true,
  }));
  d.infoView = {
    title: "Longsword",
    subtitle: "",
    color: "#ffffff",
    sections: [],
  };
  return d;
}

describe("createDetailBox rarity ink", () => {
  it("tints the oak tile with jewel magic and leaves steel on the catalog colour", () => {
    const scene = fakeScene({ textures: ["ui_icons_24", "ui_icons_48"] });
    const root = (
      scene.add as unknown as {
        container: (...args: unknown[]) => unknown;
      }
    ).container(0, 0);
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
      SHOP_SKINS.trader,
    );
    const detail = createDetailBox(kit, 500, 900, null, SHOP_SKINS.trader);
    const d = emptyDetail();
    d.name = "Cinder Blade";
    d.nameColor = "#93c5fd";
    d.tile = { icon: "sword", color: "#93c5fd", badge: "2" };
    d.against = "Rusty Sword";
    d.againstColor = "#93c5fd";
    d.compareTitle = "COMPARED WITH EQUIPPED";
    d.rows = [
      { label: "Damage", from: "1", to: "2", delta: "▲1", better: true },
    ];
    detail.show(d, "");
    const jewel = scene
      .made("image")
      .find((img) => img.last("setTint")?.[0] === 0x3b82f6);
    expect(jewel).toBeDefined();
  });
});

describe("createDetailBox effect rows", () => {
  it("draws a gained unique as one sentence, not a stat column", () => {
    const { detail, scene } = makeDetail();
    const d = emptyDetail();
    d.name = "Spark Band";
    d.compareTitle = "COMPARED WITH EQUIPPED";
    d.rows = [
      {
        label: "Unique · 4 dmg back",
        from: "",
        to: "",
        delta: "GAINED",
        better: true,
        effect: true,
      },
    ];
    detail.show(d, "");
    const texts = scene.made("text");
    const shown = (want: string) =>
      texts.some((t) => t.last("setText")?.[0] === want);
    expect(shown("Unique · 4 dmg back")).toBe(true);
    expect(shown("GAINED")).toBe(true);
  });
});

/** A card with one compare row, as an item's sheet shows it. */
function compareView(row: {
  label: string;
  from: string;
  to: string;
  delta: string;
  better: boolean;
}) {
  const d = emptyDetail();
  d.name = "Gold Ring";
  d.compareTitle = "COMPARED WITH EQUIPPED";
  d.rows = [row];
  return d;
}

describe("createDetailBox compare inks", () => {
  it("paints a stat label in its row's ink, and repaints it on a flip", () => {
    const { scene, detail } = makeDetail();
    detail.show(
      compareView({
        label: "Fire damage",
        from: "4",
        to: "2",
        delta: "▼2",
        better: false,
      }),
      "",
    );
    const texts = scene.made("text");
    const label = texts.find((t) => t.last("setText")?.[0] === "Fire damage");
    expect(label?.last("setColor")).toEqual([DG_THEME.stateNegative]);
    // The next item reuses that slot, so its label must take the better ink.
    detail.show(
      compareView({
        label: "Physical damage",
        from: "21.98",
        to: "29.98",
        delta: "▲8",
        better: true,
      }),
      "",
    );
    expect(label?.last("setText")).toEqual(["Physical damage"]);
    expect(label?.last("setColor")).toEqual([DG_THEME.statePositive]);
  });
});

describe("createDetailBox empty compare", () => {
  it("says so when the two items share every stat", () => {
    const { scene, detail } = makeDetail();
    const d = emptyDetail();
    d.name = "Gold Ring";
    d.compareTitle = "COMPARED WITH EQUIPPED";
    d.against = "Empty slot";
    d.rows = [];
    detail.show(d, "");
    const shown = scene
      .made("text")
      .some((t) => t.last("setText")?.[0] === "No stat change");
    expect(shown).toBe(true);
  });
});

/**
 * The fake scene's Texts keep `width` 0 and never track `.text`, so `fitText`
 * cannot trim and the card cannot tell a cut line from a whole one. Give every
 * created Text the measuring `setText` Phaser's own Text has.
 */
function measureTexts(scene: ReturnType<typeof fakeScene>): void {
  for (const t of scene.made("text")) {
    const text = t as FakeGameObject & {
      setText: (s: string) => FakeGameObject;
      text: string;
    };
    const shown = (text.last("setText")?.[0] as string | undefined) ?? "";
    text.setText = (s) => {
      text.calls.push(["setText", [s]]);
      text.text = s;
      text.width = s.length * 7;
      return text;
    };
    text.setText(shown);
  }
}

/** One stat line with a tag, as a unique's card shows it. */
function taggedView(text: string) {
  const d = emptyDetail();
  d.name = "Static Cuff";
  d.lines = [{ text, iconColor: "#ffffff", tag: "Unique" }];
  d.infoView = {
    title: "Static Cuff",
    subtitle: "",
    color: "#ffffff",
    sections: [],
  };
  return d;
}

describe("createDetailBox truncation cue", () => {
  it("keeps the i while every shown line reads whole", () => {
    const { scene, detail, glyph } = makeDetail();
    // The first show builds the slots; measuring starts from the second.
    detail.show(taggedView("6 aura"), "");
    measureTexts(scene);
    detail.show(taggedView("6 aura"), "");
    expect(glyph("i")[0]!.text).toBe("i");
  });

  it("swaps the i for an ellipsis when a line had to be cut", () => {
    const { scene, detail, glyph } = makeDetail();
    detail.show(taggedView("6 aura"), "");
    measureTexts(scene);
    detail.show(
      taggedView(
        "a rolled line of stats that runs past the card edge and has to be cut",
      ),
      "",
    );
    expect(glyph("i")[0]!.text).toBe("…");
  });
});

describe("createDetailBox tall compare", () => {
  it("draws every row when the table is wider than the first eight slots", () => {
    const { scene, detail } = makeDetail();
    const d = emptyDetail();
    d.name = "Longsword";
    d.compareTitle = "COMPARED WITH EQUIPPED";
    d.rows = Array.from({ length: 12 }, (_, i) => ({
      label: `row ${i}`,
      from: "1",
      to: "2",
      delta: "▲1",
      better: true,
    }));
    detail.show(d, "");
    const shown = (want: string) =>
      scene
        .made("text")
        .some((t) => t.last("setText")?.[0] === want && t.visible);
    expect(shown("row 0")).toBe(true);
    expect(shown("row 11")).toBe(true);
  });
});

describe("createDetailBox corner buttons", () => {
  it("builds them for a growing item and keeps them on the card", () => {
    const { scene, detail, glyph } = makeDetail();
    // An idle card draws neither button.
    detail.show(null, "");
    expect(glyph("i")).toHaveLength(0);
    expect(glyph("–")).toHaveLength(0);

    // A long item grows the card upward and earns both buttons.
    detail.show(longView(), "");
    const [info] = glyph("i");
    const [shrink] = glyph("–");
    expect(info).toBeDefined();
    expect(shrink).toBeDefined();
    const grownY = info!.y;
    expect(grownY).toBeLessThan(525);
    // The grown card shows every stat line, not the first ten.
    expect(
      scene
        .made("text")
        .some((t) => t.last("setText")?.[0] === "stat 11" && t.visible),
    ).toBe(true);
    expect(shrink!.y).toBe(grownY);

    // The card shrinks back to its base top: the buttons must follow it.
    detail.show(emptyDetail(), "");
    // Glyph centre sits 36 px under the card top (14 inset + half the 44 px box).
    expect(info!.y).toBe(536);
    expect(shrink!.y).toBe(536);
    // Neither view earns them now.
    expect(info!.visible).toBe(false);
    expect(shrink!.visible).toBe(false);
  });

  it("shrinks back to its base top and flips the dash to a plus", () => {
    const { scene, detail, glyph } = makeDetail();
    detail.show(longView(), "");
    const [infoGlyph] = glyph("i");
    expect(infoGlyph!.y).toBeLessThan(525);
    // The 52 px corner zones: the minimise button sits left of the info one.
    const zones = scene
      .made("rectangle")
      .filter((r) => r.args[2] === 52 && r.args[3] === 52)
      .sort((a, b) => (a.args[0] as number) - (b.args[0] as number));
    zones[0]!.emit("pointerup");
    const [shrink] = glyph("–");
    expect(shrink!.last("setText")).toEqual(["+"]);
    expect(shrink!.y).toBe(536);
    expect(infoGlyph!.y).toBe(536);
  });
});

describe("createDetailBox info tap", () => {
  it("hands the shown item's info view to the tap handler", () => {
    const scene = fakeScene();
    const root = (
      scene.add as unknown as {
        container: (...args: unknown[]) => unknown;
      }
    ).container(0, 0);
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
    );
    const onInfo = vi.fn();
    const detail = createDetailBox(kit, 500, 700, onInfo);
    /** The two 52 px corner zones, left (minimise) first. */
    const cornerZones = () =>
      scene
        .made("rectangle")
        .filter((r) => r.args[2] === 52 && r.args[3] === 52)
        .sort((a, b) => (a.args[0] as number) - (b.args[0] as number));

    // An idle card disables the button, so a tap hands nothing over.
    detail.show(emptyDetail(), "");
    cornerZones()[1]!.emit("pointerup");
    expect(onInfo).not.toHaveBeenCalled();

    const d = longView();
    detail.show(d, "");
    cornerZones()[1]!.emit("pointerup");
    expect(onInfo).toHaveBeenCalledWith(d.infoView);
  });
});

describe("createDetailBox two-slot compare", () => {
  it("draws ring slot chips, calls back with the tapped slot, and hides them on another item", () => {
    const picked: EquipSlot[] = [];
    const { scene, detail } = makeDetail((slot) => picked.push(slot));
    const d = emptyDetail();
    d.name = "Gold Ring";
    d.compareTitle = "Compared with equipped";
    d.against = "Ring One";
    d.compareSlots = [
      { slot: "ring1", label: "Ring 1", selected: true },
      { slot: "ring2", label: "Ring 2", selected: false },
    ];
    detail.show(d, "");
    const labels = scene.made("text");
    const ring1 = labels.find((t) => t.last("setText")?.[0] === "RING 1");
    const ring2 = labels.find((t) => t.last("setText")?.[0] === "RING 2");
    expect(ring1?.visible).toBe(true);
    expect(ring2?.visible).toBe(true);
    const chips = scene
      .made("rectangle")
      .filter((r) => r.args[2] === 68 && r.args[3] === 20);
    expect(chips).toHaveLength(2);
    chips[1]!.emit("pointerup");
    expect(picked).toEqual(["ring2"]);

    detail.show(
      compareView({
        label: "Armour",
        from: "2",
        to: "4",
        delta: "▲2",
        better: true,
      }),
      "",
    );
    expect(ring1?.visible).toBe(false);
    expect(ring2?.visible).toBe(false);
    chips[1]!.emit("pointerup");
    expect(picked).toEqual(["ring2"]);
  });

  it("ignores a slot chip tap when no handler is set", () => {
    const { scene, detail } = makeDetail();
    const d = emptyDetail();
    d.name = "Gold Ring";
    d.compareTitle = "Compared with equipped";
    d.compareSlots = [
      { slot: "ring1", label: "Ring 1", selected: true },
      { slot: "ring2", label: "Ring 2", selected: false },
    ];
    detail.show(d, "");
    const chips = scene
      .made("rectangle")
      .filter((r) => r.args[2] === 68 && r.args[3] === 20);
    expect(() => chips[0]!.emit("pointerup")).not.toThrow();
  });
});

describe("createDetailBox no-grow", () => {
  it("keeps a tall interior card on its base top", () => {
    const scene = fakeScene();
    const root = (
      scene.add as unknown as {
        container: (...args: unknown[]) => unknown;
      }
    ).container(0, 0);
    const kit = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
    );
    const detail = createDetailBox(
      kit,
      500,
      700,
      () => undefined,
      undefined,
      null,
      false,
    );
    detail.show(longView(), "");
    const info = scene
      .made("text")
      .find((t) => t.last("setText")?.[0] === "i" || t.args[2] === "i");
    expect(info).toBeDefined();
    expect(info!.y).toBeGreaterThanOrEqual(514);
  });
});

describe("createDetailBox setShown", () => {
  it("hides the idle plate and shows it again for a selected item", () => {
    const { scene, detail } = makeDetail();
    detail.show(null, "Tap a card to see its stats and compare.");
    detail.setShown(false);
    const plates = scene.made("graphics");
    expect(plates.some((g) => g.last("setVisible")?.[0] === false)).toBe(true);
    expect(detail.blockTap).toBeDefined();
    const d = longView();
    d.tile = { icon: "sword", color: "#ffffff", badge: "1" };
    detail.show(d, "");
    detail.setShown(true);
    expect(plates.some((g) => g.last("setVisible")?.[0] === true)).toBe(true);
    const bare = emptyDetail();
    bare.name = "Note";
    detail.show(bare, "");
    detail.setShown(true);
    detail.setShown(false);
  });
});

describe("createDetailBox value runs", () => {
  it("paints a value run in the body ink when the line has no roll colour", () => {
    const { scene, detail } = makeDetail();
    const d = emptyDetail();
    d.name = "Torch";
    d.lines = [
      {
        text: "+4 Fire damage",
        iconColor: "#ffffff",
        tag: "",
        segments: [{ text: "+4", value: true }, { text: " Fire damage" }],
      },
    ];
    detail.show(d, "");
    const run = scene.made("text").find((t) => t.last("setText")?.[0] === "+4");
    expect(run).toBeDefined();
    expect(run!.last("setColor")).toEqual([DG_THEME.textPrimary]);
  });
});
