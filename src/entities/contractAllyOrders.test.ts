import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "./Enemy";
import {
  CONTRACT_CHARGE_INTERCEPT_MUL,
  CONTRACT_CHARGE_LEAD_WU,
  CONTRACT_HOLD_LEASH_WU,
  CONTRACT_REGROUP_ANCHOR_WU,
  CONTRACT_REGROUP_INTERCEPT_MUL,
  CONTRACT_REGROUP_LEAD_WU,
  allyOutsideHoldLeash,
  enemiesForSquadOrder,
  patientOutsideHoldLeash,
  squadOrderAnchor,
  squadOrderTuning,
} from "./contractAllyOrders";
import {
  CONTRACT_SUPPORT_ANCHOR_WU,
  CONTRACT_TANK_LEAD_WU,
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
    });
  });

  it("tightens Hold, pushes Charge, and pulls Regroup in", () => {
    expect(squadOrderTuning("hold").leashWu).toBe(CONTRACT_HOLD_LEASH_WU);
    expect(squadOrderTuning("charge")).toMatchObject({
      tankLeadWu: CONTRACT_CHARGE_LEAD_WU,
      interceptMul: CONTRACT_CHARGE_INTERCEPT_MUL,
    });
    expect(squadOrderTuning("regroup")).toMatchObject({
      tankLeadWu: CONTRACT_REGROUP_LEAD_WU,
      interceptMul: CONTRACT_REGROUP_INTERCEPT_MUL,
      supportAnchorWu: CONTRACT_REGROUP_ANCHOR_WU,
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
});
