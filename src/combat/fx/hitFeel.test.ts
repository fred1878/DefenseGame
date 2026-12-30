import { describe, expect, it } from "vitest";
import { damageNumbersConfig } from "../../config/damageNumbers";
import {
  allyWeaponHit,
  playerProcHit,
  playerSpellHit,
  playerTalentHit,
  playerWeaponHit,
  type DamageHit,
} from "../rules/DamageSystem";
import {
  CRIT_STROKE,
  WEAK_SPOT_FILL,
  WEAK_SPOT_STROKE,
  createDamageNumberState,
  damageNumberAppearance,
  damageNumberPose,
  spawnOrAggregateDamageNumber,
} from "./damageNumbers";
import {
  HIT_FEEL,
  classifyImpact,
  flinchDirection,
  flinchWeight,
  isDirectDamage,
} from "./hitFeel";

describe("hit feedback classification", () => {
  const melee = playerWeaponHit(10, "impact", "melee");

  it("flinches on a normal hit without stopping", () => {
    expect(classifyImpact(10, 100, melee, false)).toEqual({
      flinch: true,
      strong: false,
      hitStop: false,
    });
  });

  it("stops only on the player's own melee weapon crits", () => {
    expect(classifyImpact(60, 100, melee, false)).toEqual({
      flinch: true,
      strong: true,
      hitStop: false,
    });
    expect(classifyImpact(10, 100, melee, true)).toEqual({
      flinch: true,
      strong: true,
      hitStop: true,
    });
    expect(classifyImpact(10, 0, melee, false).strong).toBe(false);
    const excluded: DamageHit[] = [
      playerWeaponHit(10, "impact", "projectile"),
      playerSpellHit(10, "fire", "melee"),
      playerSpellHit(10, "fire", "instant"),
      playerSpellHit(10, "fire", "cone"),
      playerProcHit(10, "impact", "melee"),
      playerTalentHit(10, "impact", "melee"),
      { ...melee, gain: true },
    ];
    for (const hit of excluded) {
      expect(classifyImpact(90, 100, hit, true).hitStop).toBe(false);
    }
  });

  it("ignores periodic, empty and enemy hits; allies only cause a flinch", () => {
    const none = { flinch: false, strong: false, hitStop: false };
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
      ).toEqual({ flinch: true, strong: true, hitStop: false });
    }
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
});

describe("damage number emphasis", () => {
  it("chooses distinct crit and weak-spot styles and preserves incoming red", () => {
    const cfg = structuredClone(damageNumbersConfig());
    Object.assign(cfg, { critFill: "#123456", incomingFill: "#654321" });
    Object.assign(cfg.styles.fire, {
      fill: "#abcdef",
      stroke: "#000001",
      fontSize: 10,
      critFontSize: 20,
    });
    expect(damageNumberAppearance("fire", false, false, false, cfg)).toEqual({
      variant: "normal",
      fontSize: 10,
      fill: "#abcdef",
      stroke: "#000001",
    });
    expect(damageNumberAppearance("fire", true, false, true, cfg)).toEqual({
      variant: "crit",
      fontSize: 20,
      fill: "#123456",
      stroke: CRIT_STROKE,
    });
    expect(damageNumberAppearance("fire", false, false, true, cfg)).toEqual({
      variant: "weak",
      fontSize: 15,
      fill: WEAK_SPOT_FILL,
      stroke: WEAK_SPOT_STROKE,
    });
    expect(damageNumberAppearance("fire", false, true, true, cfg)).toEqual({
      variant: "incoming",
      fontSize: 10,
      fill: "#654321",
      stroke: "#000001",
    });
    expect(damageNumberAppearance("fire", true, true, false, cfg)).toEqual({
      variant: "incoming",
      fontSize: 20,
      fill: "#654321",
      stroke: "#000001",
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
