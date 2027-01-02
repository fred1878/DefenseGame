import { describe, expect, it, vi } from "vitest";
import { createNewSave } from "../../core/save/GameState";
import { setShowMinimap } from "../../debug/DebugState";
import {
  asScene,
  type FakeGameObject,
  fakeScene,
  UI_AUDIO_KEYS,
} from "../../test/fakeScene";
import type { ActiveAbilityDef } from "../../gear/gearTypes";
import {
  type UiRoundedRect,
  isUiRoundedRect,
} from "../../ui/layout/uiRoundedRect";
import { SpellBar } from "../../ui/hud/SpellBar";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import {
  createAdventureHudController,
  createDefenseHudController,
} from "./DefenseHudController";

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

const buildAdventure = (
  actives: ActiveAbilityDef[],
  opts: {
    scene?: ReturnType<typeof fakeScene>;
    onUseActive?: (abilityId: string) => void;
    getAutoAttackEnabled?: () => boolean;
    setAutoAttackEnabled?: (on: boolean) => void;
    onCycleAttackMode?: () => "melee" | "ranged" | "auto";
    getAttackMode?: () => "melee" | "ranged" | "auto";
  } = {},
) => {
  gear.actives = actives;
  const raw = opts.scene ?? fakeScene();
  // The aim edge tint asks for a canvas texture; the fake has no canvas.
  Object.assign(raw.textures, { createCanvas: () => null });
  const scene = asScene(raw);
  const spellBar = new SpellBar(scene, [], [], new SpellCastController(), {
    onCastRequest: () => undefined,
    onAutoCastToggle: () => undefined,
    onGroundCastArm: () => undefined,
    onGroundCastCancel: () => undefined,
  });
  return createAdventureHudController({
    scene,
    registerUiDraw: () => undefined,
    spellBar,
    onManualAttack: () => undefined,
    onFlee: () => undefined,
    onPause: () => undefined,
    onUsePotion: () => undefined,
    onUseBomb: () => undefined,
    onUseActive: opts.onUseActive ?? (() => undefined),
    getAutoAttackEnabled: opts.getAutoAttackEnabled ?? (() => true),
    setAutoAttackEnabled: opts.setAutoAttackEnabled ?? (() => undefined),
    onCycleAttackMode: opts.onCycleAttackMode ?? (() => "melee"),
    getAttackMode: opts.getAttackMode ?? (() => "melee"),
  });
};

const build = (
  actives: ActiveAbilityDef[],
  opts: {
    scene?: ReturnType<typeof fakeScene>;
    onUseActive?: (abilityId: string) => void;
    onOpenSettings?: () => void;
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
    onOpenSettings: opts.onOpenSettings ?? (() => undefined),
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

type MinimapGraphics = { g: FakeGameObject };

describe("createAdventureHudController", () => {
  it("builds the adventure HUD buttons and spell bar blockers", () => {
    const scene = fakeScene();
    Object.assign(scene.textures, { createCanvas: () => null });
    const hud = buildAdventure([], { scene });
    expect(hud.attackButton).toBeTruthy();
    expect(hud.fleeBtn.container).toBeTruthy();
    expect(hud.potionBtn.container).toBeTruthy();
    expect(hud.bombBtn.container).toBeTruthy();
    expect(hud.uiBlockers.length).toBeGreaterThan(0);
  });

  it("scales the adventure HUD buttons and spell slots to fit a narrow screen", () => {
    const scene = fakeScene({ width: 360, height: 640 });
    Object.assign(scene.textures, { createCanvas: () => null });
    const hud = buildAdventure(
      [ability("rally", "Rally"), ability("bombard", "Bombard")],
      { scene },
    );
    const attack = hud.attackButton as unknown as FakeGameObject;
    expect(attack.scaleX).toBeLessThan(1);
    expect(attack.scaleY).toBe(attack.scaleX);
    expect(attack.x).toBeGreaterThan(0);
    expect(attack.x).toBeLessThan(360);
    expect(attack.y).toBeGreaterThan(0);
    expect(attack.y).toBeLessThan(640);

    const controls = [
      attack,
      hud.autoToggle.container as unknown as FakeGameObject,
      hud.fleeBtn.container as unknown as FakeGameObject,
      hud.potionBtn.container as unknown as FakeGameObject,
      hud.bombBtn.container as unknown as FakeGameObject,
      ...hud.activeAbilityBtns.map(
        (btn) => btn.container as unknown as FakeGameObject,
      ),
    ];
    for (const control of controls) {
      expect(control.scaleX).toBe(attack.scaleX);
      expect(control.x).toBeGreaterThan(0);
      expect(control.x).toBeLessThan(360);
      expect(control.y).toBeGreaterThan(0);
      expect(control.y).toBeLessThan(640);
    }

    const slots = hud.uiBlockers.slice(0, 8) as unknown as FakeGameObject[];
    expect(slots).toHaveLength(8);
    for (const slot of slots) {
      expect(slot.scaleX).toBe(attack.scaleX);
      expect(slot.x).toBeGreaterThan(0);
      expect(slot.x).toBeLessThan(360);
      expect(slot.y).toBeGreaterThan(0);
      expect(slot.y).toBeLessThan(640);
    }
    // 4×2 grid: slot 4 starts the second row under slot 0.
    expect(slots[4]!.x).toBeCloseTo(slots[0]!.x);
    expect(slots[4]!.y).toBeGreaterThan(slots[0]!.y);
  });

  it("creates adventure active ability buttons", () => {
    const used: string[] = [];
    const scene = fakeScene();
    Object.assign(scene.textures, { createCanvas: () => null });
    const hud = buildAdventure([ability("rally", "Rally")], {
      scene,
      onUseActive: (id) => used.push(id),
    });
    expect(hud.activeAbilityBtns).toHaveLength(1);
    const container = hud.activeAbilityBtns[0]!
      .container as unknown as FakeGameObject;
    expect(container.last("setData")).toEqual([
      "testid",
      "adventure-active-ability",
    ]);
    const pointer = { id: 1, x: 0, y: 0, isDown: true } as never;
    scene.input.hitTestPointer.mockReturnValue([container]);
    container.emit("pointerdown", pointer, 0, 0, {
      stopPropagation: () => undefined,
    });
    scene.input.emit("pointerup", pointer);
    expect(used).toEqual(["rally"]);

    hud.setHudChromeVisible(false);
    expect(container.visible).toBe(false);
    hud.setHudChromeVisible(true);
    expect(container.visible).toBe(true);
  });

  it("cycles the attack mode through the Defense mode toggle", () => {
    let mode: "melee" | "ranged" | "auto" = "melee";
    const cycle = vi.fn(() => {
      mode = mode === "melee" ? "ranged" : mode === "ranged" ? "auto" : "melee";
      return mode;
    });
    const scene = fakeScene();
    const hud = buildAdventure([], {
      scene,
      onCycleAttackMode: cycle,
      getAttackMode: () => mode,
    });
    const container = hud.modeToggle.container as unknown as FakeGameObject;
    const pointer = { id: 1, x: 0, y: 0, isDown: true } as never;
    scene.input.hitTestPointer.mockReturnValue([container]);
    container.emit("pointerdown", pointer, 0, 0, {
      stopPropagation: () => undefined,
    });
    scene.input.emit("pointerup", pointer);
    expect(cycle).toHaveBeenCalledTimes(1);
    expect(mode).toBe("ranged");
  });

  it.each([
    [540, 1200],
    [540, 900],
    [360, 640],
    [320, 568],
  ])(
    "renders Auto between Attack and Flee with distinct toggle states at %i x %i",
    (width, height) => {
      const scene = fakeScene({
        width,
        height,
        textures: ["uipart_da-btn", "uipart_da-btn-green"],
      });
      let enabled = true;
      const hud = buildAdventure([], {
        scene,
        getAutoAttackEnabled: () => enabled,
        setAutoAttackEnabled: (on) => {
          enabled = on;
        },
      });

      const autoContainer = hud.autoToggle
        .container as unknown as FakeGameObject;
      const fleeContainer = hud.fleeBtn.container as unknown as FakeGameObject;
      const attack = hud.attackButton as unknown as FakeGameObject;
      const bounds = (container: FakeGameObject) => {
        const bg = (container.list as unknown[]).find((child) =>
          isUiRoundedRect(child as UiRoundedRect),
        );
        if (!bg || !isUiRoundedRect(bg as UiRoundedRect)) {
          throw new Error("Missing button background");
        }
        const meta = (bg as UiRoundedRect).__uiRounded;
        const scaleX = container.scaleX as number;
        const scaleY = container.scaleY as number;
        return {
          left: container.x - (meta.w * scaleX) / 2,
          right: container.x + (meta.w * scaleX) / 2,
          top: container.y - (meta.h * scaleY) / 2,
          bottom: container.y + (meta.h * scaleY) / 2,
          centerX: container.x,
          scaleX,
        };
      };
      const auto = bounds(autoContainer);
      const flee = bounds(fleeContainer);
      const separate = (a: typeof auto, b: typeof flee) =>
        a.right <= b.left ||
        b.right <= a.left ||
        a.bottom <= b.top ||
        b.bottom <= a.top;
      expect(separate(auto, flee)).toBe(true);
      expect(autoContainer.y).toBeLessThan(attack.y);
      expect(fleeContainer.y).toBeLessThan(autoContainer.y);
      expect(
        Math.hypot(fleeContainer.x - attack.x, fleeContainer.y - attack.y),
      ).toBeGreaterThan(
        Math.hypot(autoContainer.x - attack.x, autoContainer.y - attack.y),
      );

      // Inline measurement includes the stroke of the 28px Auto label.
      const labelWidth = 70 * auto.scaleX;
      const label = {
        ...auto,
        left: auto.centerX - labelWidth / 2,
        right: auto.centerX + labelWidth / 2,
      };
      expect(label.left).toBeGreaterThan(auto.left);
      expect(label.right).toBeLessThan(auto.right);
      expect(separate(label, flee)).toBe(true);

      const children = autoContainer.list as FakeGameObject[];
      // The fake container records addAt() calls instead of updating its list.
      const frame = autoContainer
        .callsTo("addAt")
        .map((args) => args[0] as FakeGameObject)
        .find((child) => child.kind === "nineslice")!;
      expect(frame).toBeDefined();
      const visibleText = () =>
        children
          .filter((child) => child.kind === "text" && child.visible)
          .map(
            (child) => (child.last("setText")?.[0] ?? child.args[2]) as string,
          )
          .filter((text) => text !== "");
      expect(visibleText()).toEqual(["Auto"]);
      expect(frame.last("setTexture")).toEqual(["uipart_da-btn-green"]);
      expect(frame.last("setAlpha")).toEqual([1]);

      enabled = false;
      hud.refreshAutoToggle();
      expect(visibleText()).toEqual(["Auto"]);
      expect(frame.last("setTexture")).toEqual(["uipart_da-btn"]);
      expect(frame.last("setAlpha")?.[0]).toBeLessThan(1);

      enabled = true;
      hud.refreshAutoToggle();
      expect(visibleText()).toEqual(["Auto"]);
      expect(frame.last("setTexture")).toEqual(["uipart_da-btn-green"]);
    },
  );

  it.each([
    [540, 1200],
    [540, 900],
    [360, 640],
    [320, 568],
  ])(
    "renders Flee, Auto and Attack fully inside the HUD panel at %i x %i",
    (width, height) => {
      const scene = fakeScene({
        width,
        height,
        textures: [
          "uipart_da-frame-dark",
          "uipart_da-btn",
          "uipart_da-btn-green",
        ],
      });
      let enabled = true;
      const hud = buildAdventure([], {
        scene,
        getAutoAttackEnabled: () => enabled,
      });
      const panelFrame = scene
        .made("nineslice")
        .find((frame) => frame.args[2] === "uipart_da-frame-dark");
      if (!panelFrame) throw new Error("Missing HUD panel frame");

      // Inline fixture: the visible HUD border is 5 logical pixels thick.
      const border = 5;
      const panelScale = panelFrame.scaleX as number;
      const panel = {
        left: panelFrame.x + border,
        top: panelFrame.y + border,
        right:
          panelFrame.x + (panelFrame.width as number) * panelScale - border,
        bottom:
          panelFrame.y +
          (panelFrame.height as number) * (panelFrame.scaleY as number) -
          border,
      };

      const attack = hud.attackButton as unknown as FakeGameObject;
      const auto = hud.autoToggle.container as unknown as FakeGameObject;
      const flee = hud.fleeBtn.container as unknown as FakeGameObject;
      const rect = (container: FakeGameObject, topExtension = 0) => {
        let w: number;
        let h: number;
        if (container === attack) {
          const circle = (container.list as FakeGameObject[]).find(
            (child) => child.kind === "circle",
          );
          if (!circle) throw new Error("Missing Attack circle");
          w = (circle.args[2] as number) * 2;
          h = w;
        } else {
          const bg = (container.list as unknown[]).find((child) =>
            isUiRoundedRect(child as UiRoundedRect),
          );
          if (!bg || !isUiRoundedRect(bg as UiRoundedRect)) {
            throw new Error("Missing button background");
          }
          w = (bg as UiRoundedRect).__uiRounded.w;
          h = (bg as UiRoundedRect).__uiRounded.h;
        }
        const sx = container.scaleX as number;
        const sy = container.scaleY as number;
        return {
          left: container.x - (w * sx) / 2,
          right: container.x + (w * sx) / 2,
          top: container.y - (h / 2 + topExtension) * sy,
          bottom: container.y + (h * sy) / 2,
        };
      };

      for (const on of [true, false]) {
        enabled = on;
        hud.refreshAutoToggle();
        const controls = {
          attack: rect(attack),
          // The enabled Auto frame has a crest 10 design pixels high.
          auto: rect(auto, on ? 10 : 0),
          flee: rect(flee),
        };
        for (const [name, control] of Object.entries(controls)) {
          expect(control.left, `${name} left`).toBeGreaterThanOrEqual(
            panel.left,
          );
          expect(control.top, `${name} top`).toBeGreaterThanOrEqual(panel.top);
          expect(control.right, `${name} right`).toBeLessThanOrEqual(
            panel.right,
          );
          expect(control.bottom, `${name} bottom`).toBeLessThanOrEqual(
            panel.bottom,
          );
        }
        expect(controls.auto.left).toBeCloseTo(controls.attack.left);
        expect(controls.auto.right).toBeCloseTo(controls.attack.right);
        expect(controls.flee.left).toBeCloseTo(controls.attack.left);
        expect(controls.flee.right).toBeCloseTo(controls.attack.right);
        expect(controls.flee.bottom).toBeLessThan(controls.auto.top);
        expect(controls.auto.bottom).toBeLessThan(controls.attack.top);
      }

      const potion = hud.potionBtn.container as unknown as FakeGameObject;
      const bomb = hud.bombBtn.container as unknown as FakeGameObject;
      expect(potion.y).toBeLessThan(panelFrame.y);
      expect(bomb.y).toBeLessThan(panelFrame.y);
    },
  );

  it("toggles the adventure auto-attack button", () => {
    let enabled = false;
    const setEnabled = vi.fn((on: boolean) => {
      enabled = on;
    });
    const scene = fakeScene();
    const hud = buildAdventure([], {
      scene,
      getAutoAttackEnabled: () => enabled,
      setAutoAttackEnabled: setEnabled,
    });
    const container = hud.autoToggle.container as unknown as FakeGameObject;
    const pointer = { id: 1, x: 0, y: 0, isDown: true } as never;
    scene.input.hitTestPointer.mockReturnValue([container]);
    const tap = () => {
      container.emit("pointerdown", pointer, 0, 0, {
        stopPropagation: () => undefined,
      });
      scene.input.emit("pointerup", pointer);
    };
    tap();
    expect(setEnabled).toHaveBeenCalledWith(true);
    tap();
    expect(setEnabled).toHaveBeenCalledWith(false);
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
    const scene = fakeScene();
    const registry = asScene(scene).registry;
    const hud = build([], { scene });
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

  it("hides the wall bar and offers Return to town on a reverse siege", () => {
    gear.actives = [];
    const scene = fakeScene();
    Object.assign(scene.textures, { createCanvas: () => null });
    const hud = createDefenseHudController({
      scene: asScene(scene),
      save: {
        ...createNewSave(),
        spellBar: { slots: [], autoCastSpellIds: [] },
      },
      player: {
        mode: "melee",
        sprite: { x: 0, y: 0 },
        cycleAttackMode: () => "ranged",
      } as never,
      endless: false,
      wavePlanner: false,
      reverseSiege: true,
      registerUiDraw: () => undefined,
      onManualAttack: () => undefined,
      onSpellCastRequest: () => undefined,
      onSpellAutoCastToggle: () => undefined,
      onGroundCastArm: () => undefined,
      onGroundCastCancel: () => undefined,
      onOpenDebugMenu: () => undefined,
      onOpenSettings: () => undefined,
      onLeaveEndless: () => undefined,
      onUsePotion: () => undefined,
      onUseBomb: () => undefined,
      onUseActive: () => undefined,
      getAutoAttackEnabled: () => true,
      setAutoAttackEnabled: () => undefined,
    });
    hud.topHud.update({
      title: "Reverse siege",
      subtitle: "Market street",
      livingEnemies: 2,
      wallHp: 100,
      wallHpMax: 100,
      playerHp: 90,
      playerHpMax: 100,
      heroTag: "",
      spawned: 1,
      slain: 0,
      spawnTotal: 15,
    });
    const texts = hud.topHud.roots
      .map((r) => (r as unknown as FakeGameObject).last?.("setText")?.[0])
      .filter(Boolean);
    expect(texts).toEqual(
      expect.arrayContaining(["Reverse siege", "Market street", "HERO"]),
    );
    expect(texts).not.toEqual(expect.arrayContaining(["WALL"]));
    expect(hud.leaveEndlessBtn).not.toBeNull();
  });

  it("starts visible and blocks touches when already on before HUD build", () => {
    const scene = fakeScene();
    setShowMinimap(asScene(scene).registry, true);
    const hud = build([], { scene });
    expect(graphics(hud).visible).toBe(true);
    expect(mapBlocksStick(hud)).toBe(true);
  });
});

describe("createDefenseHudController squad order button", () => {
  it("builds a cycle button when the night can command allies", () => {
    const scene = fakeScene();
    Object.assign(scene.textures, { createCanvas: () => null });
    const onCycle = vi.fn();
    const hud = createDefenseHudController({
      scene: asScene(scene),
      save: {
        ...createNewSave(),
        spellBar: { slots: [], autoCastSpellIds: [] },
      },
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
      onOpenSettings: () => undefined,
      onLeaveEndless: () => undefined,
      onUsePotion: () => undefined,
      onUseBomb: () => undefined,
      onUseActive: () => undefined,
      getAutoAttackEnabled: () => true,
      setAutoAttackEnabled: () => undefined,
      onCycleSquadOrder: onCycle,
      getSquadOrder: () => "hold",
    });
    expect(hud.squadOrderBtn).not.toBeNull();
    hud.squadOrderBtn!.refresh({ visible: true, order: "hold" });
    hud.setHudChromeVisible(false);
    expect(
      (hud.squadOrderBtn!.btn.container as unknown as FakeGameObject).visible,
    ).toBe(false);
    hud.setHudChromeVisible(true);
    const unlabeled = createDefenseHudController({
      scene: asScene(scene),
      save: {
        ...createNewSave(),
        spellBar: { slots: [], autoCastSpellIds: [] },
      },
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
      onOpenSettings: () => undefined,
      onLeaveEndless: () => undefined,
      onUsePotion: () => undefined,
      onUseBomb: () => undefined,
      onUseActive: () => undefined,
      getAutoAttackEnabled: () => true,
      setAutoAttackEnabled: () => undefined,
      onCycleSquadOrder: () => undefined,
    });
    expect(unlabeled.squadOrderBtn).not.toBeNull();
    const adventureScene = fakeScene();
    Object.assign(adventureScene.textures, { createCanvas: () => null });
    const adventure = createAdventureHudController({
      scene: asScene(adventureScene),
      registerUiDraw: () => undefined,
      spellBar: new SpellBar(
        asScene(adventureScene),
        [],
        [],
        new SpellCastController(),
        {
          onCastRequest: () => undefined,
          onAutoCastToggle: () => undefined,
          onGroundCastArm: () => undefined,
          onGroundCastCancel: () => undefined,
        },
      ),
      onManualAttack: () => undefined,
      onFlee: () => undefined,
      onPause: () => undefined,
      onUsePotion: () => undefined,
      onUseBomb: () => undefined,
      onUseActive: () => undefined,
      getAutoAttackEnabled: () => true,
      setAutoAttackEnabled: () => undefined,
      onCycleAttackMode: () => "melee",
      getAttackMode: () => "melee",
      onCycleSquadOrder: () => undefined,
      getSquadOrder: () => "charge",
    });
    expect(adventure.squadOrderBtn).not.toBeNull();
    adventure.squadOrderBtn!.refresh({ visible: true, order: "charge" });
    adventure.setHudChromeVisible(false);
    expect(
      (adventure.squadOrderBtn!.btn.container as unknown as FakeGameObject)
        .visible,
    ).toBe(false);
  });
});

describe("defense settings button", () => {
  it("opens Settings from the top bar with one click sound", () => {
    const onOpenSettings = vi.fn();
    const scene = fakeScene({ audio: UI_AUDIO_KEYS });
    Object.assign(scene.textures, { createCanvas: () => null });
    const hud = build([], { scene, onOpenSettings });
    const container = hud.settingsBtn.container as unknown as FakeGameObject;
    expect(container.last("setData")).toEqual(["testid", "defense-settings"]);
    const pointer = { id: 1, x: 0, y: 0, isDown: true } as never;
    scene.input.hitTestPointer.mockReturnValue([container]);
    container.emit("pointerdown", pointer, 0, 0, {
      stopPropagation: () => undefined,
    });
    scene.input.emit("pointerup", pointer);
    expect(onOpenSettings).toHaveBeenCalledTimes(1);
    expect(scene.sound.play).toHaveBeenCalledExactlyOnceWith(
      "sfx_ui_click",
      expect.anything(),
    );
  });
});
