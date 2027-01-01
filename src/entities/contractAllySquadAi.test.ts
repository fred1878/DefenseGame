import { describe, expect, it } from "vitest";
import type { EnemyInstance } from "./Enemy";
import {
  CONTRACT_SUPPORT_ANCHOR_WU,
  clampPointToRadius,
  decideSupportIntent,
  decideTankIntent,
  estimateThreatDirection,
  healerPositionGoal,
  kiteGoal,
  lateralOffsetPx,
  pickHealPatient,
  pickSnarePrey,
  pickTankSquadTarget,
  squadFrontPoint,
  supportAnchorPoint,
  supportIsCornered,
  tankAdvancePoint,
} from "./contractAllySquadAi";

function enemy(id: string, x: number, y: number, alive = true): EnemyInstance {
  return {
    id,
    sprite: { x, y },
    damageable: { alive, hp: 10, maxHp: 10 },
  } as unknown as EnemyInstance;
}

const BOUNDS = { x: 0, y: 0, width: 1000, height: 1000 };

describe("contractAllySquadAi", () => {
  it("estimates threat from the enemy cluster and falls back to the field axis", () => {
    const hero = { x: 0, y: 0 };
    const dir = estimateThreatDirection(
      hero,
      [enemy("a", 40, 80), enemy("b", -10, 90), enemy("dead", 0, 10, false)],
      500,
      1,
    );
    expect(dir.y).toBeGreaterThan(0.8);
    expect(estimateThreatDirection(hero, [], 500, 1)).toEqual({ x: 0, y: 1 });
    expect(
      estimateThreatDirection(hero, [enemy("stack", 0, 0)], 500, 1),
    ).toEqual({ x: 0, y: 1 });
    expect(
      estimateThreatDirection(hero, [enemy("far", 0, 900)], 100, -1).y,
    ).toBe(-1);
    expect(
      estimateThreatDirection(hero, [enemy("near", 0, 80)], 50, 1).y,
    ).toBeGreaterThan(0.9);
  });

  it("places tanks ahead and supports behind the front", () => {
    const threat = { x: 0, y: 1 };
    const hero = { x: 100, y: 200 };
    expect(tankAdvancePoint(hero, threat, 50).y).toBe(250);
    const anchor = supportAnchorPoint(hero, threat, 90, -20);
    expect(anchor.y).toBeLessThan(hero.y);
    expect(lateralOffsetPx("chapel-medic", 36)).toBeGreaterThanOrEqual(-36);
    const front = squadFrontPoint(
      hero,
      [{ id: "t", role: "tank", x: 100, y: 260 }],
      threat,
    );
    expect(front.y).toBe(260);
    expect(squadFrontPoint(hero, [], threat)).toEqual(hero);
    expect(clampPointToRadius({ x: 10, y: 0 }, { x: 0, y: 0 }, 40)).toEqual({
      x: 10,
      y: 0,
    });
    expect(clampPointToRadius({ x: 0, y: 0 }, { x: 0, y: 0 }, 40)).toEqual({
      x: 0,
      y: 0,
    });
    const clamped = clampPointToRadius({ x: 80, y: 0 }, { x: 0, y: 0 }, 40);
    expect(clamped.x).toBeCloseTo(40);
    expect(clamped.y).toBeCloseTo(0);
  });

  it("caps the Charge support front so Hale stays near the hero", () => {
    const rear = decideSupportIntent({
      ally: { id: "h", role: "healer", x: 0, y: 0 },
      hero: { x: 0, y: 0 },
      enemies: [],
      threatDir: { x: 0, y: 1 },
      tanks: [{ id: "t", role: "tank", x: 0, y: 360 }],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: 90,
      lateralPx: 0,
      frontCapPx: 200,
    });
    expect(rear.kind).toBe("move");
    if (rear.kind === "move") {
      expect(rear.y).toBeGreaterThan(90);
      expect(rear.y).toBeLessThan(130);
    }
  });

  it("lets a tank peel a support, intercept the hero, then engage locally", () => {
    const tank = { x: 0, y: 0 };
    const hero = { x: 0, y: 40 };
    const supports = [{ id: "h", role: "healer" as const, x: -80, y: 40 }];
    const peel = pickTankSquadTarget(
      tank,
      hero,
      [enemy("on-support", -80, 50), enemy("on-hero", 10, 40)],
      supports,
      300,
      40,
      new Set(),
    );
    expect(peel?.id).toBe("on-support");

    const intercept = pickTankSquadTarget(
      tank,
      hero,
      [enemy("near-hero", 8, 40), enemy("near-tank", 6, 0)],
      [],
      80,
      20,
      new Set(),
    );
    expect(intercept?.id).toBe("near-hero");

    const local = pickTankSquadTarget(
      tank,
      hero,
      [enemy("near-tank", 12, 0)],
      [],
      40,
      10,
      new Set(),
    );
    expect(local?.id).toBe("near-tank");

    const split = pickTankSquadTarget(
      tank,
      hero,
      [enemy("claimed", 8, 40), enemy("free", 20, 40)],
      [],
      80,
      10,
      new Set(["claimed"]),
    );
    expect(split?.id).toBe("free");
  });

  it("picks the lowest HP-ratio heal patient and a snare prey near the squad", () => {
    expect(
      pickHealPatient([
        {
          x: 0,
          y: 0,
          damageable: {
            id: "full",
            hp: 10,
            maxHp: 10,
            alive: true,
            team: "ally",
          },
        },
        {
          x: 0,
          y: 0,
          damageable: {
            id: "dead",
            hp: 0,
            maxHp: 10,
            alive: false,
            team: "ally",
          },
        },
        {
          x: 0,
          y: 0,
          damageable: {
            id: "hurt",
            hp: 2,
            maxHp: 10,
            alive: true,
            team: "player",
          },
        },
        {
          x: 0,
          y: 0,
          damageable: {
            id: "scratch",
            hp: 8,
            maxHp: 10,
            alive: true,
            team: "ally",
          },
        },
      ])?.damageable.id,
    ).toBe("hurt");
    expect(pickHealPatient([])).toBeUndefined();
    expect(
      pickHealPatient([
        {
          x: 0,
          y: 0,
          damageable: {
            id: "zero",
            hp: 0,
            maxHp: 0,
            alive: true,
            team: "ally",
          },
        },
      ]),
    ).toBeUndefined();

    const prey = pickSnarePrey(
      { x: 0, y: 0 },
      { x: 40, y: 0 },
      [{ id: "h", role: "healer", x: 0, y: 80 }],
      [
        enemy("near-hero", 50, 0),
        enemy("near-trap", 10, 0),
        enemy("far", 400, 0),
      ],
      120,
    );
    expect(prey?.id).toBe("near-hero");
  });

  it("kites supports and only swings when cornered", () => {
    const rear = { x: 0, y: -80 };
    const kite = kiteGoal({ x: 0, y: 0 }, { x: 0, y: 40 }, rear, 50);
    expect(kite.y).toBeLessThan(0);
    expect(
      supportIsCornered(
        { x: 10, y: 10 },
        { x: 20, y: 10 },
        { x: 0, y: 10 },
        BOUNDS,
        18,
      ),
    ).toBe(true);
    expect(
      supportIsCornered(
        { x: 200, y: 200 },
        { x: 200, y: 240 },
        { x: 200, y: 160 },
        BOUNDS,
        18,
      ),
    ).toBe(false);

    const open = decideSupportIntent({
      ally: { id: "h", role: "healer", x: 200, y: 200 },
      hero: { x: 200, y: 240 },
      enemies: [enemy("close", 200, 250)],
      threatDir: { x: 0, y: 1 },
      tanks: [],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: CONTRACT_SUPPORT_ANCHOR_WU,
      lateralPx: 0,
    });
    expect(open.kind).toBe("move");

    const cornered = decideSupportIntent({
      ally: { id: "h", role: "healer", x: 8, y: 8 },
      hero: { x: 40, y: 40 },
      enemies: [enemy("pin", 12, 8)],
      threatDir: { x: 0, y: 1 },
      tanks: [],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: 90,
      lateralPx: 0,
    });
    expect(cornered.kind).toBe("attack");
  });

  it("walks a healer to a patient and holds the rear otherwise", () => {
    const chase = decideSupportIntent({
      ally: { id: "h", role: "healer", x: 0, y: 0 },
      hero: { x: 200, y: 0 },
      enemies: [],
      threatDir: { x: 0, y: 1 },
      tanks: [{ id: "t", role: "tank", x: 200, y: 40 }],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: 90,
      lateralPx: 0,
      healPx: 160,
      chaseHealPx: 350,
      patient: {
        x: 200,
        y: 0,
        damageable: {
          id: "hero",
          hp: 4,
          maxHp: 10,
          alive: true,
          team: "player",
        },
      },
    });
    expect(chase.kind).toBe("move");

    const hold = decideSupportIntent({
      ally: { id: "h", role: "healer", x: 200, y: 0 },
      hero: { x: 200, y: 0 },
      enemies: [],
      threatDir: { x: 0, y: 1 },
      tanks: [],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: 90,
      lateralPx: 0,
      healPx: 160,
      patient: {
        x: 200,
        y: 0,
        damageable: {
          id: "hero",
          hp: 4,
          maxHp: 10,
          alive: true,
          team: "player",
        },
      },
    });
    expect(hold.kind).toBe("hold");

    const rear = decideSupportIntent({
      ally: { id: "w", role: "trapper", x: 0, y: 0 },
      hero: { x: 200, y: 200 },
      enemies: [],
      threatDir: { x: 0, y: 1 },
      tanks: [],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: 90,
      lateralPx: 12,
    });
    expect(rear.kind).toBe("move");
  });

  it("sends a tank to its intercept or the lead post", () => {
    const tank = { id: "t", role: "tank" as const, x: 0, y: 0 };
    const hero = { x: 0, y: 0 };
    expect(
      decideTankIntent(tank, hero, enemy("e", 20, 0), { x: 0, y: 1 }, 50, 18)
        .kind,
    ).toBe("attack");
    expect(
      decideTankIntent(
        { ...tank, y: 50 },
        hero,
        undefined,
        { x: 0, y: 1 },
        50,
        18,
      ).kind,
    ).toBe("hold");
    expect(
      decideTankIntent(tank, hero, undefined, { x: 0, y: 1 }, 50, 18).kind,
    ).toBe("move");
  });

  it("keeps healers at standoff when chasing wounded allies", () => {
    const healer = { x: 0, y: 0 };
    const patient = { x: 200, y: 0 };
    const goal = healerPositionGoal(healer, patient, 160);
    expect(goal.x).toBeGreaterThan(0);
    expect(goal.x).toBeLessThan(patient.x);
    expect(healerPositionGoal(patient, patient, 160)).toEqual(patient);
    const stacked = kiteGoal(
      { x: 5, y: 5 },
      { x: 5, y: 5 },
      { x: 5, y: -40 },
      40,
    );
    expect(stacked.y).toBeLessThan(5);
    const defaultChase = decideSupportIntent({
      ally: { id: "h", role: "healer", x: 0, y: 0 },
      hero: { x: 200, y: 0 },
      enemies: [],
      threatDir: { x: 0, y: 1 },
      tanks: [],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: 90,
      lateralPx: 0,
      healPx: 160,
      patient: {
        x: 200,
        y: 0,
        damageable: {
          id: "hero",
          hp: 4,
          maxHp: 10,
          alive: true,
          team: "player",
        },
      },
    });
    expect(defaultChase.kind).toBe("move");
    const farPatient = decideSupportIntent({
      ally: { id: "h", role: "healer", x: 0, y: 0 },
      hero: { x: 10, y: 10 },
      enemies: [],
      threatDir: { x: 0, y: 1 },
      tanks: [],
      bounds: BOUNDS,
      retreatPx: 80,
      panicPx: 40,
      anchorPx: 90,
      lateralPx: 0,
      healPx: 40,
      chaseHealPx: 50,
      patient: {
        x: 400,
        y: 400,
        damageable: {
          id: "hero",
          hp: 4,
          maxHp: 10,
          alive: true,
          team: "player",
        },
      },
    });
    expect(farPatient.kind).toBe("move");
  });
});
