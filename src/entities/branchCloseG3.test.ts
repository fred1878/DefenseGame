import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { asScene } from "../test/fakeScene";
import { enemyDefFor, enemySceneWithBody } from "../test/enemyFixture";
import { createAlly, type AllySpec } from "./Ally";
import { settleSolidBody } from "./allyBodySeparation";
import { reconfigureEnemyInstance, spawnEnemy } from "./Enemy";
import { Player } from "./Player";

const ALLY_SPEC: AllySpec = {
  kind: "zombie",
  maxHp: 40,
  armour: 0,
  flatReduction: 0,
  damage: 5,
  windupMs: 100,
  activeMs: 100,
  recoveryMs: 100,
  rangeWu: 40,
  arcDeg: 90,
  moveSpeedWu: 60,
  critChancePct: 0,
  critDamagePct: 0,
  lifeStealPct: 0,
  frostRiderPct: 0,
};

describe("Ally branch closure", () => {
  it("creates an ally when the sprite has no physics body", () => {
    const sprite = {
      body: null,
      setDisplaySize: vi.fn().mockReturnThis(),
      setOrigin: vi.fn().mockReturnThis(),
      setDepth: vi.fn().mockReturnThis(),
    };
    const scene = {
      registry: new Map(),
      physics: { add: { sprite: vi.fn(() => sprite) } },
    } as unknown as Phaser.Scene;

    const ally = createAlly(scene, {
      id: "a1",
      kind: "zombie",
      spec: ALLY_SPEC,
      x: 10,
      y: 20,
    });

    expect(ally.sprite).toBe(sprite);
    expect(ally.damageable.id).toBe("a1");
  });
});

describe("allyBodySeparation branch closure", () => {
  it("leaves a boxed-in body in place when there is no safe spot", () => {
    const body = { x: 4, y: 500, radius: 16 };

    expect(
      settleSolidBody(body, {
        bounds: { minX: 0, maxX: 1000, minY: 0, maxY: 1000 },
        blockers: [{ x: 5, y: 500, radius: 2000 }],
      }),
    ).toBe(true);
    expect(body).toEqual({ x: 0, y: 500, radius: 16 });
  });
});

describe("Enemy branch closure", () => {
  it("spawns and reconfigures a legacy texture without a clip sheet", () => {
    const scene = enemySceneWithBody();
    const def = enemyDefFor("meleeChaser", "grunt");
    def.textureKey = "enemy_legacy";

    const enemy = spawnEnemy(
      asScene(scene),
      "legacy-1",
      0,
      0,
      def,
      "grunt",
      vi.fn(),
    );
    expect(enemy.textureKey).toBe("enemy_legacy");

    reconfigureEnemyInstance(
      enemy,
      asScene(scene),
      "legacy-2",
      10,
      20,
      def,
      "grunt",
      vi.fn(),
    );
    expect(enemy.id).toBe("legacy-2");
  });
});

function mockPlayer(): Player {
  const body = {
    velocity: { x: 0, y: 0 },
    setVelocity: vi.fn((x: number, y: number) => {
      body.velocity.x = x;
      body.velocity.y = y;
    }),
    setFriction: vi.fn(),
    pushable: true,
  };
  const scene = {
    anims: { exists: () => true },
    time: { now: 1000 },
  };
  const sprite = {
    x: 0,
    y: 0,
    body,
    anims: { timeScale: 1 },
    on: vi.fn(),
    play: vi.fn(),
    setVelocity: vi.fn((x: number, y: number) => {
      body.velocity.x = x;
      body.velocity.y = y;
    }),
    setDisplaySize: vi.fn(),
    setOrigin: vi.fn(),
    setDepth: vi.fn(),
    setCircle: vi.fn(),
    setBounce: vi.fn(),
    setCollideWorldBounds: vi.fn(),
    texture: { key: "player_s" },
    setTexture: vi.fn(),
    scene,
  };
  const gameScene = {
    physics: { add: { sprite: vi.fn(() => sprite) } },
    registry: new Map([["worldPixelScale", 1]]),
  } as unknown as Phaser.Scene;
  return new Player(gameScene, 0, 0, 100);
}

describe("Player branch closure", () => {
  it("treats a missing body as not moving", () => {
    const player = mockPlayer();
    (player.sprite as unknown as { body?: unknown }).body = undefined;

    expect(() => player.syncAnimation()).not.toThrow();
  });

  it("stops animation timing when the clip sheet did not play", () => {
    const player = mockPlayer();
    const scene = player.sprite.scene as unknown as {
      anims: { exists: () => boolean };
    };
    scene.anims.exists = () => false;
    const play = player.sprite.play as ReturnType<typeof vi.fn>;
    play.mockClear();

    player.showSpellCast("windup", 500);

    expect(play).not.toHaveBeenCalled();
  });

  it("skips time scaling when the sprite has no anims component", () => {
    const player = mockPlayer();
    (player.sprite as unknown as { anims?: unknown }).anims = undefined;

    player.showSpellCast("windup", 500);

    expect(player.sprite.anims).toBeUndefined();
  });

  it("leaves timeScale at one for a zero-length cast", () => {
    const player = mockPlayer();

    player.showSpellCast("windup", 0);

    expect(player.sprite.anims?.timeScale).toBe(1);
  });
});
