/**
 * Panel data edges: a carried consumable with no price, a purse line with a
 * locked piece, a bag selection whose item is gone, label fitting on text with
 * no font, and the two kit painters' default shapes.
 */
import type Phaser from "phaser";
import { describe, expect, it } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { createRng } from "../../core/rng";
import type { SaveGame } from "../../core/save/saveTypes";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  inventoryPanelCtx,
  owned,
  panelBuildings,
  panelSave,
  shopPanelCtx,
} from "../../test/gearPanelFixture";
import { DgKit } from "./dgPanelKit";
import { bagPurseLine } from "./shopPanelActions";
import {
  bagEntries,
  carriedConsumables,
  selectedItem,
  sortEntries,
  type PanelEntry,
} from "./gearPanelEntries";
import { createGearPanelState } from "./gearPanelLogic";
import { reduceGearPanel } from "./gearPanelReduce";
import { fitText, lineWidth } from "./labelAtlas/labelFit";

/** A save carrying one potion, one helm and nothing else. */
function saveWithPotion(extra: Partial<SaveGame> = {}): SaveGame {
  const save = createNewSave();
  return {
    ...save,
    gold: 500,
    consumables: { minor_healing_potion: 2 },
    gear: {
      ...save.gear,
      items: [owned(1, "iron_helm")],
      nextUid: 9,
    },
    ...extra,
  };
}

describe("consumable entries", () => {
  it("sorts a mixed list with a price-less potion after the gear", () => {
    const save = saveWithPotion();
    const entries: PanelEntry[] = [
      ...carriedConsumables(inventoryPanelCtx, save),
      ...bagEntries(inventoryPanelCtx, save),
    ];
    expect(entries.length).toBe(2);
    const value = sortEntries(entries, "value");
    expect(value[0]!.kind).toBe("item");
    expect(value[1]!.kind).toBe("consumable");
    // "slot" mode gives the gear a longer key than a potion: the compare reads
    // past the potion's own key list.
    const slot = sortEntries(entries, "slot");
    expect(slot).toHaveLength(2);
  });

  it("names the locked pieces in the purse line", () => {
    const save = saveWithPotion();
    save.gear = { ...save.gear, lockedUids: [1] };
    const line = bagPurseLine(inventoryPanelCtx, save);
    expect(line).toContain("1 locked");
  });

  it("reports no waiting upgrade for a panel with no shop", () => {
    const line = bagPurseLine(inventoryPanelCtx, saveWithPotion());
    expect(line).not.toContain("waiting");
  });

  it("reports no waiting upgrade for a shop with no level prices", () => {
    const ctx = shopPanelCtx("blacksmith");
    const line = bagPurseLine(ctx, saveWithPotion());
    expect(line).not.toContain("waiting");
  });

  it("counts shop upgrades the purse can afford", () => {
    const ctx = shopPanelCtx("trader", true);
    const [first, second] = panelBuildings.trader.costByLevel;
    const save = panelSave(1, first! + second!, []);
    expect(bagPurseLine(ctx, save)).toContain("2 upgrades waiting");
  });

  it("selects nothing when the bag has lost the chosen item", () => {
    const state = { ...createGearPanelState(), selectedUid: 404 };
    expect(selectedItem(inventoryPanelCtx, saveWithPotion(), state)).toBeNull();
  });
});

describe("upgrade commands without a debug policy", () => {
  it("upgrades a shop whose panel has no registry", () => {
    const ctx = shopPanelCtx("blacksmith", true);
    const save = saveWithPotion();
    const r = reduceGearPanel(ctx, save, createGearPanelState("shop"), {
      type: "upgradeShop",
    });
    expect(typeof r.state.status).toBe("string");
    expect(r.save.gold).toBeLessThan(save.gold);
  });

  it("rerolls a trader whose panel has no registry", () => {
    const ctx = {
      ...shopPanelCtx("trader", true),
      shop: { ...shopPanelCtx("trader", true).shop!, rng: createRng(7) },
    };
    const save = { ...saveWithPotion(), gold: 5000 };
    const r = reduceGearPanel(ctx, save, createGearPanelState("shop"), {
      type: "reroll",
    });
    expect(typeof r.state.status).toBe("string");
  });
});

/** A Text stand-in with Phaser's measuring surface (6 px a character at 12 px). */
function styledText(str: string) {
  const t = {
    text: str,
    width: str.length * 6,
    style: {
      color: "#ffffff",
      fontStyle: "normal",
      fontSize: "12px",
      fontFamily: "Test",
      strokeThickness: 0,
    } as Record<string, unknown>,
    letterSpacing: 0 as number | undefined,
    padding: null as { left: number; right: number } | null,
    context: {
      font: "",
      measureText(s: string) {
        return { width: s.length * 6 };
      },
    },
    setText(s: string) {
      t.text = s;
      t.width = s.length * 6;
      return t;
    },
    setFontSize(px: number) {
      t.style.fontSize = `${px}px`;
      return t;
    },
  };
  return t;
}

const asText = (t: unknown) => t as unknown as Phaser.GameObjects.Text;

describe("lineWidth edges", () => {
  it("leaves a wrapped label to Phaser", () => {
    const t = styledText("aaaa");
    t.style.wordWrap = { width: 40 };
    expect(lineWidth(asText(t), "aaaa")).toBeNull();
  });

  it("leaves a two-line label to Phaser", () => {
    expect(lineWidth(asText(styledText("")), "a\nb")).toBeNull();
  });

  it("measures a label with no letter spacing and no stroke", () => {
    const t = styledText("");
    t.letterSpacing = undefined;
    delete t.style.strokeThickness;
    expect(lineWidth(asText(t), "abcd")).toBe(24);
  });

  it("measures a spaced label one glyph at a time", () => {
    const t = styledText("");
    t.letterSpacing = 4;
    // Four glyphs at 6 px plus three 4 px gaps.
    expect(lineWidth(asText(t), "abcd")).toBe(36);
  });

  it("fits a label whose font left the style between two calls", () => {
    const t = styledText("");
    fitText(asText(t), "abcdef", 18);
    expect(t.text).toBe("ab…");
    // The memo now has to answer for a text with no font family.
    delete t.style.fontFamily;
    const out = fitText(asText(t), "abcdef", 30);
    expect(out.length).toBeGreaterThan(0);
  });
});

describe("kit default shapes", () => {
  function kit() {
    const scene = fakeScene();
    (scene.textures as unknown as { exists: () => boolean }).exists = () =>
      true;
    const root = (
      scene.add as unknown as { container: (...a: unknown[]) => unknown }
    ).container(0, 0);
    return new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
    );
  }

  it("rounds a tile that names no radius", () => {
    const scene = fakeScene();
    (scene.textures as unknown as { exists: () => boolean }).exists = () =>
      true;
    const root = (
      scene.add as unknown as { container: (...a: unknown[]) => unknown }
    ).container(0, 0);
    const k = new DgKit(
      asScene(scene),
      root as unknown as Phaser.GameObjects.Container,
    );
    const tile = k.tile(0, 0, 32, null, {
      skin: { fill: "#101010", rim: "#ffffff" },
    });
    tile.show({ icon: "sword", color: "#ff8800", badge: "" });
    const radii = scene
      .made("graphics")
      .flatMap((g) => g.callsTo("fillRoundedRect"))
      .map((args) => args[4]);
    expect(radii).toContain(8);
  });

  it("keeps the other side of a button when a set names one", () => {
    const k = kit();
    const btn = k.button(10, 20, 100, 30, "Buy", "buy", null, () => undefined);
    btn.set({ w: 120 });
    btn.set({ x: 14 });
    expect(btn.box.y).toBe(20);
  });
});
