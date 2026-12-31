import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "./Enemy";
import {
  CONTRACT_CHARGE_HERO_LEASH_WU,
  CONTRACT_CHARGE_INTERCEPT_MUL,
  CONTRACT_CHARGE_LEAD_WU,
  CONTRACT_CHARGE_SUPPORT_FRONT_WU,
  CONTRACT_HOLD_LEASH_WU,
  CONTRACT_REGROUP_ANCHOR_WU,
  CONTRACT_REGROUP_INTERCEPT_MUL,
  CONTRACT_REGROUP_LEAD_WU,
  CONTRACT_REGROUP_THREAT_WU,
  allyOutsideHoldLeash,
  enemiesForSquadOrder,
  enemiesThreateningMember,
  healBodiesInsideLeash,
  livingEnemiesWithin,
  patientOutsideHoldLeash,
  squadOrderAnchor,
  squadOrderTuning,
} from "./contractAllyOrders";
import {
  CONTRACT_SUPPORT_ANCHOR_WU,
  CONTRACT_TANK_LEAD_WU,
  CONTRACT_TANK_PEEL_WU,
} from "./contractAllySquadAi";

function enemy(id: string, x: number, y: number, alive = true): EnemyInstance {
  return {
    id,
    sprite: { x, y },
    damageable: { alive },
  } as unknown as EnemyInstance;
}

describe("contractAllyOrders", () => {
  it("keeps Follow on the current squad numbers", () => {
    expect(squadOrderTuning("follow")).toEqual({
      tankLeadWu: CONTRACT_TANK_LEAD_WU,
      interceptMul: 1,
      supportAnchorWu: CONTRACT_SUPPORT_ANCHOR_WU,
      leashWu: null,
      heroLeashWu: null,
      supportFrontCapWu: null,
      peelWu: CONTRACT_TANK_PEEL_WU,
      regroupThreatWu: null,
    });
  });

  it("tightens Hold, pushes Charge, and pulls Regroup in", () => {
    expect(squadOrderTuning("hold").leashWu).toBe(CONTRACT_HOLD_LEASH_WU);
    expect(squadOrderTuning("charge")).toMatchObject({
      tankLeadWu: CONTRACT_CHARGE_LEAD_WU,
      interceptMul: CONTRACT_CHARGE_INTERCEPT_MUL,
      heroLeashWu: CONTRACT_CHARGE_HERO_LEASH_WU,
      supportFrontCapWu: CONTRACT_CHARGE_SUPPORT_FRONT_WU,
    });
    expect(squadOrderTuning("regroup")).toMatchObject({
      tankLeadWu: CONTRACT_REGROUP_LEAD_WU,
      interceptMul: CONTRACT_REGROUP_INTERCEPT_MUL,
      supportAnchorWu: CONTRACT_REGROUP_ANCHOR_WU,
      peelWu: 0,
      regroupThreatWu: CONTRACT_REGROUP_THREAT_WU,
    });
  });

  it("anchors Hold on the posted spot and other orders on the hero", () => {
    const hero = { x: 10, y: 20 };
    const post = { x: 40, y: 50 };
    expect(squadOrderAnchor("hold", hero, post)).toEqual(post);
    expect(squadOrderAnchor("hold", hero, null)).toEqual(hero);
    expect(squadOrderAnchor("follow", hero, post)).toEqual(hero);
    expect(squadOrderAnchor("charge", hero, post)).toEqual(hero);
  });

  it("drops dead bodies and, on Hold, enemies outside the leash", () => {
    const post = { x: 0, y: 0 };
    const list = [
      enemy("near", 10, 0),
      enemy("far", 400, 0),
      enemy("dead", 8, 0, false),
    ];
    expect(enemiesForSquadOrder(list, post, null).map((e) => e.id)).toEqual([
      "near",
      "far",
    ]);
    expect(enemiesForSquadOrder(list, post, 50).map((e) => e.id)).toEqual([
      "near",
    ]);
  });

  it("flags allies and patients that left the Hold leash", () => {
    const post = { x: 0, y: 0 };
    expect(allyOutsideHoldLeash({ x: 10, y: 0 }, post, 40)).toBe(false);
    expect(allyOutsideHoldLeash({ x: 80, y: 0 }, post, 40)).toBe(true);
    expect(patientOutsideHoldLeash({ x: 10, y: 0 }, post, 40)).toBe(false);
    expect(patientOutsideHoldLeash({ x: 90, y: 0 }, post, 40)).toBe(true);
  });

  it("keeps Hold patients inside the leash before picking the most wounded", () => {
    const post = { x: 0, y: 0 };
    const bodies = [
      {
        x: 90,
        y: 0,
        damageable: {
          id: "hero",
          hp: 1,
          maxHp: 10,
          alive: true,
          team: "player" as const,
        },
      },
      {
        x: 10,
        y: 0,
        damageable: {
          id: "ally",
          hp: 4,
          maxHp: 10,
          alive: true,
          team: "ally" as const,
        },
      },
    ];
    expect(
      healBodiesInsideLeash(bodies, post, 40).map((body) => body.damageable.id),
    ).toEqual(["ally"]);
  });

  it("clips Charge targets to the hero leash and Back fights to direct threats", () => {
    const hero = { x: 0, y: 0 };
    const tank = { x: 0, y: 80 };
    const list = [
      enemy("near-hero", 20, 0),
      enemy("near-tank", 10, 80),
      enemy("far", 500, 0),
      enemy("dead", 8, 0, false),
    ];
    expect(
      livingEnemiesWithin(list, hero, 50).map((entry) => entry.id),
    ).toEqual(["near-hero"]);
    expect(
      livingEnemiesWithin(list, hero, null).map((entry) => entry.id),
    ).toEqual(["near-hero", "near-tank", "far"]);
    expect(
      enemiesThreateningMember(list, hero, tank, 30).map((entry) => entry.id),
    ).toEqual(["near-hero", "near-tank"]);
  });
});
