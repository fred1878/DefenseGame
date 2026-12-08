import { beforeEach, describe, expect, it, vi } from "vitest";
import {
  allyWeaponHit,
  playerWeaponHit,
  structureHit,
  worldHit,
  type DamageHit,
  type Damageable,
} from "../combat/rules/DamageSystem";
import { asScene } from "../test/fakeScene";
import { enemyDefFor, enemySceneWithBody } from "../test/enemyFixture";
import { reconfigureEnemyInstance, spawnEnemy } from "./Enemy";

const killHooks = vi.hoisted(() => ({
  gearKilled: vi.fn(),
  talentKilled: vi.fn(),
  talentDied: vi.fn(),
}));

vi.mock("../gear/gearRuntime", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../gear/gearRuntime")>()),
  gearNoteEnemyKilled: killHooks.gearKilled,
}));

vi.mock("../combat/rules/talentHooks", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../combat/rules/talentHooks")>()),
  noteTalentEnemyKilled: killHooks.talentKilled,
  noteTalentEnemyDied: killHooks.talentDied,
}));

/** Which killing blows bank kill-triggered gear and talents. */
const KILLS: Array<[string, DamageHit, boolean]> = [
  ["player", playerWeaponHit(1, "impact", "melee"), true],
  ["structure", structureHit(1, "impact", "instant"), false],
  ["world", worldHit(1, "impact", "instant"), false],
  ["ally", allyWeaponHit(1, "impact", "melee"), false],
];

function expectCredit(
  credited: boolean,
  hit: DamageHit,
  victimId: string,
): void {
  const calls = credited ? 1 : 0;
  expect(killHooks.gearKilled).toHaveBeenCalledTimes(calls);
  expect(killHooks.talentKilled).toHaveBeenCalledTimes(calls);
  if (credited) {
    // The scene clock is what both hooks are stamped with; gear also receives
    // the victim's id, position and max HP for kill-detonation gear.
    expect(killHooks.gearKilled).toHaveBeenCalledWith(
      0,
      expect.objectContaining({
        id: expect.any(String),
        x: expect.any(Number),
        y: expect.any(Number),
        maxHp: expect.any(Number),
      }),
    );
    // The killing hit rides along, so a melee kill can bank its own stacks.
    expect(killHooks.talentKilled).toHaveBeenCalledWith(0, hit);
  }
  // Every death reaches the death-scoped hook, whatever dealt it.
  expect(killHooks.talentDied).toHaveBeenCalledTimes(1);
  expect(killHooks.talentDied).toHaveBeenCalledWith(0, victimId);
}

function spawn(defId: string): Damageable {
  const scene = enemySceneWithBody();
  return spawnEnemy(
    asScene(scene),
    defId,
    0,
    0,
    enemyDefFor("meleeChaser", "grunt"),
    "grunt",
    vi.fn(),
  ).damageable;
}

beforeEach(() => {
  killHooks.gearKilled.mockClear();
  killHooks.talentKilled.mockClear();
  killHooks.talentDied.mockClear();
});

describe("fresh spawn kill credit", () => {
  it.each(KILLS)("a %s killing blow credits the right kills", (_o, hit, w) => {
    const damageable = spawn("g1");
    damageable.alive = false;
    damageable.onDeath?.(hit);
    expectCredit(w, hit, "g1");
  });
});

describe("pooled spawn kill credit", () => {
  it.each(KILLS)(
    "a %s killing blow credits the right kills on a reused shell",
    (_o, hit, w) => {
      const scene = enemySceneWithBody();
      const shell = spawnEnemy(
        asScene(scene),
        "old",
        0,
        0,
        enemyDefFor("meleeChaser", "grunt"),
        "grunt",
        vi.fn(),
      );
      killHooks.gearKilled.mockClear();
      killHooks.talentKilled.mockClear();
      reconfigureEnemyInstance(
        shell,
        asScene(scene),
        "new",
        10,
        10,
        enemyDefFor("meleeChaser", "grunt"),
        "grunt",
        vi.fn(),
      );
      shell.damageable.alive = false;
      shell.damageable.onDeath?.(hit);
      expectCredit(w, hit, "new");
    },
  );
});
