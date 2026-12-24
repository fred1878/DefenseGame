import { afterAll, describe, expect, it, vi } from "vitest";
import { SpellCastController } from "../../combat/rules/SpellCastController";
import { SpellInputQueue } from "../../combat/rules/spellInputQueue";
import {
  DefenseSpellDirector,
  type DefenseSpellDirectorHost,
} from "./DefenseSpellDirector";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
/** Rows owned by this file; auto-cast aim reads only their target mode and range. */
const GROUND_MAX_RANGE_WU = 240;
const GROUND_BLAST_RADIUS_WU = 80;

function row(
  overrides: Partial<SpellDefinition> &
    Pick<SpellDefinition, "id" | "mechanicType">,
): SpellDefinition {
  return {
    name: overrides.id,
    shortLabel: overrides.id.slice(0, 4),
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 0,
    iconFile: `${overrides.id}.png`,
    ...overrides,
  };
}

const groundRow = (id: string): SpellDefinition =>
  row({
    id,
    mechanicType: "blast",
    baseDamage: 10,
    blastRadiusWu: GROUND_BLAST_RADIUS_WU,
    damageType: "fire",
    targetMode: "ground",
    groundTargetMaxRangeWu: GROUND_MAX_RANGE_WU,
  });

const CATALOG_BEFORE = getSpellCatalog();
setSpellCatalog([
  groundRow("meteor"),
  groundRow("flamestrike"),
  row({
    id: "water_totem",
    mechanicType: "totem",
    baseDamage: 6,
    damageType: "water",
    groundTargetMaxRangeWu: GROUND_MAX_RANGE_WU,
  }),
  row({
    id: "fire_nova",
    mechanicType: "blast",
    baseDamage: 10,
    blastRadiusWu: 100,
    damageType: "fire",
    centerOnCaster: true,
  }),
  row({
    id: "heal",
    mechanicType: "heal",
    baseDamage: 0,
    damageType: "arcane",
  }),
  row({
    id: "fire_bolt",
    mechanicType: "projectile",
    baseDamage: 10,
    damageType: "fire",
  }),
]);
// Shared workers keep modules: put the catalog back for the next file.
afterAll(() => setSpellCatalog(CATALOG_BEFORE));

function spellDirectorTestHost(
  overrides: Partial<DefenseSpellDirectorHost> & {
    spellInputQueue: SpellInputQueue;
    spellCaster: SpellCastController;
  },
): DefenseSpellDirectorHost {
  const player = {
    canAttack: () => true,
    isDashing: () => false,
    mode: "auto" as const,
    sprite: { x: 0, y: 0, setVelocity: vi.fn() },
    getFacingAngle: () => 0,
    faceToward: vi.fn(),
    showInstantCast: vi.fn(),
  };
  const save = {
    buildings: {},
    spellBar: {
      slots: ["meteor", "", "", "", "", "", "", ""],
      autoCastSpellIds: ["meteor"],
    },
  };
  return {
    scene: {} as Phaser.Scene,
    save: save as unknown as DefenseSpellDirectorHost["save"],
    player: player as unknown as DefenseSpellDirectorHost["player"],
    enemies: [],
    projectiles: [],
    targeting: {
      focusEnemyId: null,
      setFocusEnemy: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["targeting"],
    spellBar: {} as DefenseSpellDirectorHost["spellBar"],
    castBar: {
      setVisible: vi.fn(),
      setPhase: vi.fn(),
      setProgress: vi.fn(),
      setWorldPosition: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["castBar"],
    groundReticle: {
      showAt: vi.fn(),
      hide: vi.fn(),
    } as unknown as DefenseSpellDirectorHost["groundReticle"],
    obstacleGroup: {} as Phaser.Physics.Arcade.StaticGroup,
    obstacleBlockers: [],
    spellChannelArea: null,
    spellGroundZones: [],
    pendingGroundCast: null,
    groundAim: null,
    groundAoeTelegraph: null,
    lingerAoeTelegraph: null,
    blizzardChannelFx: null,
    healChannelFx: null,
    coneOfFireIncinerateFx: null,
    castWindupFx: null,
    enemyIceRootFx: { tick: vi.fn(), reset: vi.fn() },
    enemyIceStunFx: { tick: vi.fn(), reset: vi.fn() },
    enemyBurnFx: { tick: vi.fn(), reset: vi.fn() },
    enemyBrittleFx: { tick: vi.fn(), reset: vi.fn() },
    enemyCurseFx: { tick: vi.fn(), reset: vi.fn() },
    channelAreaStarted: false,
    shadowformEndsAt: 0,
    shadowformStartedAt: 0,
    frostArmorEndsAt: 0,
    frostArmorStartedAt: 0,
    frostArmorChargesLeft: 0,
    frostArmorAbsorbPerCharge: 0,
    frostArmorShellFx: null,
    iceWallExpires: [],
    totems: [],
    wu: (n: number) => n,
    enemyTargets: () => [],
    resolveStrikeMode: () => "ranged" as const,
    flashNova: vi.fn(),
    nextProjectileId: () => "0",
    filterDeadEnemies: vi.fn(),
    timeNow: () => 0,
    delayedCall: vi.fn(),
    enemySpellStatus:
      {} as unknown as DefenseSpellDirectorHost["enemySpellStatus"],
    ...overrides,
  } as unknown as DefenseSpellDirectorHost;
}

describe("DefenseSpellDirector auto-cast target guard", () => {
  it("falls through cooldown and missing combat target to heal on slot three", () => {
    const spellCaster = new SpellCastController();
    vi.spyOn(spellCaster, "getCooldownRemaining").mockImplementation((id) =>
      id === "meteor" ? 5000 : 0,
    );
    const save = {
      buildings: {},
      spellBar: {
        slots: ["meteor", "fire_bolt", "heal", "", "", "", "", ""],
        autoCastSpellIds: ["meteor", "fire_bolt", "heal"],
      },
    };
    const director = new DefenseSpellDirector(
      spellDirectorTestHost({
        spellInputQueue: new SpellInputQueue(),
        spellCaster,
        save: save as unknown as DefenseSpellDirectorHost["save"],
        enemies: [],
      }),
    );
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).toHaveBeenCalledTimes(1);
    expect(beginSpy).toHaveBeenCalledWith("heal", "auto", 0, 0);
  });

  it("tries the next auto slot when the first cannot target yet", () => {
    const save = {
      buildings: {},
      spellBar: {
        slots: ["meteor", "heal", "", "", "", "", "", ""],
        autoCastSpellIds: ["meteor", "heal"],
      },
    };
    const director = new DefenseSpellDirector(
      spellDirectorTestHost({
        spellInputQueue: new SpellInputQueue(),
        spellCaster: new SpellCastController(),
        save: save as unknown as DefenseSpellDirectorHost["save"],
        enemies: [],
      }),
    );
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).toHaveBeenCalledWith("heal", "auto", 0, 0);
  });

  it("does not auto-cast ground AoE when no enemy is within place range plus radius", () => {
    const host = spellDirectorTestHost({
      spellInputQueue: new SpellInputQueue(),
      spellCaster: new SpellCastController(),
    });
    const director = new DefenseSpellDirector(host);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).not.toHaveBeenCalled();
    expect(host.groundAim).toBeNull();
  });

  it("casts ground AoE when a combat target exists", () => {
    const host = spellDirectorTestHost({
      spellInputQueue: new SpellInputQueue(),
      spellCaster: new SpellCastController(),
      enemies: [
        {
          id: "e1",
          sprite: { x: 100, y: 0, displayWidth: 40 },
          damageable: { alive: true },
        },
      ] as unknown as DefenseSpellDirectorHost["enemies"],
    });
    const director = new DefenseSpellDirector(host);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).toHaveBeenCalledWith("meteor", "auto", 0, 0);
    expect(host.groundAim).toEqual({ x: 100, y: 0 });
  });

  it("auto-casts flamestrike on nearest enemy in ground range", () => {
    const save = {
      buildings: {},
      spellBar: {
        slots: ["flamestrike", "", "", "", "", "", "", ""],
        autoCastSpellIds: ["flamestrike"],
      },
    };
    const host = spellDirectorTestHost({
      spellInputQueue: new SpellInputQueue(),
      spellCaster: new SpellCastController(),
      save: save as unknown as DefenseSpellDirectorHost["save"],
      enemies: [
        {
          id: "e1",
          sprite: { x: 0, y: 90, displayWidth: 40 },
          damageable: { alive: true },
        },
        {
          id: "e2",
          sprite: { x: 180, y: 0, displayWidth: 40 },
          damageable: { alive: true },
        },
      ] as unknown as DefenseSpellDirectorHost["enemies"],
    });
    const director = new DefenseSpellDirector(host);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).toHaveBeenCalledWith("flamestrike", "auto", 0, 0);
    expect(host.groundAim).toEqual({ x: 0, y: 90 });
  });

  it("does not auto-cast ground AoE when the only enemy is beyond place range plus blast radius", () => {
    const host = spellDirectorTestHost({
      spellInputQueue: new SpellInputQueue(),
      spellCaster: new SpellCastController(),
      enemies: [
        {
          id: "e1",
          sprite: { x: 500, y: 0, displayWidth: 40 },
          damageable: { alive: true },
        },
      ] as unknown as DefenseSpellDirectorHost["enemies"],
    });
    const director = new DefenseSpellDirector(host);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).not.toHaveBeenCalled();
  });

  it("auto-casts ground AoE toward max range when enemy is beyond ground max but inside reach plus radius", () => {
    const reach = GROUND_MAX_RANGE_WU + GROUND_BLAST_RADIUS_WU;
    const host = spellDirectorTestHost({
      spellInputQueue: new SpellInputQueue(),
      spellCaster: new SpellCastController(),
      enemies: [
        {
          id: "e1",
          sprite: { x: reach - 10, y: 0, displayWidth: 40 },
          damageable: { alive: true },
        },
      ] as unknown as DefenseSpellDirectorHost["enemies"],
    });
    const director = new DefenseSpellDirector(host);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).toHaveBeenCalledWith("meteor", "auto", 0, 0);
    expect(host.groundAim?.x).toBeCloseTo(GROUND_MAX_RANGE_WU, 5);
    expect(host.groundAim?.y).toBeCloseTo(0, 5);
  });

  it("auto-casts the water totem toward the nearest enemy in the ranged band", () => {
    const save = {
      buildings: {},
      spellBar: {
        slots: ["water_totem", "", "", "", "", "", "", ""],
        autoCastSpellIds: ["water_totem"],
      },
    };
    const faceToward = vi.fn();
    const setFocusEnemy = vi.fn();
    const host = spellDirectorTestHost({
      spellInputQueue: new SpellInputQueue(),
      spellCaster: new SpellCastController(),
      save: save as unknown as DefenseSpellDirectorHost["save"],
      enemies: [
        {
          id: "e1",
          sprite: { x: 120, y: 40, displayWidth: 40 },
          damageable: { alive: true },
        },
      ] as unknown as DefenseSpellDirectorHost["enemies"],
      player: {
        canAttack: () => true,
        mode: "auto" as const,
        sprite: { x: 0, y: 0, setVelocity: vi.fn() },
        getFacingAngle: () => 0,
        faceToward,
        showInstantCast: vi.fn(),
      } as unknown as DefenseSpellDirectorHost["player"],
      targeting: {
        focusEnemyId: null,
        setFocusEnemy,
        facingTarget: vi.fn(),
      } as unknown as DefenseSpellDirectorHost["targeting"],
    });
    const director = new DefenseSpellDirector(host);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).toHaveBeenCalledWith("water_totem", "auto", 0, 0);
    expect(setFocusEnemy).toHaveBeenCalledWith("e1");
    expect(faceToward).toHaveBeenCalledWith(120, 40);
  });

  it("does not auto-cast nova until an enemy is inside blast radius", () => {
    const save = {
      buildings: {},
      spellBar: {
        slots: ["fire_nova", "", "", "", "", "", "", ""],
        autoCastSpellIds: ["fire_nova"],
      },
    };
    const director = new DefenseSpellDirector(
      spellDirectorTestHost({
        spellInputQueue: new SpellInputQueue(),
        spellCaster: new SpellCastController(),
        save: save as unknown as DefenseSpellDirectorHost["save"],
      }),
    );
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).not.toHaveBeenCalled();
  });

  it("auto-casts nova when an enemy is within blast radius", () => {
    const save = {
      buildings: {},
      spellBar: {
        slots: ["fire_nova", "", "", "", "", "", "", ""],
        autoCastSpellIds: ["fire_nova"],
      },
    };
    const faceToward = vi.fn();
    const director = new DefenseSpellDirector(
      spellDirectorTestHost({
        spellInputQueue: new SpellInputQueue(),
        spellCaster: new SpellCastController(),
        save: save as unknown as DefenseSpellDirectorHost["save"],
        enemies: [
          {
            id: "e1",
            sprite: { x: 50, y: 0, displayWidth: 40 },
            damageable: { alive: true },
          },
        ] as unknown as DefenseSpellDirectorHost["enemies"],
        player: {
          canAttack: () => true,
          mode: "auto" as const,
          sprite: { x: 0, y: 0, setVelocity: vi.fn() },
          getFacingAngle: () => 0,
          faceToward,
          showInstantCast: vi.fn(),
        } as unknown as DefenseSpellDirectorHost["player"],
      }),
    );
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);

    expect(beginSpy).toHaveBeenCalledWith("fire_nova", "auto", 0, 0);
    expect(faceToward).toHaveBeenCalledWith(50, 0);
  });
});

describe("DefenseSpellDirector manual vs auto-cast ground reach", () => {
  it("tap-casts meteor with no enemies while auto-cast waits for reach", () => {
    const host = spellDirectorTestHost({
      spellInputQueue: new SpellInputQueue(),
      spellCaster: new SpellCastController(),
      enemies: [],
    });
    const director = new DefenseSpellDirector(host);
    const beginSpy = vi
      .spyOn(director, "beginSpellCast")
      .mockImplementation(() => {});

    director.tryAutoCastSpells(0, 0);
    expect(beginSpy).not.toHaveBeenCalled();

    director.onSpellCastRequest("meteor");
    expect(beginSpy).toHaveBeenCalledWith("meteor", "manual", 0, 0);
    expect(host.groundAim).not.toBeNull();
    expect(host.pendingGroundCast).toBeNull();
  });
});
