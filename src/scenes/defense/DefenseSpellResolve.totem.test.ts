import { afterAll, describe, expect, it, vi } from "vitest";
import { SPRITE_DISPLAY } from "../../content/assets";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import { defenseHalfHeight } from "../../config";
import {
  type DefenseTotem,
  spawnDefenseTotem,
  tickDefenseTotems,
  totemSideOffsetPx,
} from "./DefenseSpellResolve";

/** Totem width in px (matches the module's 44 WU display size). */
const TOTEM_W = 44;

/** The totem row this file owns: lifetime, fire cadence, reach and bolt damage. */
const TOTEM_MS = 6000;
const TOTEM_FIRE_INTERVAL_MS = 650;
const TOTEM_RANGE_WU = 200;
const TOTEM_BOLT_DAMAGE = 6;

function waterTotem(): SpellDefinition {
  return {
    id: "water_totem",
    name: "Water Totem",
    shortLabel: "Totem",
    mechanicType: "totem",
    castableInDefense: true,
    implementationPhase: 2,
    cooldownMs: 9000,
    channelMs: 0,
    castMs: 0,
    baseDamage: TOTEM_BOLT_DAMAGE,
    damageType: "water",
    projectileTextureKey: "fx_spell_water_bolt",
    projectileSpeedWu: 700,
    projectileMaxTravelWu: 250,
    knockbackWu: 0,
    totemDurationMs: TOTEM_MS,
    totemFireIntervalMs: TOTEM_FIRE_INTERVAL_MS,
    totemRangeWu: TOTEM_RANGE_WU,
    iconFile: "water_totem.png",
  };
}

const CATALOG_BEFORE = getSpellCatalog();
setSpellCatalog([waterTotem()]);
// Shared workers keep modules: put the catalog back for the next file.
afterAll(() => setSpellCatalog(CATALOG_BEFORE));

type FakeEnemy = { id: string; x: number; y: number; alive: boolean };

function totemHost(enemies: FakeEnemy[], clock: { now: number }) {
  const scene = fakeScene();
  const host = {
    scene: asScene(scene),
    player: { sprite: { x: 40, y: 60 } },
    enemyTargets: () =>
      enemies.map((e) => ({
        id: e.id,
        x: e.x,
        y: e.y,
        radius: 8,
        damageable: { alive: e.alive },
      })),
    projectiles: [],
    totems: [] as DefenseTotem[],
    nextProjectileId: () => "1",
    wu: (n: number) => n,
    timeNow: () => clock.now,
    maskWorldObject: vi.fn(),
  } as unknown as DefenseSpellDirectorHost;
  return { host, scene };
}

describe("water totem", () => {
  it("places a totem on the caster's left side and records its window", () => {
    const clock = { now: 500 };
    const { host, scene } = totemHost([], clock);
    const def = waterTotem();

    // Facing east (0 rad): the caster's left is up the screen, so -y.
    spawnDefenseTotem(host, def, 2, 0);

    expect(host.totems).toHaveLength(1);
    const sprite = scene.made("image")[0]!;
    const offset = totemSideOffsetPx(host, TOTEM_W);
    expect(sprite.args[0]).toBe(40);
    expect(sprite.args[1]).toBe(60 - offset);
    // Clear of the player sprite on both sides of the gap.
    expect(offset).toBeGreaterThan(SPRITE_DISPLAY.player / 2 + TOTEM_W / 2);
    expect(sprite.args[2]).toBe("fx_spell_water_totem");
    expect(host.totems[0]).toMatchObject({
      spellId: "water_totem",
      mult: 2,
      expiresAt: 500 + TOTEM_MS,
    });
  });

  it("keeps the left-side placement for other facings", () => {
    const clock = { now: 0 };
    const { host, scene } = totemHost([], clock);
    spawnDefenseTotem(host, waterTotem(), 1, Math.PI / 2);

    const sprite = scene.made("image")[0]!;
    // Facing down the screen (south): the caster's left is east, so +x.
    expect(sprite.args[0]).toBeCloseTo(40 + totemSideOffsetPx(host, TOTEM_W));
    expect(sprite.args[1]).toBeCloseTo(60);
  });

  it("keeps clear of the caster at the field edge", () => {
    const clock = { now: 0 };
    const { host, scene } = totemHost([], clock);
    // Standing at the north edge, facing east: the left spot clamps back onto
    // the player, so the totem takes the other side instead.
    host.player.sprite.y = -defenseHalfHeight() + 5;
    spawnDefenseTotem(host, waterTotem(), 1, 0);

    const sprite = scene.made("image")[0]!;
    expect(sprite.args[1]).toBeCloseTo(
      host.player.sprite.y + totemSideOffsetPx(host, TOTEM_W),
    );
  });

  it("pulses when it fires", () => {
    const clock = { now: 0 };
    const { host, scene } = totemHost(
      [{ id: "near", x: 180, y: 60, alive: true }],
      clock,
    );
    spawnDefenseTotem(host, waterTotem(), 1, 0);
    const totem = host.totems[0]!;
    const restScale = totem.baseScale;

    tickDefenseTotems(host);

    expect(scene.tweens.add).toHaveBeenCalledTimes(1);
    const pulse = scene.tweenConfigs[0]!;
    expect(pulse.targets).toBe(totem.sprite);
    expect(pulse.scaleX).toBeGreaterThan(restScale);
    expect(pulse.yoyo).toBe(true);
    expect(pulse.onComplete).toBeTypeOf("function");
    (pulse.onComplete as () => void)();
    expect((totem.sprite as unknown as { scaleX: number }).scaleX).toBe(
      restScale,
    );
  });

  it("fires at the nearest enemy in range on its interval, not every frame", () => {
    const clock = { now: 0 };
    const { host } = totemHost(
      [
        { id: "near", x: 180, y: 60, alive: true },
        { id: "far", x: 900, y: 60, alive: true },
        { id: "dead", x: 50, y: 60, alive: false },
      ],
      clock,
    );
    spawnDefenseTotem(host, waterTotem(), 2, 0);

    tickDefenseTotems(host);
    expect(host.projectiles).toHaveLength(1);
    const bolt = host.projectiles[0]!;
    expect(bolt.damage).toBe(TOTEM_BOLT_DAMAGE * 2);
    expect(bolt.spellBehavior).toBe("pierce");
    const body = bolt.sprite.body as Phaser.Physics.Arcade.Body;
    // The totem sits off the caster, so the bolt leaves along the aim line.
    const totem = host.totems[0]!.sprite;
    const aim = Math.atan2(60 - totem.y, 180 - totem.x);
    expect(body.velocity.x).toBeGreaterThan(0);
    expect(Math.atan2(body.velocity.y, body.velocity.x)).toBeCloseTo(aim, 5);

    tickDefenseTotems(host);
    expect(host.projectiles).toHaveLength(1);

    clock.now += TOTEM_FIRE_INTERVAL_MS;
    tickDefenseTotems(host);
    expect(host.projectiles).toHaveLength(2);
  });

  it("holds its fire when nothing living is in range", () => {
    const clock = { now: 0 };
    const { host } = totemHost(
      [{ id: "far", x: 900, y: 60, alive: true }],
      clock,
    );
    spawnDefenseTotem(host, waterTotem(), 1, 0);

    tickDefenseTotems(host);

    expect(host.projectiles).toHaveLength(0);
    expect(host.totems).toHaveLength(1);
  });

  it("despawns when its duration runs out", () => {
    const clock = { now: 0 };
    const { host, scene } = totemHost([], clock);
    spawnDefenseTotem(host, waterTotem(), 1, 0);

    clock.now = TOTEM_MS - 1;
    tickDefenseTotems(host);
    expect(host.totems).toHaveLength(1);

    clock.now = TOTEM_MS;
    tickDefenseTotems(host);
    expect(host.totems).toHaveLength(0);
    expect(scene.made("image")[0]!.destroyed).toBe(true);
    // Any fire pulse still running stops with the sprite.
    expect(scene.tweens.killTweensOf).toHaveBeenCalledWith(
      scene.made("image")[0],
    );
  });
});
