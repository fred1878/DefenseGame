import type Phaser from "phaser";
import { afterEach, describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import { FIRE_BOLT_SPELL_ID } from "../../combat/fx/SpellFireBoltImpactFx";
import { SHADOW_BOLT_SPELL_ID } from "../../combat/fx/SpellShadowBoltImpactFx";
import { getSpellCatalog, setSpellCatalog } from "../../content/spells";
import type { PlayerProjectile } from "../../entities/Projectile";
import type { Player } from "../../entities/Player";
import { asScene, fakeGameObject, fakeScene } from "../../test/fakeScene";

const { updateSpellProjectile } = vi.hoisted(() => ({
  updateSpellProjectile: vi.fn(),
}));

vi.mock("../../entities/Projectile", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../entities/Projectile")>();
  return { ...actual, updateSpellProjectile };
});

import {
  tickDefenseProjectiles,
  type DefenseProjectileTickHost,
} from "./DefenseProjectileTick";

const CATALOG_BEFORE = getSpellCatalog();

function shot(over: Partial<PlayerProjectile> = {}): PlayerProjectile {
  const sprite = fakeGameObject("physics.sprite", [12, 18]);
  sprite.setVelocity(280, 10);
  return {
    id: "p0",
    sprite,
    damage: 40,
    damageType: "fire",
    maxTravel: 500,
    traveled: 0,
    prevX: 12,
    prevY: 18,
    ...over,
  } as unknown as PlayerProjectile;
}

function makeHost(
  scene: ReturnType<typeof fakeScene>,
  projectiles: PlayerProjectile[],
  over: Partial<DefenseProjectileTickHost> = {},
): DefenseProjectileTickHost {
  return {
    scene: asScene(scene),
    registry: scene.registry as Phaser.Data.DataManager,
    player: { sprite: { x: 0, y: 0 } } as unknown as Player,
    playerInvulnMs: 0,
    projectiles,
    enemyProjectiles: [],
    enemyTargets: () => [],
    spellDamageMult: vi.fn(() => 1),
    wu: (n: number) => n,
    findEnemy: () => undefined,
    enemySpellStatus: new EnemySpellStatusMap(),
    flashNova: vi.fn(),
    ...over,
  } as DefenseProjectileTickHost;
}

describe("tickDefenseProjectiles without a PVFX pack", () => {
  afterEach(() => {
    updateSpellProjectile.mockReset();
    setSpellCatalog(CATALOG_BEFORE);
  });

  it("ends a fire_bolt with no flight fx and no pack without drawing an impact", () => {
    updateSpellProjectile.mockReturnValue({ alive: false });
    const scene = fakeScene({});
    const p = shot({ spellId: FIRE_BOLT_SPELL_ID });

    tickDefenseProjectiles(makeHost(scene, [p]), 16);

    expect(
      scene
        .made("sprite")
        .some((s) => String(s?.args?.[2]).includes("fireball")),
    ).toBe(false);
  });

  it("ends a shadow_bolt with no flight fx and no pack without drawing an impact", () => {
    updateSpellProjectile.mockReturnValue({ alive: false });
    const scene = fakeScene({});
    const p = shot({ spellId: SHADOW_BOLT_SPELL_ID });

    tickDefenseProjectiles(makeHost(scene, [p]), 16);

    expect(
      scene.made("sprite").some((s) => String(s?.args?.[2]).includes("shadow")),
    ).toBe(false);
  });
});

describe("player projectile detonations", () => {
  afterEach(() => {
    updateSpellProjectile.mockReset();
    setSpellCatalog(CATALOG_BEFORE);
  });

  it("reads an unnamed detonation as the arc bomb and drops it when the catalog lost it", () => {
    setSpellCatalog([]);
    updateSpellProjectile.mockReturnValue({
      alive: false,
      detonation: { x: 0, y: 0, radiusWu: 30 },
    });
    const host = makeHost(fakeScene({}), [shot()]);

    tickDefenseProjectiles(host, 16);

    // No spell row: no blast, no nova.
    expect(host.flashNova).not.toHaveBeenCalled();
  });

  it("detonates a named spell that is not the arc bomb with its own blast", () => {
    updateSpellProjectile.mockReturnValue({
      alive: false,
      detonation: { x: 0, y: 0, radiusWu: 30 },
    });
    const host = makeHost(fakeScene({}), [shot({ spellId: "fire_nova" })]);

    tickDefenseProjectiles(host, 16);

    expect(host.flashNova).toHaveBeenCalledWith(0, 0, 30, {
      blastTextureKey: expect.any(String),
    });
  });
});

describe("projectile hit bookkeeping", () => {
  afterEach(() => {
    updateSpellProjectile.mockReset();
    setSpellCatalog(CATALOG_BEFORE);
  });

  it("skips spell on-hit effects for a shot a talent already claimed", () => {
    const host = makeHost(fakeScene({}), [
      shot({ spellId: "fire_nova", talentHitSourceId: "t1" }),
    ]);
    updateSpellProjectile.mockReturnValue({ alive: false, hitEnemyId: "e1" });

    tickDefenseProjectiles(host, 16);

    expect(host.spellDamageMult).not.toHaveBeenCalled();
  });
});

describe("frozen enemy shots", () => {
  it("resumes at rest when the freeze saved no velocity", () => {
    const setVelocity = vi.fn();
    const sprite = fakeGameObject("physics.sprite", [500, 0]);
    // The resume writes through the body, not the sprite's own setter.
    sprite.body = {
      x: 500,
      y: 0,
      velocity: { x: 0, y: 0 },
      enable: true,
      stop: vi.fn(),
      setVelocity,
    } as unknown as Phaser.Physics.Arcade.Body;
    const scene = fakeScene({});
    scene.time.now = 2000;
    const host = makeHost(scene, [], {
      enemyProjectiles: [
        {
          id: "ep",
          sprite: sprite as never,
          damage: 10,
          damageType: "fire",
          maxTravel: 1000,
          traveled: 0,
          prevX: 500,
          prevY: 0,
          frozenUntilMs: 1000,
        },
      ],
      player: {
        sprite: { x: 1000, y: 1000 },
        damageable: { hp: 100, maxHp: 100, alive: true, team: "player" },
      } as unknown as Player,
    });

    tickDefenseProjectiles(host, 16);

    expect(setVelocity).toHaveBeenCalledWith(0, 0);
  });
});

describe("structure projectile blast flash actor scale", () => {
  afterEach(() => {
    updateSpellProjectile.mockReset();
  });

  it.each([
    { scale: 0.5, expected: 40 },
    { scale: 0.75, expected: 60 },
    { scale: 1, expected: 80 },
  ])("draws the structure blast at scale $scale", ({ scale, expected }) => {
    updateSpellProjectile.mockReturnValue({
      alive: false,
      detonation: { x: 12, y: 18, radiusWu: 80 },
    });
    const host = makeHost(
      fakeScene({}),
      [shot({ sourceStructureId: "fixture-tower" })],
      { wu: (n: number) => n * scale },
    );

    tickDefenseProjectiles(host, 16);

    expect(host.flashNova).toHaveBeenCalledWith(12, 18, expected, {
      blastTextureKey: expect.any(String),
    });
  });
});
