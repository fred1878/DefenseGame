import { describe, expect, it, vi } from "vitest";
import type Phaser from "phaser";
import { applyGearLoadout } from "../../gear/gearRuntime";
import { createEmptyGear } from "../../gear/saveGear";
import { gearFixture } from "../../test/gearFixture";
import type { SpellDefinition } from "../../content/spells";
import type { Damageable } from "./DamageSystem";
import { EnemySpellStatusMap } from "./enemySpellStatus";
import { setDotDamageMult } from "./dotDamage";
import { spawnGroundZone, tickSpellGroundZones } from "./spellGroundZone";
import type { EnemyHitTarget } from "./spellMechanics";

function mockScene(): Phaser.Scene {
  return {
    registry: { get: () => 1 },
  } as unknown as Phaser.Scene;
}

function channeledGroundDef(baseDamage: number): SpellDefinition {
  return {
    id: "blizzard",
    name: "Blizzard",
    shortLabel: "Bliz",
    mechanicType: "channeled",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 1100,
    channelMs: 1500,
    channelTickMs: 250,
    baseDamage,
    blastRadiusWu: 80,
    iconFile: "blizzard.png",
    targetMode: "ground",
    damageType: "frost",
  };
}

describe("spellGroundZone channeled damage", () => {
  it("deals baseDamage × mult over the channel (remainder on final tick)", () => {
    const def = channeledGroundDef(43);
    const mult = 1;
    const now = 0;
    const zone = spawnGroundZone(mockScene(), def, 0, 0, mult, now, {
      durationMs: def.channelMs,
    });
    const damageable: Damageable = {
      id: "e1",
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "enemy",
    };
    const enemy: EnemyHitTarget & { damageable: Damageable; id: string } = {
      id: "e1",
      x: 0,
      y: 0,
      radius: 16,
      damageable,
    };
    let totalDamage = 0;
    damageable.onDamaged = (amount) => {
      totalDamage += amount;
    };
    const status = new EnemySpellStatusMap();
    const tickEvery = zone.tickEveryMs;
    for (let i = 0; i < 6; i++) {
      tickSpellGroundZones(
        mockScene(),
        [zone],
        now + (i + 1) * tickEvery,
        tickEvery,
        [enemy],
        status,
      );
    }
    expect(totalDamage).toBe(43);
    expect(zone.channelTicksDone).toBe(6);
  });

  it("takes the gear type bonus once per baked channel tick", () => {
    applyGearLoadout(createEmptyGear(), gearFixture(), {
      modifiers: [{ stat: "elementDamagePct", element: "frost", value: 50 }],
      procs: [],
    });
    const def = channeledGroundDef(60);
    const zone = spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
      durationMs: def.channelMs,
    });
    expect(zone.tickDamage).toBe(10);
    const damageable: Damageable = {
      id: "e1",
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "enemy",
    };
    const amounts: number[] = [];
    damageable.onDamaged = (a) => amounts.push(a);
    const enemy = {
      id: "e1",
      x: 0,
      y: 0,
      radius: 16,
      damageable,
    } as EnemyHitTarget & { damageable: Damageable; id: string };
    for (let i = 0; i < 6; i++) {
      tickSpellGroundZones(
        mockScene(),
        [zone],
        (i + 1) * zone.tickEveryMs,
        zone.tickEveryMs,
        [enemy],
        new EnemySpellStatusMap(),
      );
    }
    expect(amounts).toEqual([15, 15, 15, 15, 15, 15]);
    applyGearLoadout(createEmptyGear());
  });

  it("linger zones use dot dps, not channel baseDamage split", () => {
    const def: SpellDefinition = {
      ...channeledGroundDef(12),
      lingerMs: 2000,
      lingerTickMs: 500,
      onHit: { dotDps: 4, dotMs: 2000 },
    };
    const zone = spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
      durationMs: def.lingerMs!,
      lingerDot: true,
    });
    expect(zone.tickDamage).toBe(0);
    expect(zone.lingerDotDps).toBe(4);
    expect(zone.channelMaxTicks).toBeUndefined();
  });

  it("applies burstDamage once on first tick pass", () => {
    const def = {
      ...channeledGroundDef(0),
      burstDamage: 20,
    };
    const damageable: Damageable = {
      id: "e1",
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "enemy",
    };
    const amounts: number[] = [];
    damageable.onDamaged = (a) => amounts.push(a);
    const enemy: EnemyHitTarget & { damageable: Damageable; id: string } = {
      id: "e1",
      x: 0,
      y: 0,
      radius: 16,
      damageable,
    };
    const zone = spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
      durationMs: def.channelMs,
      includeBurst: true,
    });
    tickSpellGroundZones(
      mockScene(),
      [zone],
      zone.tickEveryMs,
      zone.tickEveryMs,
      [enemy],
      new EnemySpellStatusMap(),
    );
    expect(zone.didBurst).toBe(true);
    expect(amounts).toEqual([20]);
  });

  it("delivers the burst as a blast and later ticks as linger ticks", () => {
    const def = { ...channeledGroundDef(40), burstDamage: 20 };
    const damageable: Damageable = {
      id: "e1",
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "enemy",
    };
    const deliveries: string[] = [];
    damageable.onDamaged = (_amount, hit) => deliveries.push(hit.delivery);
    const enemy: EnemyHitTarget & { damageable: Damageable; id: string } = {
      id: "e1",
      x: 0,
      y: 0,
      radius: 16,
      damageable,
    };
    const zone = spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
      durationMs: def.channelMs,
      includeBurst: true,
    });
    // One pass: the zone bursts once and then lands its first channel tick.
    tickSpellGroundZones(
      mockScene(),
      [zone],
      zone.tickEveryMs,
      zone.tickEveryMs,
      [enemy],
      new EnemySpellStatusMap(),
    );
    expect(deliveries[0]).toBe("blast");
    expect(deliveries.slice(1).every((d) => d === "lingerTick")).toBe(true);
    expect(deliveries.length).toBeGreaterThan(1);
  });

  it("throws when a zone is spawned without a blast radius", () => {
    const def = { ...channeledGroundDef(10) };
    delete (def as { blastRadiusWu?: number }).blastRadiusWu;
    expect(() => spawnGroundZone(mockScene(), def, 0, 0, 1, 0)).toThrow(
      /blastRadiusWu/,
    );
  });

  it("defaults duration and tick rate for linger zones", () => {
    const def = channeledGroundDef(10);
    delete (def as { channelMs?: number }).channelMs;
    delete (def as { lingerTickMs?: number }).lingerTickMs;
    def.onHit = { dotDps: 2, dotMs: 1000 };
    const zone = spawnGroundZone(mockScene(), def, 5, 6, 1, 100, {
      lingerDot: true,
    } as { durationMs: number; lingerDot: boolean });
    expect(zone.expiresAt).toBe(100 + 2500);
    expect(zone.tickEveryMs).toBe(250);
    expect(zone.damageType).toBe("frost");
    expect(zone.tickDamage).toBe(0);
  });

  it("throws when a damaging spell has no damageType", () => {
    const def = channeledGroundDef(10);
    delete (def as { damageType?: string }).damageType;
    expect(() => spawnGroundZone(mockScene(), def, 0, 0, 1, 0)).toThrow(
      /damageType/,
    );
  });

  it("skips burst and ticks on dead targets and expires finished zones", () => {
    const def = {
      ...channeledGroundDef(8),
      burstDamage: 12,
      onHit: { stunMs: 100 },
    };
    const dead: Damageable = {
      id: "d",
      hp: 0,
      maxHp: 10,
      alive: false,
      team: "enemy",
    };
    const live: Damageable = {
      id: "l",
      hp: 40,
      maxHp: 40,
      alive: true,
      team: "enemy",
    };
    const zones = tickSpellGroundZones(
      mockScene(),
      [
        spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
          durationMs: 200,
          includeBurst: true,
        }),
      ],
      500,
      250,
      [
        { id: "d", x: 0, y: 0, radius: 16, damageable: dead },
        { id: "l", x: 0, y: 0, radius: 16, damageable: live },
      ],
      new EnemySpellStatusMap(),
    );
    expect(live.hp).toBeLessThan(40);
    expect(zones).toEqual([]);
  });

  it("skips a body a solid structure covers from the zone center", () => {
    const def = channeledGroundDef(8);
    const open: Damageable = {
      id: "open",
      hp: 40,
      maxHp: 40,
      alive: true,
      team: "enemy",
    };
    const covered: Damageable = {
      id: "covered",
      hp: 40,
      maxHp: 40,
      alive: true,
      team: "enemy",
    };
    tickSpellGroundZones(
      mockScene(),
      [
        spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
          durationMs: 200,
          includeBurst: true,
        }),
      ],
      500,
      250,
      [
        { id: "open", x: 0, y: 0, radius: 16, damageable: open },
        { id: "covered", x: 10, y: 0, radius: 16, damageable: covered },
      ],
      new EnemySpellStatusMap(),
      (_x0, _y0, x1) => x1 === 10,
    );
    expect(open.hp).toBeLessThan(40);
    expect(covered.hp).toBe(40);
  });

  it("skips dealing damage when a linger tick would be zero", () => {
    const def: SpellDefinition = {
      ...channeledGroundDef(0),
      onHit: { dotDps: 0, dotMs: 1000 },
    };
    const zone = spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
      durationMs: 1000,
      lingerDot: true,
    });
    const damageable: Damageable = {
      id: "e1",
      hp: 20,
      maxHp: 20,
      alive: true,
      team: "enemy",
    };
    tickSpellGroundZones(
      mockScene(),
      [zone],
      500,
      500,
      [{ id: "e1", x: 0, y: 0, radius: 16, damageable }],
      new EnemySpellStatusMap(),
    );
    expect(damageable.hp).toBe(20);
  });

  it("invokes destroyLingerFx when a linger zone expires", () => {
    const def: SpellDefinition = {
      ...channeledGroundDef(0),
      lingerMs: 500,
      onHit: { dotDps: 4, dotMs: 500 },
    };
    const destroy = vi.fn();
    const zone = spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
      durationMs: 500,
      lingerDot: true,
    });
    zone.destroyLingerFx = destroy;
    tickSpellGroundZones(
      mockScene(),
      [zone],
      600,
      0,
      [],
      new EnemySpellStatusMap(),
    );
    expect(destroy).toHaveBeenCalledOnce();
  });

  it("ticks linger DoT without counting channel remainder ticks", () => {
    const def: SpellDefinition = {
      ...channeledGroundDef(0),
      lingerMs: 1000,
      lingerTickMs: 250,
      onHit: { dotDps: 8, dotMs: 1000 },
    };
    const damageable: Damageable = {
      id: "e1",
      hp: 500,
      maxHp: 500,
      alive: true,
      team: "enemy",
    };
    const amounts: number[] = [];
    damageable.onDamaged = (a) => amounts.push(a);
    const enemy: EnemyHitTarget & { damageable: Damageable; id: string } = {
      id: "e1",
      x: 0,
      y: 0,
      radius: 16,
      damageable,
    };
    const zone = spawnGroundZone(mockScene(), def, 0, 0, 1, 0, {
      durationMs: def.lingerMs!,
      lingerDot: true,
    });
    tickSpellGroundZones(
      mockScene(),
      [zone],
      250,
      250,
      [enemy],
      new EnemySpellStatusMap(),
    );
    expect(amounts[0]).toBeCloseTo(2);
    expect(zone.channelTicksDone).toBeUndefined();
  });

  it("scales the linger burn by the cast multiplier and Kindling", () => {
    setDotDamageMult(1.5);
    try {
      const def: SpellDefinition = {
        ...channeledGroundDef(0),
        lingerMs: 1000,
        lingerTickMs: 250,
        onHit: { dotDps: 8, dotMs: 1000 },
      };
      const damageable: Damageable = {
        id: "e1",
        hp: 500,
        maxHp: 500,
        alive: true,
        team: "enemy",
      };
      const amounts: number[] = [];
      damageable.onDamaged = (a) => amounts.push(a);
      const enemy: EnemyHitTarget & { damageable: Damageable; id: string } = {
        id: "e1",
        x: 0,
        y: 0,
        radius: 16,
        damageable,
      };
      const zone = spawnGroundZone(mockScene(), def, 0, 0, 2, 0, {
        durationMs: def.lingerMs!,
        lingerDot: true,
      });
      tickSpellGroundZones(
        mockScene(),
        [zone],
        250,
        250,
        [enemy],
        new EnemySpellStatusMap(),
      );
      // 8 dps × 2 cast × 1.5 Kindling × 0.25 s.
      expect(amounts[0]).toBeCloseTo(6);
    } finally {
      setDotDamageMult(1);
    }
  });
});
