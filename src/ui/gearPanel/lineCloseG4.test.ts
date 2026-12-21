import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AffixDef, GearCatalog } from "../../gear/gearTypes";
import { owned, panelCatalog } from "../../test/gearPanelFixture";
import { asScene, fakeScene } from "../../test/fakeScene";
import { shopSkin } from "../theme/shopTheme";
import { type CardLabel, createCardLabel } from "./cardLabelAtlas";
import { DgKit } from "./dgPanelKit";
import { attachPurseCoin } from "./dgKit/boxPaint";
import { createDetailBox } from "./gearPanelDetail";
import { totalStatRows } from "./gearStatRows";
import type { ShopUpgradeView } from "./shopPanelLogic";
import { createShopUpgradeSheet } from "./shopUpgradeSheet";

afterEach(() => {
  vi.unstubAllGlobals();
});

function makeKit() {
  const scene = fakeScene();
  (scene.textures as unknown as { exists: (key: string) => boolean }).exists =
    () => true;
  const root = (
    scene.add as unknown as { container: (...a: unknown[]) => unknown }
  ).container(0, 0);
  const kit = new DgKit(
    asScene(scene),
    root as unknown as Phaser.GameObjects.Container,
  );
  return { scene, kit };
}

const VIEW: ShopUpgradeView = {
  title: "Test Market",
  level: 0,
  maxLevel: 3,
  cost: 120,
  maxed: false,
  affordable: true,
  rows: [{ label: "Stock on the stall", now: "2 items", next: "3 items" }],
  roast: "120g and I'll put the better stock out. Maybe.",
};

function setupSheet() {
  const scene = fakeScene();
  const zone = { input: { enabled: true }, list: [] as unknown[] };
  const panel = {
    root: { input: { enabled: true }, list: [zone] },
  };
  const hooks = { confirm: vi.fn(), close: vi.fn() };
  const sheet = createShopUpgradeSheet(
    asScene(scene),
    shopSkin("trader"),
    hooks,
    panel.root as never,
  );
  const zones = () =>
    scene
      .made("rectangle")
      .filter((r) => r.callsTo("setInteractive").length > 0);
  return { scene, sheet, hooks, zones };
}

describe("shop upgrade sheet taps", () => {
  it("handles backdrop, face, footer and close taps", () => {
    const { sheet, hooks, zones } = setupSheet();
    sheet.open(VIEW);
    const tapZones = zones();
    expect(tapZones).toHaveLength(6);

    // A tap around the sheet closes it; a tap on its face does not.
    tapZones[0]!.emit("pointerup", { x: 10, y: 10 });
    expect(hooks.close).toHaveBeenCalledTimes(1);
    tapZones[0]!.emit("pointerup", { x: 270, y: 500 });
    expect(hooks.close).toHaveBeenCalledTimes(1);

    tapZones[1]!.emit("pointerup");
    tapZones[2]!.emit("pointerup");
    expect(hooks.confirm).not.toHaveBeenCalled();
    expect(hooks.close).toHaveBeenCalledTimes(1);

    tapZones[3]!.emit("pointerup");
    expect(hooks.confirm).toHaveBeenCalledTimes(1);

    tapZones[4]!.emit("pointerup");
    expect(hooks.close).toHaveBeenCalledTimes(2);

    tapZones[5]!.emit("pointerup");
    expect(hooks.close).toHaveBeenCalledTimes(3);
    sheet.destroy();
  });

  it("handles the DONE button tap on a bought view", () => {
    const { sheet, hooks, zones } = setupSheet();
    sheet.open({
      ...VIEW,
      bought: {
        level: 1,
        gold: 120,
        rows: [
          { label: "Stock on the stall", now: "2 items", next: "3 items" },
        ],
        roast: "Level 1. Try not to break the good one.",
      },
    });
    const tapZones = zones();
    expect(tapZones).toHaveLength(4);
    tapZones[1]!.emit("pointerup");
    expect(hooks.close).not.toHaveBeenCalled();
    tapZones[2]!.emit("pointerup");
    expect(hooks.close).toHaveBeenCalledTimes(1);
    sheet.destroy();
  });
});

describe("attachPurseCoin", () => {
  it("moves the coin when the label text changes", () => {
    const setText = vi.fn();
    const shrink = vi.fn();
    const label = {
      width: () => 20,
      setText,
      shrink,
    } as unknown as CardLabel;
    setText.mockReturnValue(label);
    shrink.mockReturnValue(label);
    const coin = { setX: vi.fn() } as unknown as Phaser.GameObjects.Image;

    attachPurseCoin(label, coin, 100);
    expect(coin.setX).toHaveBeenLastCalledWith(71);

    expect(label.setText("250g")).toBe(label);
    expect(setText).toHaveBeenCalledWith("250g");
    expect(coin.setX).toHaveBeenLastCalledWith(71);

    expect(label.shrink("250g", 80)).toBe(label);
    expect(shrink).toHaveBeenCalledWith("250g", 80, undefined);
    expect(coin.setX).toHaveBeenCalledTimes(3);
  });
});

describe("tile badge box getter", () => {
  it("reports the lazily built badge box", () => {
    const { kit } = makeKit();
    const tile = kit.tile(40, 300, 64, null);
    expect(tile.badgeBox).toBeNull();
    tile.show({ icon: "sword", color: "#ff8800", badge: "3" });
    expect(tile.badgeBox).not.toBeNull();
  });
});

describe("detail card tap blocker", () => {
  it("stops propagation of a press on the card", () => {
    const { kit } = makeKit();
    const detail = createDetailBox(kit, 500, 700, () => undefined);
    const stopPropagation = vi.fn();
    const zone = detail.blockTap.zone as unknown as {
      emit: (event: string, ...args: unknown[]) => void;
    };
    zone.emit("pointerup", undefined, undefined, undefined, {
      stopPropagation,
    });
    expect(stopPropagation).toHaveBeenCalledTimes(1);
  });
});

describe("totalStatRows ramp rows", () => {
  it("prints one row per ramp", () => {
    const climbing: AffixDef = {
      id: "climbing",
      label: "Climbing",
      position: "suffix",
      types: ["helm"],
      weight: 1,
      pool: "stat",
      trigger: "hit",
      effect: {
        stat: "maxHp",
        ramp: {
          source: "consecutiveHit",
          perStack: 1,
          maxStacks: 4,
          decayMs: 4000,
        },
      },
      tiers: [{ minItemLevel: 1, min: 1, max: 1 }],
    };
    const catalog: GearCatalog = {
      ...panelCatalog,
      affixes: { ...panelCatalog.affixes, climbing },
    };
    const item = owned(1, "iron_helm", {
      rarity: "magic",
      itemLevel: 5,
      affixes: [{ id: "climbing", value: 1 }],
    });
    const rows = totalStatRows(
      catalog,
      { items: [item], equipped: { helm: 1 }, nextUid: 2 },
      20,
    );
    expect(rows).toContainEqual({
      label: "Max HP per stack (max 4)",
      value: "+1",
    });
  });
});

describe("card font atlas rejected load", () => {
  it("clears the loading marker after a failed font load", async () => {
    const load = vi.fn(() => Promise.reject(new Error("font load failed")));
    vi.stubGlobal("document", {
      fonts: { check: () => false, load },
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => null,
      }),
    });
    const { kit } = makeKit();
    const style = { size: 23, bold: true, color: "#ffffff" } as const;

    expect(createCardLabel(kit, 0, 0, "Sword", style).bitmap).toBe(false);
    expect(load).toHaveBeenCalledTimes(1);

    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(createCardLabel(kit, 0, 0, "Sword", style).bitmap).toBe(false);
    expect(load).toHaveBeenCalledTimes(2);
  });
});
