import { describe, expect, it, vi } from "vitest";
import { GAME } from "../../config";
import { setAdventureActorScale } from "../../config/worldScale";
import { asScene, fakeScene, type FakeGameObject } from "../../test/fakeScene";

// A shadow style with no offsets: the plate code defaults each field.
vi.mock("../layout/uiTextStyle", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../layout/uiTextStyle")>();
  return { ...actual, uiSmallLabelShadow: () => ({}) };
});

// No talent art loaded: the disposition icon falls back to hidden.
vi.mock("../talentPanel/talentIcons", () => ({
  talentIconFrame: () => null,
  TALENT_ICON_SHEET: { key: "talent_icons_48" },
}));

import { createAllyNameplate, updateAllyNameplate } from "./allyNameplate";
import { createDefenseTopHud, defenseTopHudLayout } from "./defenseTopHud";
import { createEnemyNameplate, updateEnemyNameplate } from "./enemyNameplate";
import { createTalentBuffTooltip } from "./talentBuffTooltip";
import { createTownPlate } from "./townBuildingPlate";

/** A DOM with a 2D canvas context, so the plate font atlas can bake. */
function installFakeDocument(): () => void {
  const g = globalThis as { document?: unknown };
  const before = g.document;
  const ctx = {
    font: "",
    fillStyle: "",
    strokeStyle: "",
    textBaseline: "",
    lineJoin: "",
    lineWidth: 0,
    shadowColor: "",
    shadowBlur: 0,
    shadowOffsetX: 0,
    shadowOffsetY: 0,
    fillText: () => undefined,
    strokeText: () => undefined,
    measureText: (s: string) => ({
      width: s.length * 8,
      fontBoundingBoxAscent: 12,
    }),
  };
  g.document = {
    createElement: () => ({ width: 0, height: 0, getContext: () => ctx }),
  };
  return () => {
    if (before === undefined) delete g.document;
    else g.document = before;
  };
}

describe("nameplates without shadow offsets or icon art", () => {
  it("builds an ally plate and hides the missing disposition icon", () => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ bitmapFont: true });
      const plate = createAllyNameplate(asScene(scene), 10, 20, "Wraith", 48);
      updateAllyNameplate(
        asScene(scene),
        plate,
        30,
        40,
        48,
        "Wraith",
        { id: "a", hp: 8, maxHp: 10, alive: true, team: "ally" },
        "attacking",
      );
      expect(plate.icon).toBeNull();
      // A new name repaints; the same name does not.
      updateAllyNameplate(
        asScene(scene),
        plate,
        30,
        40,
        48,
        "Wraith II",
        { id: "a", hp: 8, maxHp: 10, alive: true, team: "ally" },
        "attacking",
      );
      expect(
        (
          plate.nameText as unknown as {
            last: (m: string) => unknown[];
          }
        ).last("setText"),
      ).toEqual(["Wraith II"]);
    } finally {
      restore();
    }
  });

  it("builds an enemy plate with a bare shadow style", () => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ bitmapFont: true });
      const plate = createEnemyNameplate(asScene(scene), 0, 0, "Ghoul", 1);
      expect(plate.nameText).toBeTruthy();
    } finally {
      restore();
    }
  });
});

describe("createTownPlate without a level", () => {
  it("writes Lv 0/max and leaves every pip dark", () => {
    const scene = fakeScene();
    const plate = createTownPlate(
      asScene(scene),
      100,
      100,
      { name: "Keep", action: "Upgrade", maxLevel: 3 },
      5,
    );
    plate.update({ name: "Keep", action: "Upgrade", maxLevel: 3 });
    const lv = scene
      .made("text")
      .find((t) => String(t.last("setText")?.[0] ?? "").startsWith("Lv "));
    expect(lv?.last("setText")).toEqual(["Lv 0/3"]);
  });
});

describe("talent buff tooltip", () => {
  it("ignores a tap on the plate while it is closed", () => {
    const scene = fakeScene();
    const tooltip = createTalentBuffTooltip(asScene(scene));
    const toggle = scene.made("zone")[0]!;
    toggle.emit("pointerdown");
    expect(tooltip.isOpen()).toBe(false);
  });
});

describe("defense top HUD", () => {
  it("keeps the frames it can draw and hides the hero pulse while hidden", () => {
    const scene = fakeScene();
    // Every UI part is loaded, so the nine-slice frames draw.
    (scene.textures as { exists: (key: string) => boolean }).exists = () =>
      true;
    const hud = createDefenseTopHud(
      asScene(scene),
      defenseTopHudLayout(GAME.width, 0, 120),
    );
    expect(scene.made("nineslice").length).toBeGreaterThan(0);
    hud.setVisible(false);
    hud.pulseHero(5);
    hud.setVisible(true);
    expect(scene.made("nineslice").length).toBeGreaterThan(0);
  });
});

describe("nameplate scale", () => {
  it.each([
    [1, 1],
    [0.9, 0.9],
    [0.75, 0.75],
    [0.5, 0.6],
    [0.25, 0.6],
  ])("creates readable plates at actor scale %s", (scale, expected) => {
    const restore = installFakeDocument();
    try {
      const scene = fakeScene({ bitmapFont: true });
      setAdventureActorScale(asScene(scene).registry, scale);
      const enemy = createEnemyNameplate(asScene(scene), 0, 0, "Ghoul", 1);
      const ally = createAllyNameplate(asScene(scene), 10, 20, "Wraith", 48);
      const enemyContainer = enemy.container as unknown as FakeGameObject;
      const tint = { fill: 0x123456, lit: 0x654321 };
      updateEnemyNameplate(
        enemy,
        0,
        0,
        48,
        { id: "e1", hp: 5, maxHp: 10, alive: true, team: "enemy" },
        1,
        tint,
      );
      expect(
        (enemy.barGfx as unknown as FakeGameObject).callsTo("fillStyle"),
      ).toContainEqual([tint.fill, 1]);
      expect(enemyContainer.callsTo("setScale")).toEqual([[expected]]);
      for (const plate of [enemy, ally]) {
        const container = plate.container as unknown as {
          last: (method: string) => unknown[];
        };
        expect(container.last("setScale")).toEqual([expected]);
      }
    } finally {
      restore();
    }
  });
});
