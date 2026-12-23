import { describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { BRITTLE_ENEMY_TINT, EnemyBrittleFxController } from "./EnemyBrittleFx";

describe("EnemyBrittleFxController", () => {
  it("tints a brittle enemy with cool ice blue", () => {
    const fx = new EnemyBrittleFxController({} as never);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 5,
      y: 6,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };

    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).not.toHaveBeenCalled();

    status.applyBrittle("e1", 10, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).toHaveBeenCalledWith(BRITTLE_ENEMY_TINT);

    status.tick(5000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.clearTint).toHaveBeenCalled();
  });

  it("reset() clears tint tracking", () => {
    const fx = new EnemyBrittleFxController({} as never);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyBrittle("e1", 10, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    fx.reset();
    status.applyBrittle("e1", 10, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).toHaveBeenCalledTimes(2);
  });

  it("drops tint tracking when the enemy sprite is inactive", () => {
    const fx = new EnemyBrittleFxController({} as never);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyBrittle("e1", 10, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    enemySprite.active = false;
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    status.tick(5000);
    enemySprite.active = true;
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.clearTint).not.toHaveBeenCalled();
  });

  it("does not clear tint while cursed if brittle falls off", () => {
    const fx = new EnemyBrittleFxController({} as never);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyCurse("e1", 20, 4000);
    status.applyBrittle("e1", 10, 200);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    status.tick(300);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.clearTint).not.toHaveBeenCalled();
  });

  it("does not clear tint while stunned if brittle falls off", () => {
    const fx = new EnemyBrittleFxController({} as never);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyBrittle("e1", 10, 200);
    status.applyStun("e1", 800);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    status.tick(300);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.clearTint).not.toHaveBeenCalled();
  });

  it("does not fight stun or curse tints", () => {
    const fx = new EnemyBrittleFxController({} as never);
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    status.applyBrittle("e1", 10, 4000);
    status.applyStun("e1", 800);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).not.toHaveBeenCalled();

    status.tick(1000);
    status.applyBrittle("e1", 10, 4000);
    status.applyCurse("e1", 20, 4000);
    fx.tick([{ id: "e1", sprite: enemySprite as never }], status);
    expect(enemySprite.setTint).not.toHaveBeenCalled();
  });
});
