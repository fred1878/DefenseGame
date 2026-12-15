import { describe, expect, it, vi } from "vitest";
import type { Player } from "../../entities/Player";
import { fakeGameObject } from "../../test/fakeScene";
import {
  destroyDefenseSceneObjects,
  syncDefenseBaseInput,
  syncShadowformPlayerFx,
} from "./DefenseSceneLifecycle";

describe("destroyDefenseSceneObjects", () => {
  it("destroys HUD handles and clears projectile sprites", () => {
    const stick = { destroy: vi.fn() };
    const returnBtn = {
      container: fakeGameObject("container"),
    };
    const scene = {
      scene: { key: "Defense" },
      textures: { exists: () => false },
    };
    const projectiles = [
      { sprite: fakeGameObject("sprite") },
    ] as unknown as Parameters<
      typeof destroyDefenseSceneObjects
    >[0]["projectiles"];
    const enemyProjectiles = [
      { sprite: fakeGameObject("sprite") },
    ] as unknown as Parameters<
      typeof destroyDefenseSceneObjects
    >[0]["enemyProjectiles"];
    destroyDefenseSceneObjects({
      scene: scene as never,
      stick,
      clearSpellTelegraphs: vi.fn(),
      returnToTownBtn: returnBtn as never,
      leaveEndlessBtn: null,
      projectiles,
      enemyProjectiles,
      enemies: [],
    });
    expect(stick.destroy).toHaveBeenCalled();
    expect((returnBtn.container as { destroyed: boolean }).destroyed).toBe(
      true,
    );
    const sprite = projectiles[0]?.sprite as unknown as { destroyed: boolean };
    expect(sprite?.destroyed).toBe(true);
    const enemySprite = enemyProjectiles[0]?.sprite as unknown as {
      destroyed: boolean;
    };
    expect(enemySprite?.destroyed).toBe(true);
  });
});

describe("syncDefenseBaseInput", () => {
  it("re-enables the fixed chrome when the optional buttons are absent", () => {
    const scene = {
      scene: { key: "Defense" },
      registry: { get: () => undefined, set: () => undefined },
      events: {
        emit: () => undefined,
        on: () => undefined,
        off: () => undefined,
      },
    };
    const attack = fakeGameObject("container");
    syncDefenseBaseInput(scene as never, {
      attackButton: attack as never,
      modeToggle: { container: fakeGameObject("container") } as never,
      autoToggle: { container: fakeGameObject("container") } as never,
      leaveEndlessBtn: null,
      returnToTownBtn: null,
      debugBtn: undefined,
    });
    expect(attack.callsTo("setInteractive").length).toBeGreaterThan(0);
  });

  it("re-enables the endless leave button and the town return button", () => {
    const scene = {
      scene: { key: "Defense" },
      registry: { get: () => undefined, set: () => undefined },
      events: {
        emit: () => undefined,
        on: () => undefined,
        off: () => undefined,
      },
    };
    const leave = fakeGameObject("container");
    const town = fakeGameObject("container");
    syncDefenseBaseInput(scene as never, {
      attackButton: fakeGameObject("container") as never,
      modeToggle: { container: fakeGameObject("container") } as never,
      autoToggle: { container: fakeGameObject("container") } as never,
      leaveEndlessBtn: { container: leave } as never,
      returnToTownBtn: { container: town } as never,
      debugBtn: undefined,
    });
    expect(leave.callsTo("setInteractive").length).toBeGreaterThan(0);
    expect(town.callsTo("setInteractive").length).toBeGreaterThan(0);
  });
});

describe("syncShadowformPlayerFx", () => {
  it("tints the player sprite while shadowform is active", () => {
    const sprite = fakeGameObject("sprite");
    const player = { sprite } as unknown as Player;
    syncShadowformPlayerFx(player, true);
    expect(sprite.callsTo("setAlpha").length).toBeGreaterThan(0);
    syncShadowformPlayerFx(player, false);
    expect(sprite.callsTo("clearTint").length).toBeGreaterThan(0);
  });
});
