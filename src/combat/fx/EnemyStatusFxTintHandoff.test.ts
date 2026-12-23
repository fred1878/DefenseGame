import { describe, expect, it, vi } from "vitest";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { asScene, fakeScene } from "../../test/fakeScene";
import { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import { BRITTLE_ENEMY_TINT, EnemyBrittleFxController } from "./EnemyBrittleFx";
import { CURSE_ENEMY_TINT, EnemyCurseFxController } from "./EnemyCurseFx";

const pvfxTextures = PVFX_FX_ASSETS.map((asset) => asset.key);
const pvfxAnims = Object.values(PVFX_ANIM);

function tickEnemyBodyFx(
  enemies: Array<{ id: string; sprite: { active: boolean } }>,
  status: EnemySpellStatusMap,
) {
  const brittleFx = new EnemyBrittleFxController({} as never);
  const curseFx = new EnemyCurseFxController(
    asScene(
      fakeScene({
        textures: pvfxTextures,
        anims: pvfxAnims,
      }),
    ),
  );
  brittleFx.tick(enemies as never, status);
  curseFx.tick(enemies as never, status);
}

describe("enemy status body tint handoff", () => {
  it("keeps curse tint when brittle expires on the same tick pass", () => {
    const status = new EnemySpellStatusMap();
    const enemySprite = {
      x: 0,
      y: 0,
      active: true,
      setTint: vi.fn(),
      clearTint: vi.fn(),
    };
    const enemies = [{ id: "e1", sprite: enemySprite }];

    status.applyCurse("e1", 25, 5000);
    status.applyBrittle("e1", 10, 150);
    tickEnemyBodyFx(enemies, status);
    enemySprite.setTint.mockClear();

    status.tick(200);
    tickEnemyBodyFx(enemies, status);

    expect(enemySprite.clearTint).not.toHaveBeenCalled();
    expect(enemySprite.setTint).toHaveBeenCalledWith(CURSE_ENEMY_TINT);
    expect(enemySprite.setTint).not.toHaveBeenCalledWith(BRITTLE_ENEMY_TINT);
  });
});
