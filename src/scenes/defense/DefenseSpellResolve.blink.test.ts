import { describe, expect, it, vi } from "vitest";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { spellById } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import {
  blinkAimRad,
  blinkObstacleAABBs,
  castDefenseBlink,
} from "./DefenseSpellResolve";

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
    velocity: { x: 0, y: 0 },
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
    player: { sprite, getFacingAngle: () => 0.5 },
    wu: (n: number) => n,
    obstacleBlockers: [] as Phaser.GameObjects.GameObject[],
    iceWallExpires: [],
    totems: [],
    enemyTargets: () => [],
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
}

describe("blinkAimRad", () => {
  it("follows the body velocity when moving, else the facing angle", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const host = blinkHost(scene);
    const def = spellById("blink")!;
    const velocity = (
      host.player.sprite.body as unknown as {
        velocity: { x: number; y: number };
      }
    ).velocity;
    velocity.x = 3;
    velocity.y = 4;
    expect(blinkAimRad(host, def)).toBeCloseTo(0.5);
    velocity.x = 30;
    velocity.y = 40;
    expect(blinkAimRad(host, def)).toBeCloseTo(Math.atan2(40, 30));
  });
});

describe("blinkObstacleAABBs", () => {
  it("adds ice-wall block bodies and skips blocks without one", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const host = blinkHost(scene);
    const blockBody = {
      width: 20,
      height: 20,
      getBounds(b: { x: number; y: number; right: number; bottom: number }) {
        b.x = 40;
        b.y = 60;
        b.right = 60;
        b.bottom = 80;
      },
    };
    host.iceWallExpires.push({
      sprite: { body: blockBody } as never,
      expiresAt: 0,
    });
    host.iceWallExpires.push({ sprite: { body: null } as never, expiresAt: 0 });
    expect(blinkObstacleAABBs(host)).toEqual([
      {
        left: 40,
        top: 60,
        right: 60,
        bottom: 80,
        w: 20,
        h: 20,
        cx: 50,
        cy: 70,
      },
    ]);
  });
});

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

  it("lands on an ice-wall body's near side and skips a bodyless segment", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const wallBody = {
      width: 100,
      height: 200,
      getBounds(b: { x: number; y: number; right: number; bottom: number }) {
        b.x = 220;
        b.y = -100;
        b.right = 320;
        b.bottom = 100;
      },
    };
    const wall = {
      sprite: { body: wallBody },
      expiresAt: 0,
    };
    const bodyless = { sprite: { body: null }, expiresAt: 0 };

    const clear = blinkHost(scene);
    clear.iceWallExpires = [bodyless] as unknown as typeof clear.iceWallExpires;
    castDefenseBlink(clear, 0, spellById("blink")!);
    expect(clear.player.sprite.x).toBeGreaterThan(200);

    const blocked = blinkHost(scene);
    blocked.iceWallExpires = [
      bodyless,
      wall,
    ] as unknown as typeof blocked.iceWallExpires;
    castDefenseBlink(blocked, 0, spellById("blink")!);
    expect(blocked.player.sprite.x).toBeGreaterThan(0);
    expect(blocked.player.sprite.x).toBeLessThan(220);
  });
});
