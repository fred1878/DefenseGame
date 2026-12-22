import Phaser from "phaser";
import { describe, expect, it, vi } from "vitest";
import {
  PVFX_ANIM,
  PVFX_FX_ASSETS,
  PVFX_TEXTURE,
} from "../../content/combatPvfxAssets";
import { HOLY_FX_ANIM, HOLY_FX_TEXTURE } from "../../content/holyFxAssets";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { onGameEvent } from "../../core/gameEvents";
import type { PlayerProjectile } from "../../entities/Projectile";
import { mockEnemyInstance } from "../../test/testEnemyInstance";
import {
  asScene,
  type FakeGameObject,
  fakeGameObject,
  fakeScene,
  finishTween,
} from "../../test/fakeScene";
import { EnemySpellStatusMap } from "../rules/enemySpellStatus";
import {
  destroyBattlefieldDecals,
  stampBattlefieldDecal,
} from "./BattlefieldDecals";
import { playCombustionIncinerateFx } from "./CombustionIncinerateFx";
import { ConeOfFireIncinerateChannelFx } from "./ConeOfFireIncinerateChannelFx";
import {
  createDamageNumberState,
  spawnOrAggregateDamageNumber,
} from "./damageNumbers";
import { EnemyBurnFxController } from "./EnemyBurnFx";
import { EnemyBrittleFxController } from "./EnemyBrittleFx";
import { EnemyCurseFxController } from "./EnemyCurseFx";
import { fireNovaRingDurationMs } from "./FireNovaRingFx";
import { spawnFlamestrikeGroundFlamesLinger } from "./FlamestrikePvfx";
import { reapplySpriteHitFlashIfActive } from "./HitFlash";
import { spawnWallImpactFx } from "./ImpactDebrisFx";
import { stopEnemyMeleeFx } from "./enemyMeleeFxSchedule";
import { meleeSwipeRotation, showEnemyMeleeSwipe } from "./MeleeSwipeFx";
import { spawnOneShotSpriteFx } from "./oneShotSpriteFx";
import { showSpellConeFx } from "./SpellConeFx";
import { showFlashHealPulseFx } from "./SpellFlashHealFx";
import { SpellHealChannelFx } from "./SpellHealChannelFx";
import { finishLightningBoltProjectileHit } from "./SpellLightningBoltImpactFx";
import { finishShadowBoltProjectileHit } from "./SpellShadowBoltImpactFx";

(Phaser as { BlendModes?: { ADD: number } }).BlendModes = { ADD: 1 };
(
  Phaser as { Animations?: { Events: { ANIMATION_COMPLETE: string } } }
).Animations = { Events: { ANIMATION_COMPLETE: "animationcomplete" } };

const pvfxTextures = PVFX_FX_ASSETS.map((asset) => asset.key);
const pvfxAnims = Object.values(PVFX_ANIM);

function pvfxScene() {
  return fakeScene({ textures: pvfxTextures, anims: pvfxAnims });
}

function projectileAt(x: number, y: number): PlayerProjectile {
  const sprite = fakeGameObject("physics.sprite", [x, y]);
  sprite.setVelocity(1, 0);
  return { sprite } as unknown as PlayerProjectile;
}

describe("EnemyBrittleFx branch closure", () => {
  it("returns when the frost armor loop is missing", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    scene.anims.exists = ((key: string) =>
      key === PVFX_ANIM.frostArmorLoop ? undefined : true) as never;
    const fx = new EnemyBrittleFxController(asScene(scene));

    expect(() => fx.tick([], new EnemySpellStatusMap())).not.toThrow();
  });
});

describe("EnemyCurseFx branch closure", () => {
  it("returns when the shadow cast loop is missing", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    scene.anims.exists = ((key: string) =>
      key === PVFX_ANIM.shadowCastLoop ? undefined : true) as never;
    const fx = new EnemyCurseFxController(asScene(scene));

    expect(() => fx.tick([], new EnemySpellStatusMap())).not.toThrow();
  });

  it("returns when the shadow impact loop is missing", () => {
    const scene = fakeScene({ textures: pvfxTextures });
    scene.anims.exists = ((key: string) =>
      key === PVFX_ANIM.shadowBoltImpactLoop ? undefined : true) as never;
    const fx = new EnemyCurseFxController(asScene(scene));

    expect(() => fx.tick([], new EnemySpellStatusMap())).not.toThrow();
  });
});

describe("EnemyBurnFx branch closure", () => {
  it("uses zero when the scene has no clock", () => {
    const fx = new EnemyBurnFxController({
      time: undefined,
    } as unknown as Phaser.Scene);

    expect(() => fx.tick([], new EnemySpellStatusMap())).not.toThrow();
  });
});

describe("ImpactDebrisFx branch closure", () => {
  it("uses zero when the scene has no clock", () => {
    const scene = fakeScene();
    (scene as unknown as { time?: unknown }).time = undefined;

    expect(spawnWallImpactFx(asScene(scene), 0, 0, "stone")).toBe(true);
  });

  it("stops the flash when the disc pool is full", () => {
    const scene = fakeScene();
    for (let i = 0; i < 10; i++) {
      scene.time.now = i * 50;
      spawnWallImpactFx(asScene(scene), 0, 0, "stone");
    }
    expect(scene.made("circle")).toHaveLength(20);

    scene.time.now = 1000;
    spawnWallImpactFx(asScene(scene), 0, 0, "stone");
    expect(scene.made("circle")).toHaveLength(20);
  });

  it("stops the flash when only the core pool is full", () => {
    const scene = fakeScene();
    for (let i = 0; i < 10; i++) {
      scene.time.now = i * 50;
      spawnWallImpactFx(asScene(scene), 0, 0, "stone");
    }
    const disc = scene.made("circle")[0]!;
    const discTween = scene.tweenConfigs.find((cfg) => cfg.targets === disc);
    expect(discTween).toBeDefined();
    finishTween(discTween!);

    scene.time.now = 1000;
    spawnWallImpactFx(asScene(scene), 0, 0, "stone");

    expect(scene.made("circle")).toHaveLength(20);
    expect(disc.last("setPosition")).toEqual([0, 10]);
  });
});

describe("projectile impact fallbacks", () => {
  it("uses the projectile sprite when the lightning flight overlay is gone", () => {
    const scene = pvfxScene();
    finishLightningBoltProjectileHit(asScene(scene), projectileAt(3, 4));

    const impact = scene.made("sprite")[0]!;
    expect(impact.args).toEqual([3, 4, PVFX_TEXTURE.lightningImpact]);
  });

  it("uses the projectile sprite when the shadow flight overlay is gone", () => {
    const scene = pvfxScene();
    finishShadowBoltProjectileHit(asScene(scene), projectileAt(5, 6));

    const impact = scene.made("sprite")[0]!;
    expect(impact.args).toEqual([5, 6, PVFX_TEXTURE.shadowBoltImpact]);
  });
});

describe("oneShotSpriteFx branch closure", () => {
  it("fills a missing origin axis with 0.5", () => {
    const scene = fakeScene();
    const xOnly = spawnOneShotSpriteFx(asScene(scene), {
      texture: "t",
      anim: "a",
      x: 0,
      y: 0,
      depth: 1,
      alpha: 1,
      width: 10,
      height: 10,
      originX: 0.25,
    });
    const yOnly = spawnOneShotSpriteFx(asScene(scene), {
      texture: "t",
      anim: "a",
      x: 0,
      y: 0,
      depth: 1,
      alpha: 1,
      width: 10,
      height: 10,
      originY: 0.75,
    });

    expect((xOnly as unknown as FakeGameObject).last("setOrigin")).toEqual([
      0.25, 0.5,
    ]);
    expect((yOnly as unknown as FakeGameObject).last("setOrigin")).toEqual([
      0.5, 0.75,
    ]);
  });
});

describe("SpellFlashHealFx branch closure", () => {
  it("ignores a second completion after the overlay was cleared", () => {
    const scene = fakeScene({
      textures: [HOLY_FX_TEXTURE.impact],
      anims: [HOLY_FX_ANIM.flashImpact],
    });
    showFlashHealPulseFx(asScene(scene), 0, 0);
    const holy = scene.made("sprite")[0]!;

    holy.emit("animationcomplete");
    holy.emit("animationcomplete");

    expect(holy.callsTo("destroy")).toHaveLength(2);
  });
});

describe("SpellHealChannelFx branch closure", () => {
  it("fades only the graphics when the aura sprite is gone", () => {
    const scene = fakeScene({
      textures: [PVFX_TEXTURE.regenAura],
      anims: [PVFX_ANIM.regenAuraLoop],
    });
    const fx = new SpellHealChannelFx(asScene(scene));
    fx.start(0, 0);
    const box = fx as unknown as { auraLoop: null; gfx: unknown };
    box.auraLoop = null;

    fx.fadeOut();

    const fade = scene.tweenConfigs.at(-1)!;
    expect(fade.targets).toEqual([box.gfx]);
    fx.stop();
  });
});

describe("BattlefieldDecals branch closure", () => {
  it("skips a graphics object that already lost its scene", () => {
    const scene = fakeScene();
    stampBattlefieldDecal(asScene(scene), 0, 0, 50);
    const gfx = scene.made("graphics")[0]!;
    (gfx as unknown as { scene?: unknown }).scene = undefined;

    destroyBattlefieldDecals(asScene(scene));

    expect(gfx.destroyed).toBe(false);
  });
});

describe("CombustionIncinerateFx branch closure", () => {
  it("uses zero when the anim duration cannot be read", () => {
    const scene = pvfxScene();
    scene.anims.get = () => undefined;

    playCombustionIncinerateFx(asScene(scene), 0, 0);

    expect(scene.made("sprite")).toHaveLength(1);
  });
});

describe("FlamestrikePvfx branch closure", () => {
  it("leaves an inactive ground flame alone on destroy", () => {
    const scene = pvfxScene();
    const handle = spawnFlamestrikeGroundFlamesLinger(asScene(scene), 0, 0, 90);
    const sprites = scene.made("sprite");
    sprites[0]!.active = false;

    handle.destroy();

    expect(sprites[0]!.destroyed).toBe(false);
    expect(sprites[1]!.destroyed).toBe(true);
  });
});

describe("HitFlash branch closure", () => {
  it("ignores a sprite without getData", () => {
    expect(() => reapplySpriteHitFlashIfActive({} as never)).not.toThrow();
  });
});

describe("MeleeSwipeFx branch closure", () => {
  it("emits the fallback pose for an enemy without a clip", () => {
    const events: unknown[] = [];
    const off = onGameEvent("enemyMeleeFx", (payload) => events.push(payload));
    try {
      const scene = fakeScene();
      showEnemyMeleeSwipe(
        asScene(scene),
        "no_such_enemy",
        0,
        0,
        Math.PI / 2,
        undefined,
        200,
        { vfxDisplayW: 10, vfxDisplayH: 10, vfxOffsetWu: 0 },
      );
      expect(events).toEqual([
        {
          enemyDefId: "no_such_enemy",
          facingRad: Math.PI / 2,
          rotation: meleeSwipeRotation(Math.PI / 2),
          flipX: false,
        },
      ]);
    } finally {
      off();
    }
  });
});

describe("ConeOfFireIncinerateChannelFx branch closure", () => {
  it("ignores channel end and update before start", () => {
    const fx = new ConeOfFireIncinerateChannelFx(asScene(pvfxScene()));

    expect(() => fx.onChannelEnd()).not.toThrow();
    expect(() => fx.update(16)).not.toThrow();
    expect(fx.isActive()).toBe(false);
  });

  it("leaves an inactive fan sprite alone on stop", () => {
    const scene = pvfxScene();
    const fx = new ConeOfFireIncinerateChannelFx(asScene(scene));
    fx.start(0, 0, 0, 220, 90);
    fx.onWaves(1);
    const sprites = scene.made("sprite");
    sprites[0]!.active = false;

    fx.stop();

    expect(sprites[0]!.destroyed).toBe(false);
    expect(sprites[1]!.destroyed).toBe(true);
  });
});

describe("FireNovaRingFx branch closure", () => {
  it("defaults a missing channel duration to zero", () => {
    expect(fireNovaRingDurationMs({ castMs: 100 } as never, 200)).toBe(100);
  });
});

describe("damageNumbers branch closure", () => {
  it("keeps the newest matching floater when an older one comes later", () => {
    const cfg = { ...damageNumbersConfig(), aggregateWindowMs: 200 };
    let state = createDamageNumberState();
    state = spawnOrAggregateDamageNumber(
      state,
      { targetId: "e1", x: 0, y: 0, amount: 4, kind: "physical" },
      40,
      cfg,
    ).state;
    const first = state.active[0]!;
    state.active.push({
      ...first,
      id: 99,
      lastHitAtMs: 10,
      spawnedAtMs: 10,
      amount: 3,
    });

    const result = spawnOrAggregateDamageNumber(
      state,
      { targetId: "e1", x: 0, y: 0, amount: 1, kind: "physical" },
      50,
      cfg,
    );

    expect(result.action).toBe("aggregate");
    expect(result.id).toBe(first.id);
  });
});

describe("enemyMeleeFxSchedule branch closure", () => {
  it("destroys a swipe sprite that has no scene", () => {
    const combat = mockEnemyInstance({ behavior: "meleeChaser" }).combat;
    const destroy = vi.fn();
    combat.slashFxSprites.add({ scene: undefined, destroy } as never);

    stopEnemyMeleeFx(combat);

    expect(destroy).toHaveBeenCalledOnce();
    expect(combat.slashFxSprites.size).toBe(0);
  });
});

describe("SpellConeFx branch closure", () => {
  it("holds shard alpha through the middle of the ring", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 190, 90, "frost");
    const tween = scene.tweenConfigs.find(
      (cfg) =>
        typeof cfg.onUpdate === "function" &&
        typeof (cfg.targets as { t?: unknown }).t === "number",
    );
    expect(tween).toBeDefined();
    (tween!.targets as { t: number }).t = 0.3;
    expect(() => tween!.onUpdate?.()).not.toThrow();
  });

  it("reuses the cone wave animation", () => {
    const scene = pvfxScene();
    showSpellConeFx(asScene(scene), 0, 0, 0, 190, 90, "frost");
    showSpellConeFx(asScene(scene), 0, 0, 0, 190, 90, "frost");

    const created = scene.anims.create.mock.calls.filter(
      (call) => call[0].key === "pvfx_frost_nova_cone_wave",
    );
    expect(created).toHaveLength(1);
  });

  it("uses zero when the shatter duration cannot be read", () => {
    const scene = pvfxScene();
    scene.anims.get = () => undefined;

    showSpellConeFx(asScene(scene), 0, 0, 0, 190, 90, "frost");

    expect(scene.made("sprite").length).toBeGreaterThan(0);
  });
});
