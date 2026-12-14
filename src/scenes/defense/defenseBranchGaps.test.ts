import { describe, expect, it, vi } from "vitest";
import type { DataStore } from "../../core/data/DataStore";
import { createNewSave } from "../../core/save/GameState";
import type { EnemyInstance } from "../../entities/Enemy";
import { asScene, fakeScene } from "../../test/fakeScene";
import { publishHudDebug } from "./DefenseHudButtons";
import {
  ensureDefenseSaveSpellBar,
  resolveDefenseRunSetup,
} from "./DefenseRunSetup";
import { enemyDefById } from "./DefenseEnemySpawner";
import {
  defenseSceneE2eDamageStructure,
  defenseSceneE2eStructureStates,
} from "./DefenseSceneE2EStructures";
import type { DefenseSceneE2eDelegate } from "./DefenseSceneE2ETypes";
import { syncEliteEnemyLook } from "./EliteEnemyFx";

describe("defense run setup branches", () => {
  it("reports zero reward when the night has no wave", () => {
    const store = {
      getWaveForNight: () => undefined,
    } as unknown as DataStore;
    const { registry } = fakeScene();
    const setup = resolveDefenseRunSetup(registry as never, store, 1);
    expect(setup.wave).toBeUndefined();
    expect(setup.rewardGold).toBe(0);
  });

  it("fills the auto-cast ids when only the slots are set", () => {
    const save = createNewSave();
    (save.spellBar as { autoCastSpellIds?: unknown }).autoCastSpellIds =
      undefined;
    ensureDefenseSaveSpellBar(save);
    expect(save.spellBar.autoCastSpellIds).toBeDefined();
  });
});

describe("structure probes without structures", () => {
  const scene = { run: {} } as unknown as DefenseSceneE2eDelegate;

  it("reports no states and no damage when the run has no structures", () => {
    expect(defenseSceneE2eStructureStates(scene)).toEqual([]);
    expect(defenseSceneE2eDamageStructure(scene, "u1", 5)).toBe(false);
  });
});

describe("enemy def lookup", () => {
  it("throws for a def id the data does not define", () => {
    const store = { enemies: {} } as unknown as DataStore;
    expect(() => enemyDefById(store, "missing")).toThrow(
      /must define "missing"/,
    );
  });
});

describe("hud debug publishing", () => {
  it("writes nothing when no frame left a debug object", () => {
    vi.stubEnv("VITE_E2E", "true");
    vi.stubGlobal("window", {});
    try {
      publishHudDebug({ b: 2 });
      expect(
        (window as unknown as { __HUD_DEBUG__?: unknown }).__HUD_DEBUG__,
      ).toBeUndefined();
    } finally {
      vi.unstubAllEnvs();
      vi.unstubAllGlobals();
    }
  });
});

describe("elite aura reuse", () => {
  it("keeps the aura radius when the sprite side does not change", () => {
    const scene = fakeScene();
    const aura = {
      radius: 64 * 0.52,
      setRadius: vi.fn(),
      setVisible: vi.fn(),
      setActive: vi.fn(),
      setAlpha: vi.fn(),
      setScale: vi.fn(),
      setPosition: vi.fn(),
    };
    for (const fn of Object.values(aura)) {
      if (vi.isMockFunction(fn)) fn.mockReturnValue(aura);
    }
    const enemy = {
      sprite: { x: 1, y: 2, setDisplaySize: vi.fn() },
      eliteAura: aura,
    } as unknown as EnemyInstance;
    syncEliteEnemyLook(asScene(scene), enemy, true, 64);
    expect(aura.setRadius).not.toHaveBeenCalled();
  });
});
