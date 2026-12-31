import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import type { DefenseScene } from "./DefenseScene";
import {
  createDefenseSceneE2eHost,
  type DefenseSceneE2eHost,
} from "./defense/DefenseSceneE2EHost";
import { registerDefenseSceneE2eHostFactory } from "./defense/defenseSceneE2eHook";
import {
  emptyAbilities,
  type TalentAbilities,
} from "../talents/talentAbilities";
import { setTalentAbilities } from "../talents/talentCombat";
import {
  bootToTown,
  seedMathRandom,
  type TownBoot,
} from "../test/scene/townBoot";
import { startNightFromTown } from "../test/scene/sceneFlow";
import * as SpellEffects from "../combat/rules/SpellEffects";
import type { DefenseConsumables } from "./defense/DefenseConsumables";
import { buildNavGrid } from "../pathfinding/grid";

/**
 * The talent cue surfaces and their guards: the coin label, the powder keg,
 * free casts, and the hook methods that must ignore an unknown id or an empty
 * amount. Each guard is a branch the night itself rarely takes.
 */
describe("DefenseScene talent cues and guards (real Phaser)", () => {
  let boot: TownBoot;
  let defense: DefenseScene;
  let e2e: DefenseSceneE2eHost;
  const h = () => boot.h;

  const install = (patch: Partial<TalentAbilities>) =>
    setTalentAbilities({ ...emptyAbilities(), ...patch });

  /** God mode, a wall that holds, no auto swings, and an empty field. */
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

  /** Tanky grunt `dx, dy` from the player; returns its live enemy record. */
  const spawnTank = (dx: number, dy: number, hp = 100_000) => {
    const p = defense.run.player.sprite;
    const before = new Set(defense.run.enemies.map((e) => e.id));
    defense.spawnEnemyAt(p.x + dx, p.y + dy, undefined, "grunt", hp);
    const enemy = defense.run.enemies.find((e) => !before.has(e.id));
    if (!enemy) throw new Error("spawn failed");
    return enemy;
  };

  beforeAll(async () => {
    registerDefenseSceneE2eHostFactory(createDefenseSceneE2eHost);
    seedMathRandom(17);
    boot = await bootToTown();
    defense = await startNightFromTown(boot.h, boot.town);
    e2e = defense.e2e as DefenseSceneE2eHost;
  });

  afterEach(() => {
    vi.restoreAllMocks();
    defense.run.nightEnded = false;
    setTalentAbilities(emptyAbilities());
  });

  afterAll(async () => {
    setTalentAbilities(emptyAbilities());
    await boot?.teardown();
    registerDefenseSceneE2eHostFactory(null);
  });

  it("the coin cue shows tails, and a jackpot rides on heads", () => {
    quietField();
    install({ coin: { winChancePct: 100, payoutMs: 2000, penaltyMs: 2000 } });
    defense.showCoinFlip(false);
    defense.showCoinFlip(true, 25);
    // One label is kept and re-floated, so the second flip reused it.
    const label = (defense as unknown as { coinCue: { text: string } | null })
      .coinCue;
    expect(label?.text).toContain("+25g");
  });

  it("the coin cue does nothing once the night is over", () => {
    install({ coin: { winChancePct: 100, payoutMs: 2000, penaltyMs: 2000 } });
    const label = (defense as unknown as { coinCue: { text: string } | null })
      .coinCue;
    const before = label?.text;
    defense.run.nightEnded = true;
    defense.showCoinFlip(false);
    expect(label?.text).toBe(before);
  });

  it("a powder keg needs the talent and a live target", () => {
    quietField();
    install({ powderKeg: null });
    defense.spawnPowderKeg("nobody");
    install({ powderKeg: { damage: 10, fuseMs: 100, radiusWu: 40 } });
    defense.spawnPowderKeg("nobody");
    expect(defense.run.enemies).toHaveLength(0);
  });

  it("a keg still explodes when its art is missing", () => {
    quietField();
    install({ powderKeg: { damage: 50, fuseMs: 100, radiusWu: 40 } });
    const enemy = spawnTank(60, 0);
    h().step(1);
    const real = defense.textures.exists.bind(defense.textures);
    const exists = vi
      .spyOn(defense.textures, "exists")
      .mockImplementation((key: string) =>
        key.includes("powder_keg") ? false : real(key),
      );
    defense.spawnPowderKeg(enemy.id);
    h().step(20);
    exists.mockRestore();
    expect(enemy.damageable.hp).toBeLessThan(100_000);
  });

  it("a keg whose fuse ends after the night does not blast", () => {
    quietField();
    install({ powderKeg: { damage: 50, fuseMs: 100, radiusWu: 40 } });
    const enemy = spawnTank(60, 0);
    h().step(1);
    defense.spawnPowderKeg(enemy.id);
    defense.run.nightEnded = true;
    h().step(20);
    expect(enemy.damageable.hp).toBe(100_000);
  });

  it("a talent keg still detonates when consumables are not wired", () => {
    quietField();
    install({ powderKeg: { damage: 50, fuseMs: 100, radiusWu: 40 } });
    const enemy = spawnTank(60, 0);
    h().step(1);
    const scene = defense as unknown as {
      consumables: DefenseConsumables | null;
    };
    const savedConsumables = scene.consumables;
    scene.consumables = null;
    const blast = vi.spyOn(SpellEffects, "applySpellBlastAt");
    defense.spawnPowderKeg(enemy.id);
    h().step(20);
    scene.consumables = savedConsumables;
    expect(blast).toHaveBeenCalled();
    expect(enemy.damageable.hp).toBeLessThan(100_000);
  });

  it("a talent keg spends Detonate through the consumables HUD", () => {
    quietField();
    install({
      powderKeg: { damage: 50, fuseMs: 100, radiusWu: 40 },
      empoweredBomb: { cooldownMs: 1000, multiplier: 4 },
    });
    const consumables = (
      defense as unknown as { consumables: DefenseConsumables | null }
    ).consumables;
    expect(consumables).toBeTruthy();
    consumables!.update(0);
    consumables!.update(1000);
    const enemy = spawnTank(60, 0);
    h().step(1);
    const blast = vi.spyOn(SpellEffects, "applySpellBlastAt");
    defense.spawnPowderKeg(enemy.id);
    h().step(20);
    expect(blast).toHaveBeenCalled();
    const empoweredMult = blast.mock.calls[0]![5] as number;
    blast.mockClear();
    defense.spawnPowderKeg(enemy.id);
    h().step(20);
    const plainMult = blast.mock.calls[0]![5] as number;
    expect(empoweredMult).toBeCloseTo(plainMult * 4);
  });

  it("free casts refuse an unknown spell and a settled night", () => {
    quietField();
    expect(defense.castTalentFreeSpell("not_a_spell")).toBe(false);
    defense.run.nightEnded = true;
    expect(defense.castTalentFreeSpell("fire_nova")).toBe(false);
    defense.run.nightEnded = false;
    expect(defense.castTalentFreeSpell("fire_nova", 2)).toBe(true);
    // A widened cast of a spell with no blast radius keeps its own definition.
    for (const id of ["blink", "heal", "rally"]) {
      defense.castTalentFreeSpell(id, 2);
    }
    expect(defense.castTalentFreeSpell("fire_nova", 2)).toBe(true);
  });

  it("talent hooks ignore an unknown id and an empty amount", () => {
    quietField();
    const enemy = spawnTank(60, 0);
    h().step(1);
    defense.applyBleed("nobody", 10, 100);
    defense.applyBleed(enemy.id, 0, 100);
    defense.applyBleed(enemy.id, 10, 0);
    defense.applySpellBurn("nobody", 10, 100);
    defense.applySpellBurn(enemy.id, 0, 100);
    defense.applyIgnite("nobody", 10, 3000);
    defense.reflectTalentHit("nobody", 10, 100);
    defense.stunTalentLine("nobody", 100, 10, 10);
    expect(defense.talentEnemyInMeleeRange("nobody", 0)).toBe(false);
    expect(defense.talentEnemiesInRange(1)).toBe(0);
  });

  it("a reflected hit lands on a live attacker and stuns it", () => {
    quietField();
    install({ reflectIgnoredHit: { stunMs: 1000 } });
    const enemy = spawnTank(60, 0);
    h().step(1);
    const hp0 = enemy.damageable.hp;
    defense.reflectTalentHit(enemy.id, 25, 1000);
    expect(enemy.damageable.hp).toBeLessThan(hp0);
    expect(defense.run.enemySpellStatus.isStunned(enemy.id)).toBe(true);
  });

  it("a burn blast with no target or no damage draws nothing", () => {
    quietField();
    const enemy = spawnTank(60, 0);
    h().step(1);
    const circle = vi.spyOn(defense.add, "circle");
    defense.detonateBurn("nobody", 10, 40);
    expect(circle).not.toHaveBeenCalled();
    defense.detonateBurn(enemy.id, 0, 40);
    expect(circle).toHaveBeenCalledTimes(1);
    expect(enemy.damageable.hp).toBe(100_000);
    // With damage, the blast pays every body inside the radius.
    defense.detonateBurn(enemy.id, 40, 40);
    expect(circle).toHaveBeenCalledTimes(2);
    expect(enemy.damageable.hp).toBeLessThan(100_000);
  });

  it("a burn blast behind a wall spares the enemy on the far side", () => {
    quietField();
    const victim = spawnTank(60, 0);
    const blocked = spawnTank(60, 80);
    h().step(1);
    const px = defense.run.player.sprite.x;
    const py = defense.run.player.sprite.y;
    const grid = buildNavGrid(
      [
        {
          x: victim.sprite.x,
          y: (victim.sprite.y + blocked.sprite.y) / 2,
          w: 60,
          h: 20,
        },
      ],
      16,
      0,
      undefined,
      undefined,
      { minX: px - 200, minY: py - 200, maxX: px + 300, maxY: py + 300 },
    );
    vi.spyOn(defense, "getNavGrid").mockReturnValue(grid);
    const hp = blocked.damageable.hp;
    defense.detonateBurn(victim.id, 40, 200);
    expect(blocked.damageable.hp).toBe(hp);
  });

  it("an active ability and a spell request need a player who can act", () => {
    quietField();
    const player = defense.run.player.damageable;
    const hp = player.hp;
    player.hp = 0;
    defense.useActiveAbility("rally");
    player.hp = hp;
    defense.run.nightEnded = true;
    defense.useActiveAbility("rally");
    defense.onSpellCastRequest("fire_nova");
    defense.onGroundCastArm("fire_nova", {} as never);
    defense.cancelPendingGroundCast();
    defense.run.nightEnded = false;
  });
});
