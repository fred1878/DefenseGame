import { describe, expect, it, vi } from "vitest";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { spellById } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { castDefenseBlink } from "./DefenseSpellResolve";

const pvfxTextures = PVFX_FX_ASSETS.map((a) => a.key);
const pvfxAnims = [
  PVFX_ANIM.blinkOut,
  PVFX_ANIM.blinkDash,
  ...Object.values(PVFX_ANIM),
];

function blinkHost(
  scene: ReturnType<typeof fakeScene>,
  x = 0,
  y = 0,
): DefenseSpellDirectorHost {
  const body = {
    center: { x, y },
    halfWidth: 16,
    reset: vi.fn((nx: number, ny: number) => {
      body.center.x = nx;
      body.center.y = ny;
    }),
    updateCenter: vi.fn(),
  };
  const sprite = {
    x,
    y,
    setPosition(nx: number, ny: number) {
      this.x = nx;
      this.y = ny;
      body.center.x = nx;
      body.center.y = ny;
    },
    body,
  };
  return {
    scene: asScene(scene),
    player: { sprite },
    wu: (n: number) => n,
    obstacleBlockers: [] as Phaser.GameObjects.GameObject[],
    iceWallExpires: [],
    totems: [],
    enemyTargets: () => [],
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

describe("castDefenseBlink", () => {
  it("plays PVFX depart and arrive instead of MRPG shockwave novas", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const host = blinkHost(scene);
    const def = spellById("blink")!;
    castDefenseBlink(host, 0, def);
    expect(host.flashNova).not.toHaveBeenCalled();
    expect(scene.made("sprite").length).toBe(2);
    const [depart, arrive] = scene.made("sprite");
    expect(depart!.args[0]).toBe(0);
    expect(depart!.args[1]).toBe(0);
    expect(arrive!.args[0]).toBeGreaterThan(0);
    expect(host.player.sprite.x).toBe(arrive!.args[0]);
  });
});
