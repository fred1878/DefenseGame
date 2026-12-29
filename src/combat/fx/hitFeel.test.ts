import { describe, expect, it } from "vitest";
import { damageNumbersConfig } from "../../config/damageNumbers";
import { allyWeaponHit, playerWeaponHit } from "../rules/DamageSystem";
import {
  WEAK_SPOT_FILL,
  createDamageNumberState,
  damageNumberAppearance,
  damageNumberPose,
  spawnOrAggregateDamageNumber,
} from "./damageNumbers";
import {
  Cooldown,
  HIT_FEEL,
  classifyImpact,
  flinchDirection,
  flinchWeight,
  isDirectDamage,
  shakeOffset,
} from "./hitFeel";

describe("hit feedback classification", () => {
  const melee = playerWeaponHit(10, "impact", "melee");

  it("flinches on a normal hit without stopping or shaking", () => {
    expect(classifyImpact(10, 100, melee, false)).toEqual({
      flinch: true,
      strong: false,
      hitStopMs: 0,
      shake: false,
    });
  });

  it("stops briefly on big hits and crits, and shakes only on crits", () => {
    expect(classifyImpact(60, 100, melee, false)).toMatchObject({
      strong: true,
      hitStopMs: HIT_FEEL.bigHitStopMs,
      shake: false,
    });
    expect(classifyImpact(10, 100, melee, true)).toMatchObject({
      hitStopMs: HIT_FEEL.critHitStopMs,
      shake: true,
    });
    expect(classifyImpact(80, 100, melee, true)).toMatchObject({
      hitStopMs: HIT_FEEL.bigCritHitStopMs,
      shake: true,
    });
    expect(classifyImpact(10, 0, melee, false).hitStopMs).toBe(0);
  });

  it("ignores periodic, empty and enemy hits; allies only cause a flinch", () => {
    const none = { flinch: false, strong: false, hitStopMs: 0, shake: false };
    expect(classifyImpact(0, 100, melee, true)).toEqual(none);
    for (const delivery of [
      "dot",
      "lingerTick",
      "channelTick",
      "channelAoeTick",
    ] as const) {
      expect(isDirectDamage({ delivery })).toBe(false);
      expect(classifyImpact(90, 100, { ...melee, delivery }, true)).toEqual(
        none,
      );
    }
    expect(
      classifyImpact(90, 100, { ...melee, origin: "enemy" }, true),
    ).toEqual(none);
    for (const origin of ["ally", "structure"] as const) {
      expect(
        classifyImpact(
          90,
          100,
          { ...allyWeaponHit(90, "impact", "melee"), origin },
          true,
        ),
      ).toEqual({ flinch: true, strong: true, hitStopMs: 0, shake: false });
    }
  });

  it("throttles without extending the cooldown on rejected hits", () => {
    const gate = new Cooldown(700);
    expect(gate.take(0)).toBe(true);
    expect(gate.take(100)).toBe(false);
    expect(gate.take(699)).toBe(false);
    expect(gate.take(700)).toBe(true);
    expect(gate.take(701)).toBe(false);
    expect(gate.take(1400)).toBe(true);
  });

  it("pushes flinch away from the attacker and eases back", () => {
    expect(flinchDirection({ x: 0, y: 0 }, { x: 3, y: 4 })).toEqual({
      x: 0.6,
      y: 0.8,
    });
    expect(flinchDirection({ x: 2, y: 2 }, { x: 2, y: 2 })).toEqual({
      x: 0,
      y: -1,
    });
    expect(flinchWeight(-10)).toBe(1);
    expect(flinchWeight(0)).toBe(1);
    expect(flinchWeight(HIT_FEEL.flinchMs / 2)).toBe(0.25);
    expect(flinchWeight(HIT_FEEL.flinchMs)).toBe(0);
  });

  it("keeps screen shake small and ends it", () => {
    expect(shakeOffset(-1)).toEqual({ x: 0, y: 0 });
    expect(shakeOffset(0)).toEqual({ x: 3, y: -2 });
    for (let t = 0; t < HIT_FEEL.shakeMs; t += 5) {
      const s = shakeOffset(t);
      expect(Math.abs(s.x)).toBeLessThanOrEqual(3);
      expect(Math.abs(s.y)).toBeLessThanOrEqual(2);
    }
    expect(shakeOffset(HIT_FEEL.shakeMs)).toEqual({ x: 0, y: 0 });
  });
});

describe("damage number emphasis", () => {
  it("chooses distinct crit and weak-spot styles and preserves incoming red", () => {
    const cfg = structuredClone(damageNumbersConfig());
    Object.assign(cfg, { critFill: "#123456", incomingFill: "#654321" });
    Object.assign(cfg.styles.fire, {
      fill: "#abcdef",
      fontSize: 10,
      critFontSize: 20,
    });
    expect(damageNumberAppearance("fire", false, false, false, cfg)).toEqual({
      variant: "normal",
      fontSize: 10,
      fill: "#abcdef",
    });
    expect(damageNumberAppearance("fire", true, false, true, cfg)).toEqual({
      variant: "crit",
      fontSize: 20,
      fill: "#123456",
    });
    expect(damageNumberAppearance("fire", false, false, true, cfg)).toEqual({
      variant: "weak",
      fontSize: 15,
      fill: WEAK_SPOT_FILL,
    });
    expect(damageNumberAppearance("fire", false, true, true, cfg)).toEqual({
      variant: "incoming",
      fontSize: 10,
      fill: "#654321",
    });
    expect(damageNumberAppearance("fire", true, true, false, cfg)).toEqual({
      variant: "incoming",
      fontSize: 20,
      fill: "#654321",
    });
    expect(
      damageNumberAppearance("heal", false, false, true, cfg).variant,
    ).toBe("normal");
    expect(
      damageNumberAppearance("blocked", false, false, true, cfg).variant,
    ).toBe("normal");
    expect(damageNumberAppearance("fire", false).variant).toBe("normal");
  });

  it("keeps weak-spot numbers separate and pops crits and weak spots", () => {
    const cfg = structuredClone(damageNumbersConfig());
    Object.assign(cfg.styles.physical.motion, {
      popScale: 1.2,
      critPopScale: 1.8,
      popMs: 100,
    });
    const base = {
      targetId: "e",
      x: 0,
      y: 0,
      amount: 5,
      kind: "physical",
    } as const;
    let state = createDamageNumberState();
    const ids: number[] = [];
    for (const extra of [
      {},
      { weak: true },
      { weak: true },
      { isCrit: true },
    ]) {
      const r = spawnOrAggregateDamageNumber(
        state,
        { ...base, ...extra },
        0,
        cfg,
      );
      state = r.state;
      ids.push(r.id);
    }
    expect(ids[1]).not.toBe(ids[0]);
    expect(ids[2]).toBe(ids[1]);
    expect(new Set(ids).size).toBe(3);
    const [normal, weak, crit] = state.active;
    expect(weak!.amount).toBe(10);
    expect(damageNumberPose(normal!, 0, cfg).scale).toBeCloseTo(1.2);
    expect(damageNumberPose(weak!, 0, cfg).scale).toBeCloseTo(1.5);
    expect(damageNumberPose(crit!, 0, cfg).scale).toBeCloseTo(1.8);
    expect(damageNumberPose(crit!, 100, cfg).scale).toBeGreaterThan(1);
    expect(damageNumberPose(crit!, 180, cfg).scale).toBe(1);
    expect(damageNumberPose(crit!, 0, cfg, true).scale).toBe(1);
    expect(damageNumberPose(weak!, 0, cfg, true).scale).toBe(1);
    expect(damageNumberPose(normal!, 0, cfg, true).scale).toBeCloseTo(1.2);

    for (const change of [
      { incoming: true },
      { kind: "heal" as const },
      { kind: "blocked" as const },
    ]) {
      expect(
        damageNumberPose({ ...weak!, ...change }, 0, cfg).scale,
      ).toBeCloseTo(
        change.kind ? cfg.styles[change.kind].motion.popScale : 1.2,
      );
    }
    cfg.styles.physical.motion.popMs = 0;
    expect(damageNumberPose(crit!, 0, cfg).scale).toBe(1);
  });
});
