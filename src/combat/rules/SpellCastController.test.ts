import { describe, expect, it } from "vitest";
import { spellById } from "../../content/spells";
import { spellCastMs } from "../../content/spellTargeting";
import type { Damageable } from "./DamageSystem";
import { applyChanneledHeal } from "./SpellEffects";
import { SpellCastController } from "./SpellCastController";

describe("SpellCastController", () => {
  it("does not interrupt windup while stick matches cast-start deflection", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("fire_bolt", "manual", 0.5, 0)).toBe("windup");
    expect(c.updateChannel(16, 0.5, 0).type).toBe("windup");
    expect(c.isChanneling()).toBe(true);
  });

  it("reports the length of the phase the cast bar shows", () => {
    const c = new SpellCastController();
    expect(c.getCastPhaseMs()).toBe(0);
    expect(c.tryBeginCast("meteor")).toBe("windup");
    expect(c.getCastPhaseMs()).toBe(spellCastMs(spellById("meteor")!));

    const channel = new SpellCastController();
    expect(channel.tryBeginCast("heal")).toBe("channel");
    expect(channel.getCastPhaseMs()).toBe(spellById("heal")!.channelMs);
  });

  it("clears every spell cooldown on reset (Stutter)", () => {
    const c = new SpellCastController();
    // A channel arms its cooldown when the channel begins.
    expect(c.tryBeginCast("heal", "manual", 0, 0)).toBe("channel");
    expect(c.getCooldownRemaining("heal")).toBeGreaterThan(0);
    c.resetCooldowns();
    expect(c.getCooldownRemaining("heal")).toBe(0);
  });

  it("does not interrupt channel when stick is released from cast-start deflection", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("heal", "manual", 0.6, 0)).toBe("channel");
    expect(c.updateChannel(100, 0, 0).type).toBe("channeling");
    expect(c.isChanneling()).toBe(true);
  });

  it("does not interrupt windup when stick eases on the same bearing", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("fire_bolt", "manual", 0.6, 0)).toBe("windup");
    expect(c.updateChannel(16, 0.2, 0).type).toBe("windup");
    expect(c.isChanneling()).toBe(true);
  });

  it("interrupts channel when stick aim changes from cast-start bearing", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("heal", "manual", 0.6, 0)).toBe("channel");
    expect(c.updateChannel(10, 0, 0.6).type).toBe("interrupted");
    expect(c.isChanneling()).toBe(false);
  });

  it("does not interrupt Swing's windup when the stick aim changes", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("swing", "manual", 0.6, 0)).toBe("windup");
    expect(c.updateChannel(150, 0, 0.6).type).toBe("completed");
    expect(c.isChanneling()).toBe(false);
  });

  it("lets a moving cast (Shadow Bolt) keep its windup while the stick turns", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("shadow_bolt", "manual", 0.6, 0)).toBe("windup");
    expect(c.castAllowsMovement()).toBe(true);
    expect(c.castMoveSpeedPct()).toBe(55);
    expect(c.updateChannel(100, 0, 0.6).type).toBe("windup");
    expect(c.updateChannel(100, -0.6, 0).type).toBe("windup");
    const done = c.updateChannel(200, -0.6, 0);
    expect(done.type).toBe("completed");
    expect(c.isChanneling()).toBe(false);
    expect(c.castAllowsMovement()).toBe(false);
    expect(c.castMoveSpeedPct()).toBe(100);
  });

  it("reports a rooted windup as not allowing movement", () => {
    const c = new SpellCastController();
    expect(c.castAllowsMovement()).toBe(false);
    c.tryBeginCast("fire_bolt", "manual");
    expect(c.castAllowsMovement()).toBe(false);
    expect(c.castMoveSpeedPct()).toBe(100);
  });

  it("interrupts auto cast windup when stick moves", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("fire_bolt", "auto")).toBe("windup");
    const cut = c.updateChannel(50, 0.5, 0);
    expect(cut.type).toBe("interrupted");
    expect(c.isChanneling()).toBe(false);
  });

  it("interrupts auto channel when stick moves", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("heal", "auto")).toBe("channel");
    const mid = c.updateChannel(400, 0, 0);
    expect(mid.type).toBe("channeling");
    const cut = c.updateChannel(10, 0.5, 0);
    expect(cut.type).toBe("interrupted");
    expect(c.isChanneling()).toBe(false);
  });

  it("interrupts manual cast windup when stick moves", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("fire_bolt", "manual")).toBe("windup");
    const mid = c.updateChannel(50, 0, 0);
    expect(mid.type).toBe("windup");
    const cut = c.updateChannel(10, 0.5, 0);
    expect(cut.type).toBe("interrupted");
    expect(c.isChanneling()).toBe(false);
  });

  it("interrupts manual channel when stick moves and keeps armed cooldown", () => {
    const healDef = spellById("heal");
    const c = new SpellCastController();
    expect(c.tryBeginCast("heal", "manual")).toBe("channel");
    expect(c.getCooldownRemaining("heal")).toBe(healDef!.cooldownMs);
    expect(c.updateChannel(10, 0.5, 0).type).toBe("interrupted");
    expect(c.getCooldownRemaining("heal")).toBe(healDef!.cooldownMs);
  });

  it("completes windup-only meteor when still", () => {
    const c = new SpellCastController();
    c.tryBeginCast("meteor");
    expect(c.getCastPhase()).toBe("windup");
    const mid = c.updateChannel(500, 0, 0);
    expect(mid.type).toBe("windup");
    const done = c.updateChannel(800, 0, 0);
    expect(done.type).toBe("completed");
    if (done.type === "completed") expect(done.spellId).toBe("meteor");
  });

  it("reports channel phase after windup and on channel-only heal", () => {
    const heal = new SpellCastController();
    expect(heal.tryBeginCast("heal")).toBe("channel");
    expect(heal.getCastPhase()).toBe("channeling");

    const bliz = new SpellCastController();
    expect(bliz.tryBeginCast("blizzard")).toBe("windup");
    expect(bliz.getCastPhase()).toBe("windup");
    bliz.updateChannel(900, 0, 0);
    expect(bliz.getCastPhase()).toBe("channeling");
  });

  it("completes flamestrike after windup only (no channelMs)", () => {
    const def = spellById("flamestrike");
    const windupMs = def ? spellCastMs(def) : 0;
    expect(windupMs).toBeGreaterThan(0);
    const c = new SpellCastController();
    expect(c.tryBeginCast("flamestrike")).toBe("windup");
    const done = c.updateChannel(windupMs + 1, 0, 0);
    expect(done.type).toBe("completed");
    if (done.type === "completed") expect(done.spellId).toBe("flamestrike");
    expect(c.isChanneling()).toBe(false);
  });

  it("casts instant nova without channeling", () => {
    const c = new SpellCastController();
    const def = c.tryBeginCast("fire_nova");
    expect(def).not.toBe(false);
    expect(def).not.toBe("channel");
    expect(c.isChanneling()).toBe(false);
  });

  it("arms channeled spell cooldown when windup completes into channel (blizzard)", () => {
    const blizDef = spellById("blizzard");
    expect(blizDef?.channelMs).toBeGreaterThan(0);
    const windupMs = blizDef ? spellCastMs(blizDef) : 0;
    const c = new SpellCastController();
    expect(c.tryBeginCast("blizzard")).toBe("windup");
    expect(c.getCooldownRemaining("blizzard")).toBe(0);
    const entering = c.updateChannel(windupMs, 0, 0);
    expect(entering.type).toBe("channeling");
    expect(c.getCooldownRemaining("blizzard")).toBe(blizDef!.cooldownMs);
  });

  it("arms channeled spell cooldown at channel start on cast begin (heal, cone_of_fire)", () => {
    const healDef = spellById("heal");
    const coneDef = spellById("cone_of_fire");
    expect(healDef?.channelMs).toBeGreaterThan(0);
    expect(coneDef?.channelMs).toBeGreaterThan(0);

    const heal = new SpellCastController();
    expect(heal.tryBeginCast("heal")).toBe("channel");
    expect(heal.getCooldownRemaining("heal")).toBe(healDef!.cooldownMs);

    const cone = new SpellCastController();
    expect(cone.tryBeginCast("cone_of_fire")).toBe("channel");
    expect(cone.getCooldownRemaining("cone_of_fire")).toBe(coneDef!.cooldownMs);
  });

  it("leaves cooldown unarmed on windup interrupt but keeps it on channel interrupt", () => {
    const blizDef = spellById("blizzard");
    const windupMs = blizDef ? spellCastMs(blizDef) : 0;
    const windupCut = new SpellCastController();
    windupCut.tryBeginCast("blizzard", "auto");
    windupCut.updateChannel(windupMs - 50, 0, 0);
    expect(windupCut.updateChannel(10, 0.5, 0).type).toBe("interrupted");
    expect(windupCut.getCooldownRemaining("blizzard")).toBe(0);

    const healCd = spellById("heal")!.cooldownMs;
    const heal = new SpellCastController();
    heal.tryBeginCast("heal", "auto");
    expect(heal.getCooldownRemaining("heal")).toBe(healCd);
    expect(heal.updateChannel(10, 0.5, 0).type).toBe("interrupted");
    expect(heal.getCooldownRemaining("heal")).toBe(healCd);
  });

  it("ticks Blizzard cooldown during channel and does not reset on complete", () => {
    const blizDef = spellById("blizzard");
    expect(blizDef?.channelMs).toBeGreaterThan(0);
    const windupMs = spellCastMs(blizDef!);
    const channelMs = blizDef!.channelMs;
    const cdMs = blizDef!.cooldownMs;
    const c = new SpellCastController();
    c.tryBeginCast("blizzard");
    c.updateChannel(windupMs, 0, 0);
    expect(c.getCooldownRemaining("blizzard")).toBe(cdMs);
    const channelSlice = 600;
    c.updateChannel(channelSlice, 0, 0);
    c.tickCooldowns(channelSlice);
    const expectedRemaining = cdMs - channelSlice;
    expect(c.getCooldownRemaining("blizzard")).toBe(expectedRemaining);
    const done = c.updateChannel(channelMs - channelSlice + 1, 0, 0);
    expect(done.type).toBe("completed");
    expect(c.getCooldownRemaining("blizzard")).toBe(expectedRemaining);
  });

  it("ticks heal cooldown during channel and preserves elapsed CD on complete", () => {
    const healDef = spellById("heal");
    expect(healDef?.channelMs).toBeGreaterThan(0);
    const channelMs = healDef!.channelMs;
    const cdMs = healDef!.cooldownMs;
    const c = new SpellCastController();
    c.tryBeginCast("heal");
    expect(c.getCooldownRemaining("heal")).toBe(cdMs);
    const slice = 400;
    c.updateChannel(slice, 0, 0);
    c.tickCooldowns(slice);
    const expected = cdMs - slice;
    expect(c.getCooldownRemaining("heal")).toBe(expected);
    const done = c.updateChannel(channelMs - slice + 1, 0, 0);
    expect(done.type).toBe("completed");
    expect(c.getCooldownRemaining("heal")).toBe(expected);
  });

  it("completes flash_heal after windup only and starts cooldown", () => {
    const def = spellById("flash_heal");
    const windupMs = def ? spellCastMs(def) : 0;
    expect(windupMs).toBeGreaterThan(0);

    const c = new SpellCastController();
    expect(c.tryBeginCast("flash_heal")).toBe("windup");
    expect(c.getCastPhase()).toBe("windup");
    expect(c.getCastPhase()).not.toBe("channeling");

    const mid = c.updateChannel(windupMs - 1, 0, 0);
    expect(mid.type).toBe("windup");

    const done = c.updateChannel(2, 0, 0);
    expect(done.type).toBe("completed");
    if (done.type === "completed") {
      expect(done.spellId).toBe("flash_heal");
      const damageable: Damageable = {
        id: "player",
        hp: 10,
        maxHp: 100,
        alive: true,
        team: "player",
      };
      applyChanneledHeal(damageable, done.def);
      expect(damageable.hp).toBe(10 + (def?.healAmount ?? 0));
    }
    expect(c.isChanneling()).toBe(false);
    expect(c.getCooldownRemaining("flash_heal")).toBe(def!.cooldownMs);
  });
});

describe("SpellCastController idle and reject paths", () => {
  it("reports idle progress and phase when no spell is active", () => {
    const c = new SpellCastController();
    expect(c.getChannelProgress()).toBe(0);
    expect(c.getCastPhase()).toBeNull();
    expect(c.getActiveSpellId()).toBeNull();
    expect(c.updateChannel(16, 0, 0).type).toBe("idle");
  });

  it("rejects a missing spell, a second begin, and a cooling-down spell", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("missing_spell_id" as never, "manual", 0, 0)).toBe(
      false,
    );
    expect(c.tryBeginCast("fire_bolt", "manual", 1, 0)).toBe("windup");
    expect(c.getCastPhase()).toBe("windup");
    expect(c.tryBeginCast("heal", "manual", 0, 0)).toBe(false);
    // Instant nova arms cooldown immediately.
    const other = new SpellCastController();
    const begun = other.tryBeginCast("fire_nova", "manual", 0, 0);
    expect(begun).not.toBe(false);
    expect(other.tryBeginCast("fire_nova", "manual", 0, 0)).toBe(false);
    expect(other.getCooldownRemaining("fire_nova")).toBeGreaterThan(0);
    other.tickCooldowns(other.getCooldownRemaining("fire_nova"));
    expect(other.getCooldownRemaining("fire_nova")).toBe(0);
    expect(other.getCooldownRemaining("never-cast" as never)).toBe(0);
  });
});

describe("SpellCastController duration edge cases", () => {
  it("reports zero windup progress and a finished channel when durations are zero", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("heal", "manual", 0, 0)).toBe("channel");
    const box = c as unknown as {
      inChannel: boolean;
      windupDurationMs: number;
      channelDurationMs: number;
      activeSpellId: string | null;
    };
    box.inChannel = false;
    box.windupDurationMs = 0;
    expect(c.getChannelProgress()).toBe(0);
    expect(c.getCastPhase()).toBe("channeling");

    box.inChannel = true;
    box.channelDurationMs = 0;
    expect(c.getChannelProgress()).toBe(1);
    expect(c.getCastPhase()).toBe("channeling");
  });

  it("returns a null phase when an active spell has no windup or channel duration", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("heal", "manual", 0, 0)).toBe("channel");
    const box = c as unknown as {
      inChannel: boolean;
      windupDurationMs: number;
      channelDurationMs: number;
    };
    box.inChannel = false;
    box.windupDurationMs = 0;
    box.channelDurationMs = 0;
    expect(c.getCastPhase()).toBeNull();
  });
});

describe("SpellCastController input mode and cancel", () => {
  it("starts in auto mode and reports the mode used to begin a cast", () => {
    const c = new SpellCastController();
    expect(c.getCastInputMode()).toBe("auto");
    expect(c.tryBeginCast("heal", "manual", 0, 0)).toBe("channel");
    expect(c.getCastInputMode()).toBe("manual");
    expect(c.isChanneling()).toBe(true);
    c.cancelChannel();
    expect(c.isChanneling()).toBe(false);
    expect(c.getActiveSpellId()).toBeNull();
    expect(c.getCastInputMode()).toBe("auto");
  });
});

describe("SpellCastController leftover complete paths", () => {
  it("completes a windup-only cast as idle when the spell disappears", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("flash_heal", "manual", 0, 0)).not.toBe(false);
    const box = c as unknown as { activeSpellId: string | null };
    box.activeSpellId = "missing-spell";
    const result = c.updateChannel(10_000, 0, 0);
    expect(result.type).toBe("idle");
  });

  it("enters a channel without arming cooldown when the spell is missing", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("blizzard", "manual", 0, 0)).toBe("windup");
    const box = c as unknown as { activeSpellId: string | null };
    box.activeSpellId = "missing-spell";
    const mid = c.updateChannel(10_000, 0, 0);
    expect(mid.type === "channeling" || mid.type === "idle").toBe(true);
    expect(c.getCooldownRemaining("blizzard")).toBe(0);
    expect(c.getCooldownRemaining("missing-spell" as never)).toBe(0);
  });

  it("completes a channel as idle when the spell disappears mid-channel", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("heal", "manual", 0, 0)).toBe("channel");
    const box = c as unknown as { activeSpellId: string | null };
    box.activeSpellId = "missing-spell";
    expect(c.updateChannel(10_000, 0, 0).type).toBe("idle");
  });

  it("arms cooldown at channel end when the spell has no channelMs", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("flash_heal", "manual", 0, 0)).not.toBe(false);
    const box = c as unknown as {
      inChannel: boolean;
      channelDurationMs: number;
      windupDurationMs: number;
      windupElapsedMs: number;
    };
    box.inChannel = true;
    box.channelDurationMs = 40;
    box.windupDurationMs = 0;
    box.windupElapsedMs = 0;
    const result = c.updateChannel(80, 0, 0);
    expect(result.type).toBe("completed");
    expect(c.getCooldownRemaining("flash_heal")).toBeGreaterThan(0);
  });

  it("does not arm cooldown when entering a channel whose def has no channelMs", () => {
    const c = new SpellCastController();
    expect(c.tryBeginCast("flash_heal", "manual", 0, 0)).not.toBe(false);
    const box = c as unknown as {
      inChannel: boolean;
      channelDurationMs: number;
      windupDurationMs: number;
      windupElapsedMs: number;
    };
    box.inChannel = false;
    box.windupDurationMs = 20;
    box.windupElapsedMs = 0;
    box.channelDurationMs = 80;
    c.updateChannel(40, 0, 0);
    // flash_heal.channelMs is 0, so armChannelStartCooldown is a no-op
    expect(c.getCooldownRemaining("flash_heal")).toBe(0);
  });

  it("drops an active cast on silence and ignores silence when idle", () => {
    const idle = new SpellCastController();
    idle.cancelForSilence();
    expect(idle.isChanneling()).toBe(false);

    const casting = new SpellCastController();
    expect(casting.tryBeginCast("heal", "manual")).toBe("channel");
    casting.cancelForSilence();
    expect(casting.isChanneling()).toBe(false);
    expect(casting.getCastPhase()).toBeNull();
  });

  it("skips cooldown when the zero-cooldown debug cheat is on", () => {
    const c = new SpellCastController({ zeroSpellCooldown: () => true });
    const def = spellById("fire_bolt");
    expect(def).toBeTruthy();
    expect(c.tryBeginCast("fire_bolt")).toBe("windup");
    expect(c.getCooldownRemaining("fire_bolt")).toBe(0);
    const done = c.updateChannel(spellCastMs(def!), 0, 0);
    expect(done.type).toBe("completed");
    expect(c.getCooldownRemaining("fire_bolt")).toBe(0);
    expect(c.tryBeginCast("fire_bolt")).toBe("windup");

    const channel = new SpellCastController({ zeroSpellCooldown: () => true });
    expect(channel.tryBeginCast("heal")).toBe("channel");
    expect(channel.getCooldownRemaining("heal")).toBe(0);
  });
});
