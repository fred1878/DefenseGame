import { describe, expect, it, vi } from "vitest";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import type { SpellGroundZone } from "../../combat/rules/spellGroundZone";

const tick = vi.fn();
const dotDamageHit = vi.fn(
  (amount: number, type: string, _s: unknown, cause: string) => ({
    amount,
    type,
    cause,
  }),
);
const applyDamage = vi.fn();
const updateTelegraph = vi.fn();

vi.mock("../../combat/rules/enemySpellStatus", async (importOriginal) => ({
  ...(await importOriginal<
    typeof import("../../combat/rules/enemySpellStatus")
  >()),
  dotDamageHit: (...args: unknown[]) =>
    dotDamageHit(...(args as [number, string, unknown, string])),
}));
vi.mock("../../combat/rules/DamageSystem", () => ({
  applyDamage: (...args: unknown[]) => applyDamage(...args),
}));
vi.mock("../../combat/fx/SpellGroundAoeTelegraph", () => ({
  updateSpellGroundAoeTelegraph: (...args: unknown[]) =>
    updateTelegraph(...args),
}));
vi.mock("./DefenseSpellResolve", () => ({ tickDefenseTotems: () => {} }));
vi.mock("./DefenseSpellTelegraphs", () => ({
  tickDefenseConeOfFireIncinerateFx: () => {},
}));

import { tickDefenseSpellWorld } from "./DefenseSpellWorldTick";

function zone(overrides: Partial<SpellGroundZone> = {}): SpellGroundZone {
  return {
    id: "z",
    spellId: "flamestrike",
    x: 0,
    y: 0,
    radiusWu: 40,
    expiresAt: 2000,
    tickAccumMs: 0,
    tickEveryMs: 250,
    tickDamage: 0,
    castMult: 1,
    damageType: "fire",
    ...overrides,
  };
}

function host(
  over: Partial<DefenseSpellDirectorHost> = {},
  enemyTick = (_delta: number, _cb: unknown) => {},
): DefenseSpellDirectorHost {
  const alive = { damageable: { alive: true } };
  return {
    scene: {} as never,
    enemies: [
      { id: "e1", statusSpeedMul: 1, damageable: { damageTakenMult: 1 } },
    ],
    targeting: {
      getEnemyById: (id: string) => (id === "e1" ? alive : undefined),
    },
    enemySpellStatus: {
      tick: (delta: number, cb: unknown) => {
        tick(delta);
        enemyTick(delta, cb);
      },
      moveSpeedMultiplier: () => 1,
      curseDamageTakenMult: () => 1,
    },
    enemyIceRootFx: { tick: () => {} },
    enemyBrittleFx: { tick: () => {} },
    enemyCurseFx: { tick: () => {} },
    enemyIceStunFx: { tick: () => {} },
    enemyBurnFx: { tick: () => {} },
    spellGroundZones: [],
    timeNow: () => 1000,
    enemyTargets: () => [],
    maskWorldObject: () => {},
    lingerAoeTelegraph: null,
    totems: [],
    coneOfFireIncinerateFx: null,
    ...over,
  } as unknown as DefenseSpellDirectorHost;
}

function director() {
  return {
    clearLingerAoeTelegraph: vi.fn(),
    tickIceWalls: vi.fn(),
  };
}

describe("tickDefenseSpellWorld", () => {
  it("skips a status tick for an enemy that is gone or already dead", () => {
    applyDamage.mockClear();
    const d = director();
    tickDefenseSpellWorld(
      host({}, (_delta, cb) => {
        const emit = cb as (
          id: string,
          a: number,
          t: string,
          s: unknown,
          c?: string,
        ) => void;
        emit("gone", 5, "fire", {});
      }),
      d,
      16,
    );
    expect(applyDamage).not.toHaveBeenCalled();
    expect(d.tickIceWalls).toHaveBeenCalled();
  });

  it("deals a hit with the default cause when the status gives none", () => {
    applyDamage.mockClear();
    dotDamageHit.mockClear();
    tickDefenseSpellWorld(
      host({}, (_delta, cb) => {
        const emit = cb as (
          id: string,
          a: number,
          t: string,
          s: unknown,
          c?: string,
        ) => void;
        emit("e1", 5, "fire", { sourceId: "s" });
      }),
      director(),
      16,
    );
    expect(dotDamageHit).toHaveBeenCalledWith(
      5,
      "fire",
      { sourceId: "s" },
      "spell",
    );
    expect(applyDamage).toHaveBeenCalledTimes(1);
  });

  it("clears the linger telegraph once its ground zone is gone", () => {
    const d = director();
    const telegraph = { id: "t" };
    tickDefenseSpellWorld(
      host({ lingerAoeTelegraph: telegraph as never }),
      d,
      16,
    );
    expect(d.clearLingerAoeTelegraph).toHaveBeenCalledTimes(1);
    expect(updateTelegraph).not.toHaveBeenCalled();
  });

  it("keeps updating the linger telegraph while its zone still burns", () => {
    const d = director();
    const telegraph = { id: "t" };
    updateTelegraph.mockClear();
    tickDefenseSpellWorld(
      host({
        lingerAoeTelegraph: telegraph as never,
        spellGroundZones: [zone({ lingerDotDps: 6 })],
      }),
      d,
      16,
    );
    expect(d.clearLingerAoeTelegraph).not.toHaveBeenCalled();
    expect(updateTelegraph).toHaveBeenCalledWith(telegraph, 16, "channel", 1);
  });
});
