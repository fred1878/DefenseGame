import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import {
  resumeDefenseMovementFromStick,
  spawnDefensePostChannelLinger,
  startDefenseChanneledGroundZone,
  updateDefenseSpellChanneling,
} from "./DefenseSpellChannel";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";

/** Host with just the fields the channel helpers read. */
function host(): DefenseSpellDirectorHost {
  const scene = asScene(fakeScene({}));
  scene.registry.get = () => 1;
  return {
    scene,
    player: {
      sprite: { x: 10, y: 20, setVelocity: vi.fn() },
      getFacingAngle: () => 0,
      faceToward: vi.fn(),
      setVelocityFromStick: vi.fn(),
      damageable: { hp: 50, maxHp: 100, alive: true },
    },
    enemies: [],
    projectiles: [],
    targeting: { facingTarget: vi.fn(() => undefined) },
    spellCaster: { isChanneling: () => false, castAllowsMovement: () => false },
    enemySpellStatus: { applyDot: vi.fn() },
    castBar: {
      setVisible: vi.fn(),
      setPhase: vi.fn(),
      setWorldPosition: vi.fn(),
      setProgress: vi.fn(),
    },
    obstacleBlockers: [],
    spellChannelArea: null,
    spellGroundZones: [],
    channelAreaStarted: false,
    iceWallExpires: [],
    totems: [],
    wu: (n: number) => n,
    enemyTargets: () => [],
    flashNova: vi.fn(),
    nextProjectileId: () => "0",
    filterDeadEnemies: vi.fn(),
    timeNow: () => 0,
    maskWorldObject: vi.fn(),
    lingerAoeTelegraph: null,
  } as unknown as DefenseSpellDirectorHost;
}

/** Ground channel whose burst is not fire, so the whoosh stays quiet. */
function areaDef(over: Partial<SpellDefinition> = {}): SpellDefinition {
  return {
    id: "cinder_field",
    name: "Cinder Field",
    shortLabel: "Cinder",
    mechanicType: "channeled_area",
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 0,
    channelMs: 1000,
    channelTickMs: 250,
    baseDamage: 40,
    blastRadiusWu: 60,
    damageType: "frost",
    iconFile: "cinder_field.png",
    ...over,
  } as SpellDefinition;
}

/** A director whose channel bookkeeping is recordable. */
function director() {
  return {
    channelTicks: {
      flushCone: vi.fn(() => 0),
      flushHeal: vi.fn(),
      tickConeDuringChannel: vi.fn(() => 0),
      tickHealDuringChannel: vi.fn(),
      reset: vi.fn(),
    },
    syncGroundCastTelegraphs: vi.fn(),
    startChanneledGroundZone: vi.fn(),
    clearGroundCastTelegraphs: vi.fn(),
    clearSpellChannelState: vi.fn(),
    resolveSpellEffect: vi.fn(),
    spawnPostChannelLinger: vi.fn(),
    pulseImpactAoeTelegraph: vi.fn(),
    resumeMovementFromStick: vi.fn(),
  };
}

describe("resumeDefenseMovementFromStick without a melee target", () => {
  it("still frees the stick when the facing ring is empty", () => {
    const h = host();
    resumeDefenseMovementFromStick(h, { x: 0, y: 1 }, () => true);
    expect(h.player.setVelocityFromStick).toHaveBeenCalledWith(
      0,
      1,
      expect.any(Number),
      { lockMeleeAim: true },
    );
    expect(h.player.faceToward).not.toHaveBeenCalled();
  });
});

describe("startDefenseChanneledGroundZone", () => {
  it("centres an un-aimed ground channel on the player", () => {
    const h = host();
    startDefenseChanneledGroundZone(h, areaDef(), 1);
    // No channel area yet: the zone opens under the caster, not at (0, 0).
    expect(h.spellGroundZones).toHaveLength(1);
    expect(h.channelAreaStarted).toBe(true);
    expect(h.flashNova).toHaveBeenCalledWith(10, 20, expect.any(Number), {
      blastTextureKey: expect.any(String),
    });
  });

  it("does nothing once the zone already started", () => {
    const h = host();
    h.channelAreaStarted = true;
    startDefenseChanneledGroundZone(h, areaDef(), 1);
    expect(h.spellGroundZones).toHaveLength(0);
  });
});

describe("spawnDefensePostChannelLinger", () => {
  it("leaves a fire linger of a spell that is not flamestrike as telegraph + zone", () => {
    const h = host();
    h.spellChannelArea = { x: 30, y: 40 };
    const clear = vi.fn();
    spawnDefensePostChannelLinger(
      h,
      areaDef({ id: "ember_ring", lingerMs: 600, damageType: "fire" }),
      1,
      clear,
    );
    expect(h.spellGroundZones).toHaveLength(1);
    expect(clear).toHaveBeenCalled();
    expect(h.lingerAoeTelegraph).not.toBeNull();
    expect(h.flashNova).toHaveBeenCalledWith(30, 40, expect.any(Number), {
      blastTextureKey: expect.any(String),
    });
  });

  it("skips the whoosh for a linger that is not fire", () => {
    const h = host();
    const clear = vi.fn();
    spawnDefensePostChannelLinger(
      h,
      areaDef({ id: "frost_ring", lingerMs: 600 }),
      1,
      clear,
    );
    expect(h.spellGroundZones).toHaveLength(1);
    expect(clear).toHaveBeenCalled();
  });
});

describe("updateDefenseSpellChanneling completion", () => {
  it("resumes stick movement when a manual channel completes under a push", () => {
    const h = host();
    const def = areaDef();
    h.spellCaster = {
      isChanneling: () => true,
      castAllowsMovement: () => false,
      getActiveSpellId: () => def.id,
      getCastPhase: () => "channeling",
      updateChannel: () => ({
        type: "completed",
        def,
        inputMode: "manual",
        progress: 1,
        spellId: def.id,
      }),
    } as unknown as DefenseSpellDirectorHost["spellCaster"];
    const d = director();
    updateDefenseSpellChanneling(
      h,
      d as unknown as Parameters<typeof updateDefenseSpellChanneling>[1],
      16,
      { x: 1, y: 0 },
      () => false,
    );
    expect(d.resolveSpellEffect).toHaveBeenCalledWith(def);
    expect(d.spawnPostChannelLinger).toHaveBeenCalledWith(def);
    expect(d.resumeMovementFromStick).toHaveBeenCalledWith(
      { x: 1, y: 0 },
      expect.any(Function),
    );
  });

  it("does nothing when the caster reports an idle update while still channeling", () => {
    const h = host();
    h.spellCaster = {
      isChanneling: () => true,
      castAllowsMovement: () => false,
      getActiveSpellId: () => null,
      getCastPhase: () => "windup",
      updateChannel: () => ({ type: "idle" }),
    } as unknown as DefenseSpellDirectorHost["spellCaster"];
    const d = director();
    updateDefenseSpellChanneling(
      h,
      d as unknown as Parameters<typeof updateDefenseSpellChanneling>[1],
      16,
      { x: 1, y: 0 },
      () => false,
    );
    expect(d.resolveSpellEffect).not.toHaveBeenCalled();
    expect(d.resumeMovementFromStick).not.toHaveBeenCalled();
    expect(h.castBar.setVisible).not.toHaveBeenCalled();
  });

  it("keeps the caster still when a manual channel ends with the stick at rest", () => {
    const h = host();
    const def = areaDef();
    h.spellCaster = {
      isChanneling: () => true,
      castAllowsMovement: () => false,
      getActiveSpellId: () => def.id,
      getCastPhase: () => "channeling",
      updateChannel: () => ({
        type: "completed",
        def,
        inputMode: "manual",
        progress: 1,
        spellId: def.id,
      }),
    } as unknown as DefenseSpellDirectorHost["spellCaster"];
    const d = director();
    updateDefenseSpellChanneling(
      h,
      d as unknown as Parameters<typeof updateDefenseSpellChanneling>[1],
      16,
      { x: 0, y: 0 },
      () => false,
    );
    expect(d.resumeMovementFromStick).not.toHaveBeenCalled();
  });

  it("lets a moving cast keep walking instead of zeroing velocity", () => {
    const h = host();
    h.spellCaster = {
      isChanneling: () => true,
      castAllowsMovement: () => true,
      getActiveSpellId: () => null,
      getCastPhase: () => "windup",
      updateChannel: () => ({ type: "idle" }),
    } as unknown as DefenseSpellDirectorHost["spellCaster"];
    const d = director();
    updateDefenseSpellChanneling(
      h,
      d as unknown as Parameters<typeof updateDefenseSpellChanneling>[1],
      16,
      { x: 1, y: 0 },
      () => false,
    );
    expect(h.player.sprite.setVelocity).not.toHaveBeenCalled();
  });
});
