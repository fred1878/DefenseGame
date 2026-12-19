import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { asScene, type FakeGameObject, fakeScene } from "../../test/fakeScene";
import type { ActiveAbilityDef } from "../../gear/gearTypes";
import { SpellBar } from "../../ui/hud/SpellBar";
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

const build = (
  actives: ActiveAbilityDef[],
  opts: {
    scene?: ReturnType<typeof fakeScene>;
    onUseActive?: (abilityId: string) => void;
  } = {},
) => {
  gear.actives = actives;
  const scene = opts.scene ?? fakeScene();
  // The aim edge tint asks for a canvas texture; the fake has no canvas.
  Object.assign(scene.textures, { createCanvas: () => null });
  return createDefenseHudController({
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
    onUseActive: opts.onUseActive ?? (() => undefined),
    getAutoAttackEnabled: () => true,
    setAutoAttackEnabled: () => undefined,
  });
};

describe("createDefenseHudController E2E spell slot probe", () => {
  it("publishes a null slot Y when the spell bar has no tap centres", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", { __HUD_DEBUG__: {} });
    const spy = vi
      .spyOn(SpellBar.prototype, "e2eSlotTapCenters")
      .mockReturnValue([]);
    try {
      build([]);
      expect(
        (window as unknown as { __HUD_DEBUG__: Record<string, unknown> })
          .__HUD_DEBUG__.spellSlot0CanvasY,
      ).toBeNull();
    } finally {
      spy.mockRestore();
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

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

  it("fires the active callback and hides its button with the chrome", () => {
    const scene = fakeScene();
    const onUseActive = vi.fn();
    const hud = build([ability("rally", "Rally")], { scene, onUseActive });
    const container = hud.activeAbilityBtns[0]!
      .container as unknown as FakeGameObject;
    const pointer = { id: 1, x: 0, y: 0, isDown: true } as never;
    hud.stick.destroy(asScene(scene));
    scene.input.hitTestPointer.mockReturnValue([container]);

    container.emit("pointerdown", pointer, 0, 0, {
      stopPropagation: () => undefined,
    });
    scene.input.emit("pointerup", pointer);
    expect(onUseActive).toHaveBeenCalledWith("rally");

    hud.setHudChromeVisible(false);
    expect(container.visible).toBe(false);
    hud.setHudChromeVisible(true);
    expect(container.visible).toBe(true);
  });
});
