import { describe, expect, it, vi } from "vitest";
import type { SpellDefinition } from "../content/spells";
import {
  FIRE_WHOOSH_SFX_KEY,
  playFireWhooshSfx,
  spellPlaysFireWhooshOnChanneledAreaStart,
  spellPlaysFireWhooshOnChanneledConeTick,
  spellPlaysFireWhooshOnChannelLinger,
  spellPlaysFireWhooshOnResolve,
} from "./fireWhooshSfx";

/**
 * Inline rows: these hooks read only the id, `damageType`, `mechanicType` and
 * `lingerMs`, so the test never pins a row from `public/data/spells.json`.
 */
function spell(
  id: string,
  damageType: SpellDefinition["damageType"],
  mechanicType: SpellDefinition["mechanicType"],
  lingerMs?: number,
): SpellDefinition {
  return {
    id,
    name: id,
    shortLabel: id.slice(0, 4),
    mechanicType,
    castableInDefense: true,
    implementationPhase: 1,
    cooldownMs: 1000,
    channelMs: 0,
    iconFile: `${id}.png`,
    ...(damageType === undefined ? {} : { damageType }),
    ...(lingerMs === undefined ? {} : { lingerMs }),
  };
}

describe("fire whoosh spell hooks", () => {
  it("resolves fire nova, meteor, and combustion", () => {
    const rows = {
      fire_nova: "blast",
      meteor: "blast",
      combustion: "blast",
      fire_bolt: "projectile",
    } as const;
    for (const [id, mechanicType] of Object.entries(rows)) {
      expect(
        spellPlaysFireWhooshOnResolve(spell(id, "fire", mechanicType)),
        id,
      ).toBe(true);
    }
  });

  it("plays cone of fire whoosh on first channeled tick only", () => {
    const cone = spell("cone_of_fire", "fire", "channeled_cone");
    expect(spellPlaysFireWhooshOnResolve(cone)).toBe(false);
    expect(spellPlaysFireWhooshOnChanneledConeTick(cone, true)).toBe(true);
    expect(spellPlaysFireWhooshOnChanneledConeTick(cone, false)).toBe(false);
  });

  it("resolves flamestrike impact and lingers with ground fire whoosh", () => {
    const flamestrike = spell("flamestrike", "fire", "blast", 3000);
    expect(spellPlaysFireWhooshOnResolve(flamestrike)).toBe(true);
    expect(spellPlaysFireWhooshOnChanneledAreaStart(flamestrike)).toBe(false);
    expect(spellPlaysFireWhooshOnChannelLinger(flamestrike)).toBe(true);
  });

  it("skips non-fire spells", () => {
    expect(
      spellPlaysFireWhooshOnResolve(spell("ice_bolt", "frost", "projectile")),
    ).toBe(false);
    expect(
      spellPlaysFireWhooshOnResolve(spell("blizzard", "frost", "channeled")),
    ).toBe(false);
  });
});

describe("playFireWhooshSfx", () => {
  it("plays when the clip is preloaded", () => {
    const play = vi.fn();
    const scene = {
      cache: { audio: { exists: vi.fn(() => true) } },
      sound: { play },
    } as unknown as import("phaser").Scene;
    playFireWhooshSfx(scene);
    expect(play).toHaveBeenCalledWith(
      FIRE_WHOOSH_SFX_KEY,
      expect.objectContaining({ volume: expect.any(Number) }),
    );
  });

  it("no-ops when missing from cache", () => {
    const play = vi.fn();
    const scene = {
      cache: { audio: { exists: vi.fn(() => false) } },
      sound: { play },
    } as unknown as import("phaser").Scene;
    playFireWhooshSfx(scene);
    expect(play).not.toHaveBeenCalled();
  });
});

describe("spellPlaysFireWhooshOnChannelLinger leftover branches", () => {
  it("is false for fire spells that omit lingerMs", () => {
    const fire = {
      id: "fire_bolt",
      name: "Fire Bolt",
      mechanicType: "projectile",
      castableInDefense: true,
      damageType: "fire",
    } as SpellDefinition;
    expect(spellPlaysFireWhooshOnChannelLinger(fire)).toBe(false);
  });
});
