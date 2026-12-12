import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import * as rng from "../core/rng";
import { playerTuning } from "../config/player";
import { gearElementDamagePct } from "../gear/gearRuntime";
import { getTalentCatalog } from "../talents/talentCatalog";
import {
  critMoveSpeedPct,
  setTalentAbilities,
  talentCombatAbilities,
} from "../talents/talentCombat";
import { learnTalent } from "../talents/talentLearning";
import { emptyAbilities } from "../talents/talentAbilities";
import { pactRank } from "../talents/talentRanks";
import type { SaveTalents } from "../talents/talentTypes";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { startNightFromTown } from "../test/scene/sceneFlow";
import type { DefenseScene } from "./DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";

describe("Kairos pacts in a live night (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;
  const h = () => boot.h;
  const RUN_SEED = 31;

  const quietField = () => {
    defense.registry.set("e2eGodMode", true);
    const d = defense.run.player.damageable;
    d.hp = d.maxHp;
    defense.run.wallHp = 1_000_000;
    defense.run.spawnPlanComplete = false;
    defense.run.autoAttackEnabled = false;
    e2e.killAllEnemies();
    h().step(2);
  };

  const spawnTank = (dx: number, dy: number, hp = 400_000) => {
    const p = defense.run.player.sprite;
    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(p.x + dx, p.y + dy, undefined, "grunt", hp);
    const enemy = defense.run.enemies.find((e) => !before.has(e.id));
    if (!enemy) throw new Error("spawn failed");
    return enemy;
  };

  /** The hero's real walk speed: one frame after the stick starts moving. */
  const walkSpeed = () => {
    e2e.setStick(1, 0);
    h().step(2);
    const v = Math.abs(defense.run.player.sprite.body?.velocity.x ?? 0);
    e2e.setStick(0, 0);
    h().step(2);
    return v;
  };

  /** Frames an enemy stays rooted, in game ms (1 frame = 16.67 ms). */
  const rootFrames = (id: string) => {
    let frames = 0;
    for (let i = 0; i < 1200; i++) {
      if (!defense.run.enemySpellStatus.isRooted(id)) break;
      h().step(1);
      frames++;
    }
    return frames;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(RUN_SEED);
    boot = await bootToTown({
      save: (s) => ({ ...s, gold: 400, talents: pactBuild() }),
    });
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  beforeEach(() => {
    seedMathRandom(RUN_SEED);
    rng.seedGameplay(RUN_SEED);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    defense.damageNumbersResetForTests();
    h().step(1);
  });

  afterAll(async () => {
    setTalentAbilities(emptyAbilities());
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("arms both pacts at rank 3", () => {
    const catalog = getTalentCatalog();
    for (const id of ["fates_clock", "borrowed_time"]) {
      const pact = catalog.pacts.find((p) => p.id === id);
      if (!pact) throw new Error(`no pact ${id}`);
      expect(pactRank(catalog, defense.run.save.talents, pact)).toBe(3);
    }
    const armed = talentCombatAbilities();
    expect(armed.critMoveSpeed).toEqual({
      meleePct: 10,
      spellPct: 10,
      ms: 4000,
    });
    expect(armed.controlCrit).toBe(true);
    expect(armed.lowHpNova).toEqual({
      hpPct: 40,
      spellId: "frost_nova",
      radiusMult: 2,
    });
  });

  it("speeds the walk on a melee crit and again on a spell crit", () => {
    quietField();
    const tank = spawnTank(40, 0);
    h().step(2);
    const base = walkSpeed();
    // Every roll crits: crit chance 10%, so a roll of 0 always lands.
    vi.spyOn(rng, "gameplayRandom").mockReturnValue(0);
    e2e.tapMelee();
    h().step(45);
    const melee = walkSpeed();
    expect(melee / base).toBeCloseTo(1.1, 1);
    // A real damaging spell crit (Frost Nova has no damage, so it cannot crit).
    defense.run.spellCaster.resetCooldowns();
    const hpBefore = tank.damageable.hp;
    defense.onSpellCastRequest("fire_bolt");
    for (let i = 0; i < 120 && tank.damageable.hp === hpBefore; i++)
      h().step(1);
    expect(tank.damageable.hp).toBeLessThan(hpBefore);
    const both = walkSpeed();
    // Separate windows, so they multiply: +10% and +10% is +21%.
    expect(both / melee).toBeCloseTo(1.1, 1);
    expect(both / base).toBeCloseTo(1.21, 1);
    // Fire Bolt's burn keeps critting, but a DoT tick never refreshes the
    // window. Clear the field so nothing else crits, then both windows lapse.
    e2e.killAllEnemies();
    h().step(260);
    expect(critMoveSpeedPct()).toEqual({ meleePct: 0, spellPct: 0 });
    const after = walkSpeed();
    expect(after / base).toBeLessThan(1.05);
  });

  it("stretches a Frost Nova root only when its own roll crits", () => {
    quietField();
    const miss = spawnTank(40, 0);
    const crit = spawnTank(-40, 0);
    h().step(2);
    vi.spyOn(rng, "gameplayRandom").mockReturnValue(0.9);
    defense.run.spellCaster.resetCooldowns();
    defense.onSpellCastRequest("frost_nova");
    h().step(2);
    expect(defense.run.enemySpellStatus.isRooted(miss.id)).toBe(true);
    const plain = rootFrames(miss.id);
    vi.spyOn(rng, "gameplayRandom").mockReturnValue(0);
    defense.run.spellCaster.resetCooldowns();
    defense.onSpellCastRequest("frost_nova");
    h().step(2);
    expect(defense.run.enemySpellStatus.isRooted(crit.id)).toBe(true);
    const stretched = rootFrames(crit.id);
    // A crit control lasts longer by the crit damage stat, Frost's share of it
    // included: the whole 5.8 s root, not a flat extra.
    const expectedMult =
      1 +
      (playerTuning().critDamagePct +
        (gearElementDamagePct("frost") * 50) / 100) /
        100;
    expect(plain * (1000 / 60)).toBeCloseTo(5800, -2);
    expect((stretched * (1000 / 60)) / (plain * (1000 / 60))).toBeCloseTo(
      expectedMult,
      1,
    );
  });

  it("free-novas at double reach, once, after waiting out a refusal", () => {
    quietField();
    const near = spawnTank(0, 60);
    const far = spawnTank(0, 250);
    h().step(2);
    vi.spyOn(rng, "gameplayRandom").mockReturnValue(0.9);
    // A normal cast reaches 140 wu: the near tank roots, the far one does not.
    defense.run.spellCaster.resetCooldowns();
    defense.onSpellCastRequest("frost_nova");
    h().step(2);
    expect(defense.run.enemySpellStatus.isRooted(near.id)).toBe(true);
    expect(defense.run.enemySpellStatus.isRooted(far.id)).toBe(false);
    const roots = vi.spyOn(defense.run.enemySpellStatus, "applyRoot");
    const cooldownBefore =
      defense.run.spellCaster.getCooldownRemaining("frost_nova");
    expect(cooldownBefore).toBeGreaterThan(0);
    // The low-health cast is refused while the night is not live...
    defense.run.player.damageable.hp =
      defense.run.player.damageable.maxHp * 0.35;
    defense.run.nightEnded = true;
    h().step(5);
    expect(roots).not.toHaveBeenCalled();
    // ...and goes off on the first tick it can act again.
    defense.run.nightEnded = false;
    h().step(3);
    expect(defense.run.enemySpellStatus.isRooted(far.id)).toBe(true);
    expect(roots.mock.calls.filter((c) => c[0] === far.id)).toHaveLength(1);
    // The free cast is added on top of the running cooldown, not paid out of it.
    expect(
      defense.run.spellCaster.getCooldownRemaining("frost_nova"),
    ).toBeLessThanOrEqual(cooldownBefore);
    h().step(120);
    // Still just the one nova this night.
    expect(roots.mock.calls.filter((c) => c[0] === far.id)).toHaveLength(1);
  });
});

/** A legal spend that reaches rank 3 in both Kairos pacts. */
function pactBuild(): SaveTalents {
  const catalog = getTalentCatalog();
  let talents: SaveTalents = { ranks: {}, earned: 400 };
  const vigils = (treeId: string) => {
    const tree = catalog.trees.find((t) => t.id === treeId);
    return (tree?.nodes ?? []).reduce(
      (n, node) => n + (talents.ranks[node.id] ?? 0),
      0,
    );
  };
  for (let pass = 0; pass < 40; pass++) {
    let learned = false;
    for (const treeId of ["kairos", "wager", "survivor"]) {
      const tree = catalog.trees.find((t) => t.id === treeId);
      if (!tree) continue;
      for (const node of tree.nodes) {
        if (vigils(treeId) >= 12) break;
        const next = learnTalent(catalog, talents, node.id);
        if (next !== talents) {
          talents = next;
          learned = true;
        }
      }
    }
    if (!learned) break;
  }
  return talents;
}
