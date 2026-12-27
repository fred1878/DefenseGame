import { describe, expect, it, vi } from "vitest";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import { spellById } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import {
  blinkAimRad,
  blinkObstacleAABBs,
  castDefenseBlink,
  castDefenseDash,
  resolveDefenseSpellEffect,
  runningSolidAABBs,
} from "./DefenseSpellResolve";

const pvfxTextures = PVFX_FX_ASSETS.map((a) => a.key);
const pvfxAnims = [
  PVFX_ANIM.blinkOut,
  PVFX_ANIM.blinkDash,
  ...Object.values(PVFX_ANIM),
];

type StaticBodyStub = {
  width: number;
  height: number;
  getBounds(b: { x: number; y: number; right: number; bottom: number }): void;
};

function solidBody(x: number, y: number, w: number, h: number): StaticBodyStub {
  return {
    width: w,
    height: h,
    getBounds(b) {
      b.x = x - w / 2;
      b.y = y - h / 2;
      b.right = x + w / 2;
      b.bottom = y + h / 2;
    },
  };
}

function blinkHost(
  scene: ReturnType<typeof fakeScene>,
  x = 0,
  y = 0,
  solids: Array<{ body?: StaticBodyStub | null }> = [],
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
    player: { sprite, getFacingAngle: () => 0.5, startDash: vi.fn() },
    wu: (n: number) => n,
    obstacleGroup: {
      getChildren: () => solids,
    } as unknown as Phaser.Physics.Arcade.StaticGroup,
    obstacleBlockers: [] as Phaser.GameObjects.GameObject[],
    iceWallExpires: [],
    totems: [],
    enemyTargets: () => [],
    filterDeadEnemies: vi.fn(),
    timeNow: () => 0,
    shadowformEndsAt: 0,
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

describe("runningSolidAABBs", () => {
  it("reads every solid body in the obstacle group and skips a child without one", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const solids: Array<{ body?: StaticBodyStub | null }> = [
      { body: solidBody(50, 70, 20, 20) },
      { body: null },
    ];
    const host = blinkHost(scene, 0, 0, solids);
    expect(runningSolidAABBs(host)).toEqual([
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

describe("castDefenseDash", () => {
  it("resolves the dash landing and starts the hero glide with the spell's timing", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const host = blinkHost(scene);
    const def = spellById("dash")!;

    castDefenseDash(host, 0, def);

    expect(host.player.startDash).toHaveBeenCalledWith(
      0,
      0,
      200,
      expect.closeTo(0, 6),
      200,
      0,
    );
    expect(scene.made("sprite")).toHaveLength(0);
  });

  it("stops in front of a solid obstacle on its path while blink passes over it", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const solids = [{ body: solidBody(40, 0, 20, 400) }];
    const dashHost = blinkHost(scene, 0, 0, solids);

    castDefenseDash(dashHost, 0, spellById("dash")!);

    const [, , dashToX] = (
      dashHost.player.startDash as unknown as {
        mock: { calls: number[][] };
      }
    ).mock.calls[0]!;
    expect(dashToX).toBeGreaterThan(0);
    expect(dashToX).toBeLessThan(30);

    const blinkHostScene = blinkHost(scene);
    blinkHostScene.obstacleBlockers.push({ x: 40, y: 0, w: 20, h: 400 });
    castDefenseBlink(blinkHostScene, 0, spellById("blink")!);
    expect(blinkHostScene.player.sprite.x).toBeGreaterThan(50);
  });

  it("does not stop for an enemy, the same way a run shoves past it", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const host = blinkHost(scene);
    host.enemyTargets = () =>
      [
        { id: "e", x: 120, y: 0, radius: 18, damageable: { alive: true } },
      ] as never;

    castDefenseDash(host, 0, spellById("dash")!);

    const [, , dashToX] = (
      host.player.startDash as unknown as {
        mock: { calls: number[][] };
      }
    ).mock.calls[0]!;
    expect(dashToX).toBeCloseTo(200, 3);
  });

  it("treats a missing dash edge inset as zero", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const host = blinkHost(scene);
    const def = { ...spellById("dash")! };
    delete def.dashEdgeInsetWu;

    castDefenseDash(host, 0, def);

    expect(host.player.startDash).toHaveBeenCalledWith(
      0,
      0,
      200,
      expect.closeTo(0, 6),
      200,
      0,
    );
  });

  it("runs from the resolve handler and aims along the caster facing when still", () => {
    const scene = fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
    const host = blinkHost(scene);
    const def = spellById("dash")!;

    resolveDefenseSpellEffect(host, def, 1);

    const [fromX, fromY, toX, toY, durationMs, angle] = (
      host.player.startDash as unknown as { mock: { calls: number[][] } }
    ).mock.calls[0]!;
    expect(fromX).toBe(0);
    expect(fromY).toBe(0);
    expect(Math.hypot(toX! - fromX!, toY! - fromY!)).toBeCloseTo(200, 3);
    expect(durationMs).toBe(200);
    expect(angle).toBeCloseTo(0.5);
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
});
