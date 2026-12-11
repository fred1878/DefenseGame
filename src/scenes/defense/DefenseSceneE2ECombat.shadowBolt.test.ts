import { describe, expect, it, vi } from "vitest";
import { PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import { setShowHitboxes, showHitboxes } from "../../debug/DebugState";
import { type fakeGameObject, fakeScene } from "../../test/fakeScene";
import { defenseSceneE2ePreviewShadowBoltFx } from "./DefenseSceneE2ECombat";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";

vi.mock("../../content/combatPvfxAssets", async (importOriginal) => {
  const mod =
    await importOriginal<typeof import("../../content/combatPvfxAssets")>();
  return { ...mod, registerCombatPvfxAnimations: vi.fn() };
});

function shadowBoltPreviewScene(): DefenseSceneE2eDelegate & {
  e2eSetHudChromeVisible: ReturnType<typeof vi.fn>;
  made: (kind: string) => ReturnType<typeof fakeGameObject>[];
} {
  const enemy = { damageable: { alive: true } };
  const e2eSetHudChromeVisible = vi.fn();
  const base = fakeScene({
    textures: [PVFX_TEXTURE.shadowBoltFlight, PVFX_TEXTURE.shadowBoltImpact],
  });
  return {
    ...base,
    cameras: { main: { centerOn: vi.fn() } },
    e2eSetHudChromeVisible,
    run: {
      player: { sprite: { x: 12, y: -4 } },
      enemies: [enemy],
      registerWorldDraw: vi.fn(),
    },
  } as unknown as DefenseSceneE2eDelegate & {
    e2eSetHudChromeVisible: ReturnType<typeof vi.fn>;
    made: (kind: string) => ReturnType<typeof fakeGameObject>[];
  };
}

describe("defenseSceneE2ePreviewShadowBoltFx", () => {
  it("hides capture HUD and leaves living enemies on the field", () => {
    const scene = shadowBoltPreviewScene();
    setShowHitboxes(scene.registry, true);
    defenseSceneE2ePreviewShadowBoltFx(scene, "flight", 2);
    expect(scene.e2eSetHudChromeVisible).toHaveBeenCalledWith(false);
    expect(showHitboxes(scene.registry)).toBe(false);
    expect(scene.run.enemies[0]!.damageable.alive).toBe(true);
    expect(scene.run.registerWorldDraw).toHaveBeenCalled();
    const sprite = scene.made("sprite").at(-1);
    expect(sprite?.args).toEqual([12, -4, PVFX_TEXTURE.shadowBoltFlight, 2]);
  });

  it("spawns the impact texture frame at the player", () => {
    const scene = shadowBoltPreviewScene();
    defenseSceneE2ePreviewShadowBoltFx(scene, "impact", 5);
    const sprite = scene.made("sprite").at(-1);
    expect(sprite?.args?.[2]).toBe(PVFX_TEXTURE.shadowBoltImpact);
    expect(sprite?.args?.[3]).toBe(5);
  });

  it("destroys the prior frozen frame before showing the next one", () => {
    const scene = shadowBoltPreviewScene();
    defenseSceneE2ePreviewShadowBoltFx(scene, "flight", 0);
    const first = scene.made("sprite").at(-1)!;
    defenseSceneE2ePreviewShadowBoltFx(scene, "flight", 1);
    expect(first.destroyed).toBe(true);
    expect(scene.made("sprite")).toHaveLength(2);
  });

  it("throws when the PVFX sheet is not loaded", () => {
    const scene = shadowBoltPreviewScene();
    scene.textures.exists = () => false;
    expect(() =>
      defenseSceneE2ePreviewShadowBoltFx(scene, "flight", 0),
    ).toThrow(/PVFX texture missing/);
  });
});
