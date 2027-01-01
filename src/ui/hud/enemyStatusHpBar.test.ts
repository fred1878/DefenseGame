import { describe, expect, it, vi } from "vitest";
import { EnemySpellStatusMap } from "../../combat/rules/enemySpellStatus";
import type { DamageType } from "../../combat/rules/damageTypes";
import type {
  EnemyHpStatus,
  EnemyStatusHpConfig,
} from "../../config/enemyStatusHpColors";
import { useTuning } from "../../test/tuningFixture";
import { BAR_RED } from "./darkAgesBar";
import {
  prepareEnemyNameplateForRespawn,
  updateEnemyNameplate,
  type EnemyNameplate,
} from "./enemyNameplate";
import { enemyStatusHpBarColors } from "./enemyStatusHpBar";

useTuning("gameplay", { combat: { dotTickMs: 250 } });

const order: EnemyHpStatus[] = [
  "stunned",
  "rooted",
  "slowed",
  "cursed",
  "burn",
  "shadow",
  "frost",
  "bleed",
  "brittle",
];

const colors = Object.fromEntries(
  order.map((status, i) => [status, { fill: 0x100 + i, lit: 0x200 + i }]),
) as Record<EnemyHpStatus, { fill: number; lit: number }>;

const fixture: EnemyStatusHpConfig = {
  priority: order.map((status) => ({ status, color: colors[status] })),
  dotStatus: {
    fire: "burn",
    shadow: "shadow",
    frost: "frost",
    impact: "bleed",
    slashing: "bleed",
    piercing: "bleed",
    bludgeoning: "bleed",
    lightning: null,
    water: null,
    arcane: null,
  },
};

const raw = { raw: true };
const apply: Record<
  EnemyHpStatus,
  (m: EnemySpellStatusMap, ms: number) => void
> = {
  stunned: (m, ms) => m.applyStun("e1", ms, raw),
  rooted: (m, ms) => m.applyRoot("e1", ms, raw),
  slowed: (m, ms) => m.applySlow("e1", 0.4, ms, raw),
  cursed: (m, ms) => m.applyCurse("e1", 20, ms),
  burn: (m, ms) => m.applyDot("e1", 1, ms, "fire", "burn"),
  shadow: (m, ms) => m.applyDot("e1", 1, ms, "shadow", "shadow"),
  frost: (m, ms) => m.applyDot("e1", 1, ms, "frost", "frost"),
  bleed: (m, ms) => m.applyBleed("e1", 1, ms),
  brittle: (m, ms) => m.applyBrittle("e1", 20, ms),
};

const enemy = () => ({ id: "e1", terrainSlowPct: 0 });

describe("enemy status HP bar colours", () => {
  it.each(order)(
    "shows %s and returns to the default when it expires",
    (status) => {
      const m = new EnemySpellStatusMap();
      const e = enemy();
      expect(enemyStatusHpBarColors(m, e, fixture)).toBe(BAR_RED);
      apply[status](m, 1000);
      expect(enemyStatusHpBarColors(m, e, fixture)).toBe(colors[status]);
      expect(
        enemyStatusHpBarColors(m, { id: "other", terrainSlowPct: 0 }, fixture),
      ).toBe(BAR_RED);
      m.tick(1000, () => {});
      expect(enemyStatusHpBarColors(m, e, fixture)).toBe(BAR_RED);
    },
  );

  it("steps down the configured priority as each status ends", () => {
    const m = new EnemySpellStatusMap();
    const e = enemy();
    order.forEach((status, i) => {
      apply[status](m, (i + 1) * 100);
    });
    order.forEach((status) => {
      expect(enemyStatusHpBarColors(m, e, fixture)).toBe(colors[status]);
      m.tick(100, () => {});
    });
    expect(enemyStatusHpBarColors(m, e, fixture)).toBe(BAR_RED);
  });

  it("follows a different configured priority", () => {
    const m = new EnemySpellStatusMap();
    apply.burn(m, 1000);
    apply.shadow(m, 1000);
    apply.bleed(m, 1000);
    const reversed = { ...fixture, priority: [...fixture.priority].reverse() };
    expect(enemyStatusHpBarColors(m, enemy(), fixture)).toBe(colors.burn);
    expect(enemyStatusHpBarColors(m, enemy(), reversed)).toBe(colors.bleed);
    const onlyDots = {
      ...fixture,
      priority: fixture.priority.filter(
        (p) => p.status === "shadow" || p.status === "burn",
      ),
    };
    expect(enemyStatusHpBarColors(m, enemy(), onlyDots)).toBe(colors.burn);
  });

  it("colours physical damage over time and terrain slows", () => {
    const m = new EnemySpellStatusMap();
    const e = enemy();
    e.terrainSlowPct = 30;
    expect(enemyStatusHpBarColors(m, e, fixture)).toBe(colors.slowed);
    m.applyDot("e1", 1, 1000, "slashing" as DamageType);
    expect(enemyStatusHpBarColors(m, e, fixture)).toBe(colors.slowed);
    e.terrainSlowPct = 0;
    expect(enemyStatusHpBarColors(m, e, fixture)).toBe(colors.bleed);
  });

  it("keeps the default for uncoloured or ineffective statuses", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 1, 1000, "arcane");
    m.applySlow("e1", 0, 1000, raw);
    expect(enemyStatusHpBarColors(m, enemy(), fixture)).toBe(BAR_RED);
  });

  it("ignores damage over time that has stopped ticking", () => {
    const m = new EnemySpellStatusMap();
    m.applyDot("e1", 1, 1000, "fire", "a");
    m.applyDot("e1", 1, 1000, "shadow", "b");
    m.applyDot("e1", 1, 1000, "frost", "c");
    const dots = m.get("e1")!.dots;
    dots.get("a")!.remainingMs = 0;
    dots.get("b")!.dps = 0;
    expect(enemyStatusHpBarColors(m, enemy(), fixture)).toBe(colors.frost);
  });

  it("uses the loaded presentation config by default", () => {
    const m = new EnemySpellStatusMap();
    expect(enemyStatusHpBarColors(m, enemy())).toBe(BAR_RED);
    m.applyCurse("e1", 20, 1000);
    expect(enemyStatusHpBarColors(m, enemy())).not.toBe(BAR_RED);
    m.clear("e1");
    expect(enemyStatusHpBarColors(m, enemy())).toBe(BAR_RED);
  });
});

describe("status colours on the enemy nameplate", () => {
  function plate(): EnemyNameplate {
    const chain = () => {
      const o: Record<string, unknown> = {};
      for (const k of [
        "setAlpha",
        "setVisible",
        "setPosition",
        "setText",
        "clear",
        "fillStyle",
        "fillRect",
        "lineStyle",
        "strokeRect",
      ]) {
        o[k] = vi.fn(() => o);
      }
      return o;
    };
    return {
      container: chain() as unknown as EnemyNameplate["container"],
      nameText: chain() as unknown as EnemyNameplate["nameText"],
      hpText: chain() as unknown as EnemyNameplate["hpText"],
      barGfx: chain() as unknown as EnemyNameplate["barGfx"],
      barW: 60,
      barH: 12,
      barY: 2,
      dying: false,
      lastRatio: -1,
      lastColors: BAR_RED,
      lastHpLabel: "",
    };
  }

  it("redraws only when the visible colour or HP changes, keeping its scale", () => {
    const p = plate();
    const m = new EnemySpellStatusMap();
    const e = enemy();
    const target = {
      id: "e1",
      hp: 10,
      maxHp: 10,
      alive: true,
      team: "enemy" as const,
    };
    const sync = () =>
      updateEnemyNameplate(
        p,
        0,
        0,
        48,
        target,
        1,
        enemyStatusHpBarColors(m, e, fixture),
      );
    const clear = vi.mocked(p.barGfx.clear);
    const fill = vi.mocked(p.barGfx.fillStyle);

    sync();
    expect(clear).toHaveBeenCalledTimes(1);
    expect(fill).toHaveBeenCalledWith(BAR_RED.fill, 1);

    apply.burn(m, 2000);
    sync();
    sync();
    expect(clear).toHaveBeenCalledTimes(2);
    expect(fill).toHaveBeenLastCalledWith(colors.burn.lit, 1);

    // A lower-priority status does not change what is shown.
    apply.bleed(m, 3000);
    sync();
    expect(clear).toHaveBeenCalledTimes(2);

    target.hp = 5;
    sync();
    expect(clear).toHaveBeenCalledTimes(3);
    expect(p.lastColors).toBe(colors.burn);

    m.tick(2000, () => {});
    sync();
    expect(clear).toHaveBeenCalledTimes(4);
    expect(p.lastColors).toBe(colors.bleed);

    m.clear("e1");
    sync();
    expect(clear).toHaveBeenCalledTimes(5);
    expect(fill).toHaveBeenLastCalledWith(BAR_RED.lit, 1);

    // A pooled plate respawns with the default colour.
    apply.cursed(m, 1000);
    sync();
    const scene = {
      tweens: { killTweensOf: vi.fn() },
    } as unknown as Phaser.Scene;
    prepareEnemyNameplateForRespawn(p, scene);
    updateEnemyNameplate(p, 0, 0, 48, target);
    expect(p.lastColors).toBe(BAR_RED);
    expect(fill).toHaveBeenLastCalledWith(BAR_RED.lit, 1);
  });
});
