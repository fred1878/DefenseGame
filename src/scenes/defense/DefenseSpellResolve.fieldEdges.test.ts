import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  defenseHalfHeight,
  REGISTRY_WALL_FACE_KEY,
} from "../../config/defense";
import { FIRE_BOLT_SPELL_ID } from "../../combat/fx/SpellFireBoltImpactFx";
import { SHADOW_BOLT_SPELL_ID } from "../../combat/fx/SpellShadowBoltImpactFx";
import { PVFX_ANIM, PVFX_FX_ASSETS } from "../../content/combatPvfxAssets";
import {
  getSpellCatalog,
  setSpellCatalog,
  spellById,
  type SpellDefinition,
} from "../../content/spells";
import { emptyAbilities } from "../../talents/talentAbilities";
import {
  resetTalentCombat,
  setTalentAbilities,
} from "../../talents/talentCombat";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import {
  castDefenseBlink,
  resolveDefenseSpellEffect,
  spawnDefenseTotem,
} from "./DefenseSpellResolve";

const DEATHLESS = {
  durationMs: 50_000,
  spellDamagePct: 20,
  shadowDamagePct: 100,
  boltPowerPct: 100,
};

const CHANNELED = {
  id: "test_channeled",
  mechanicType: "channeled",
  damageType: "fire",
} as unknown as SpellDefinition;

function enemy(id: string, x: number, y: number) {
  return {
    id,
    x,
    y,
    radius: 8,
    damageable: {
      id,
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "enemy" as const,
      damageTakenMult: 1,
      flatDamageTaken: 0,
    },
  };
}

function boltHost(
  scene: ReturnType<typeof fakeScene>,
  enemies: ReturnType<typeof enemy>[],
): DefenseSpellDirectorHost {
  return {
    scene: asScene(scene),
    player: { sprite: { x: 0, y: 0 }, getFacingAngle: () => 0 },
    wu: (n: number) => n,
    enemySpellStatus: { applyRoot: vi.fn() } as never,
    enemyTargets: () => enemies,
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    filterDeadEnemies: vi.fn(),
    shadowformEndsAt: 10_000,
    timeNow: () => 0,
    targeting: { focusEnemyId: null } as never,
    noteAllyFrostCast: vi.fn(),
    projectiles: [],
    nextProjectileId: () => "1",
  } as unknown as DefenseSpellDirectorHost;
}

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
    obstacleBlockers: [],
    iceWallExpires: [],
    totems: [],
    enemyTargets: () => [],
    maskWorldObject: vi.fn(),
    flashNova: vi.fn(),
    timeNow: () => 0,
  } as unknown as DefenseSpellDirectorHost;
}

beforeEach(() => {
  resetTalentCombat();
  setTalentAbilities({
    ...emptyAbilities(),
    deathlessShadowform: DEATHLESS,
  });
});

afterEach(() => {
  resetTalentCombat();
  setTalentAbilities(emptyAbilities());
});

describe("Deathless bolts with nothing to hit", () => {
  it("casts no bolt when no enemy is alive", () => {
    const scene = fakeScene();
    const host = boltHost(scene, []);
    resolveDefenseSpellEffect(host, { ...CHANNELED, baseDamage: 100 }, 1);
    expect(host.projectiles).toHaveLength(0);
  });

  it("casts no bolt for a spell with no base damage", () => {
    const scene = fakeScene();
    const host = boltHost(scene, [enemy("e1", 40, 0)]);
    resolveDefenseSpellEffect(host, CHANNELED, 1);
    expect(host.projectiles).toHaveLength(0);
  });

  it("drops a bolt whose spell left the catalog", () => {
    const scene = fakeScene();
    const host = boltHost(scene, [enemy("e1", 40, 0), enemy("e2", 0, 60)]);
    const boot = getSpellCatalog();
    setSpellCatalog(
      boot.filter(
        (s) => s.id !== FIRE_BOLT_SPELL_ID && s.id !== SHADOW_BOLT_SPELL_ID,
      ),
    );
    try {
      resolveDefenseSpellEffect(host, { ...CHANNELED, baseDamage: 100 }, 1);
    } finally {
      setSpellCatalog(boot);
    }
    expect(host.projectiles).toHaveLength(0);
  });
});

describe("blink on a field with no wall face", () => {
  it("keeps the landing inside the field instead of clamping off the wall", () => {
    const scene = fakeScene({
      textures: PVFX_FX_ASSETS.map((a) => a.key),
      anims: Object.values(PVFX_ANIM),
    });
    scene.registry.set(REGISTRY_WALL_FACE_KEY, false);
    const host = blinkHost(scene);
    castDefenseBlink(host, 0, spellById("blink")!);
    const halfH = defenseHalfHeight(scene.registry as never);
    expect(host.player.sprite.x).toBeGreaterThan(0);
    expect(Math.abs(host.player.sprite.y)).toBeLessThanOrEqual(halfH);
  });
});

describe("totem beside a caster at the field edge", () => {
  it("puts the totem on the right when the left spot is clamped onto the caster", () => {
    const scene = fakeScene();
    const halfH = defenseHalfHeight(scene.registry as never);
    const host = blinkHost(scene, 0, -halfH);
    spawnDefenseTotem(
      host,
      {
        id: "test_totem",
        mechanicType: "totem",
        damageType: "fire",
        totemDurationMs: 8000,
      } as unknown as SpellDefinition,
      1,
      0,
    );
    expect(host.totems).toHaveLength(1);
    const totem = host.totems[0]!;
    expect(totem.sprite.y).toBeGreaterThan(host.player.sprite.y);
  });

  it("keeps the left spot when both sides clamp to the same distance", () => {
    const scene = fakeScene();
    const halfH = defenseHalfHeight(scene.registry as never);
    const host = blinkHost(scene, 0, 0);
    // A sprite wider than the field: both side spots clamp to the same distance.
    (host.player.sprite as { displayWidth?: number }).displayWidth = halfH * 4;
    spawnDefenseTotem(
      host,
      {
        id: "test_totem",
        mechanicType: "totem",
        damageType: "fire",
        totemDurationMs: 8000,
      } as unknown as SpellDefinition,
      1,
      0,
    );
    const totem = host.totems[0]!;
    expect(totem.sprite.y).toBeLessThan(host.player.sprite.y);
  });
});
