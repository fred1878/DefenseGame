import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { setShowMinimap } from "../../debug/DebugState";
import { asScene, type FakeGameObject, fakeScene } from "../../test/fakeScene";
import type { ActiveAbilityDef } from "../../gear/gearTypes";
import { createDefenseHudController } from "./DefenseHudController";

/** The gear abilities the HUD build sees; one entry means a single button. */
const gear = vi.hoisted(() => ({ actives: [] as ActiveAbilityDef[] }));

vi.mock("../../gear/gearRuntime", async (importOriginal) => {
  const real = await importOriginal<typeof import("../../gear/gearRuntime")>();
  return { ...real, gearActiveAbilities: () => gear.actives };
});

const ability = (id: string, name: string): ActiveAbilityDef =>
  ({
    id,
    name,
    cooldownMs: 20000,
    effect: {
      kind: "rally",
      healPct: 10,
      attackSpeedPct: 10,
      durationMs: 3000,
    },
  }) as ActiveAbilityDef;

const buildWithScene = (
  actives: ActiveAbilityDef[],
  beforeBuild?: (scene: ReturnType<typeof fakeScene>) => void,
) => {
  gear.actives = actives;
  const scene = fakeScene();
  // The aim edge tint asks for a canvas texture; the fake has no canvas.
  Object.assign(scene.textures, { createCanvas: () => null });
  beforeBuild?.(scene);
  const hud = createDefenseHudController({
    scene: asScene(scene),
    save: { ...createNewSave(), spellBar: { slots: [], autoCastSpellIds: [] } },
    player: {
      mode: "melee",
      sprite: { x: 0, y: 0 },
      cycleAttackMode: () => "ranged",
    } as never,
    endless: false,
    wavePlanner: false,
    registerUiDraw: () => undefined,
    onManualAttack: () => undefined,
    onSpellCastRequest: () => undefined,
    onSpellAutoCastToggle: () => undefined,
    onGroundCastArm: () => undefined,
    onGroundCastCancel: () => undefined,
    onOpenDebugMenu: () => undefined,
    onLeaveEndless: () => undefined,
    onUsePotion: () => undefined,
    onUseBomb: () => undefined,
    onUseActive: () => undefined,
    getAutoAttackEnabled: () => true,
    setAutoAttackEnabled: () => undefined,
  });
  return { hud, scene };
};

const build = (actives: ActiveAbilityDef[]) => buildWithScene(actives).hud;

type MinimapGraphics = { g: FakeGameObject };

describe("createDefenseHudController active ability buttons", () => {
  it("gives a lone gear active the plain test id", () => {
    const hud = build([ability("rally", "Rally")]);
    expect(hud.activeAbilityBtns).toHaveLength(1);
    expect(hud.activeAbilityBtns[0]!.abilityId).toBe("rally");
    // The button stores its test id on the container the e2e host reads.
    const container = hud.activeAbilityBtns[0]!
      .container as unknown as FakeGameObject;
    expect(container.last("setData")).toEqual([
      "testid",
      "defense-active-ability",
    ]);
  });

  it("names each id after its ability when two are equipped", () => {
    const hud = build([
      ability("rally", "Rally"),
      ability("bombard", "Bombard"),
    ]);
    expect(hud.activeAbilityBtns.map((b) => b.abilityId)).toEqual([
      "rally",
      "bombard",
    ]);
    const ids = hud.activeAbilityBtns.map(
      (b) => (b.container as unknown as FakeGameObject).last("setData")?.[1],
    );
    expect(ids).toEqual([
      "defense-active-ability-rally",
      "defense-active-ability-bombard",
    ]);
  });
});

describe("createDefenseHudController minimap visibility", () => {
  const graphics = (hud: ReturnType<typeof build>) =>
    (hud.minimap as unknown as MinimapGraphics).g;
  const mapBlocksStick = (hud: ReturnType<typeof build>) => {
    const layout = hud.minimapLayout;
    return hud.stick.wouldBlockPointer({
      x: layout.x + layout.width / 2,
      y: layout.y + layout.height / 2,
    } as unknown as Phaser.Input.Pointer);
  };

  it("hides the minimap by default and blocks touches only while shown", () => {
    const { hud, scene } = buildWithScene([]);
    const registry = asScene(scene).registry;
    expect(graphics(hud).visible).toBe(false);
    expect(mapBlocksStick(hud)).toBe(false);

    setShowMinimap(registry, true);
    hud.setHudChromeVisible(true);
    expect(graphics(hud).visible).toBe(true);
    expect(mapBlocksStick(hud)).toBe(true);

    // Hidden chrome (debug menu open) also drops the minimap touch block.
    hud.setHudChromeVisible(false);
    expect(graphics(hud).visible).toBe(false);
    expect(mapBlocksStick(hud)).toBe(false);

    hud.setHudChromeVisible(true);
    expect(graphics(hud).visible).toBe(true);
    expect(mapBlocksStick(hud)).toBe(true);

    setShowMinimap(registry, false);
    hud.setHudChromeVisible(true);
    expect(graphics(hud).visible).toBe(false);
    expect(mapBlocksStick(hud)).toBe(false);
  });

  it("starts visible and blocks touches when already on before HUD build", () => {
    const { hud } = buildWithScene([], (scene) =>
      setShowMinimap(asScene(scene).registry, true),
    );
    expect(graphics(hud).visible).toBe(true);
    expect(mapBlocksStick(hud)).toBe(true);
  });
});
