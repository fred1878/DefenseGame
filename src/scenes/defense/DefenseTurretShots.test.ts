import { beforeEach, describe, expect, it, vi } from "vitest";
import { COMBAT_FX_TEXTURE } from "../../content/assets";
import { PVFX_TEXTURE } from "../../content/combatPvfxAssets";
import type { TurretShot } from "../../structures/structureCombat";
import { fireTurretShot, type TurretShotHost } from "./DefenseTurretShots";

const spawnPlayerProjectile = vi.hoisted(() => vi.fn());
const attachPvfxProjectileFx = vi.hoisted(() => vi.fn());

vi.mock("../../entities/Projectile", () => ({ spawnPlayerProjectile }));
vi.mock("../../combat/fx/SpellPvfxProjectileFx", () => ({
  attachPvfxProjectileFx,
}));
vi.mock("../../structures/structuresConfig", () => ({
  getStructuresConfig: () => ({ turretBoltSpeedWu: 100 }),
}));

const shot: TurretShot = {
  fromX: 1,
  fromY: 2,
  angle: 0.5,
  damage: 7,
  hits: 1,
};

function makeHost(hasArrow: boolean) {
  const list: unknown[] = [];
  const host: TurretShotHost = {
    scene: {
      textures: {
        exists: (key: string) => hasArrow && key === PVFX_TEXTURE.arrowFlight,
      },
    } as never,
    projectiles: () => list as never,
    wu: (n: number) => n,
    registerWorldDraw: vi.fn(),
    nextId: () => "shot-1",
  };
  return { host, list };
}

describe("fireTurretShot", () => {
  beforeEach(() => {
    spawnPlayerProjectile.mockReturnValue({ sprite: {} });
  });

  it("flies the arrow art and attaches its fx when the pack is loaded", () => {
    const { host, list } = makeHost(true);

    const p = fireTurretShot(host, "turret-1", shot, 200);

    expect(spawnPlayerProjectile.mock.calls[0]?.[8]).toBe(
      PVFX_TEXTURE.arrowFlight,
    );
    expect(attachPvfxProjectileFx).toHaveBeenCalledTimes(1);
    expect(p.sourceStructureId).toBe("turret-1");
    expect(list).toEqual([p]);
  });

  it("throws the stone art with no fx while the arrow pack is missing", () => {
    attachPvfxProjectileFx.mockClear();
    const { host } = makeHost(false);

    fireTurretShot(host, "turret-1", shot, 200);

    expect(spawnPlayerProjectile.mock.calls[0]?.[8]).toBe(
      COMBAT_FX_TEXTURE.stoneThrow,
    );
    expect(attachPvfxProjectileFx).not.toHaveBeenCalled();
  });
});
