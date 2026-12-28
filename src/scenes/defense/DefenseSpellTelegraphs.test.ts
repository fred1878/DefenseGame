import { afterAll, describe, expect, it, vi } from "vitest";
import {
  getSpellCatalog,
  setSpellCatalog,
  type SpellDefinition,
} from "../../content/spells";
import { asScene, fakeScene } from "../../test/fakeScene";
import type { DefenseSpellDirectorHost } from "./DefenseSpellDirector";
import {
  syncDefenseCastWindupFx,
  syncDefenseConeOfFireIncinerateFx,
  syncDefenseGroundCastTelegraphs,
  syncDefenseHealChannelFx,
} from "./DefenseSpellTelegraphs";

const METEOR: SpellDefinition = {
  id: "meteor",
  name: "Meteor",
  shortLabel: "Met",
  mechanicType: "blast",
  castableInDefense: true,
  implementationPhase: 4,
  cooldownMs: 20000,
  channelMs: 0,
  castMs: 900,
  baseDamage: 72,
  blastRadiusWu: 100,
  damageType: "fire",
  targetMode: "ground",
  groundTargetMaxRangeWu: 240,
  blastKnockbackWu: 0,
  iconFile: "meteor.png",
};

const CONE: SpellDefinition = {
  ...METEOR,
  id: "cone_of_fire",
  name: "Cone of Fire",
  shortLabel: "CoF",
  mechanicType: "channeled_cone",
  channelMs: 1200,
  coneRangeWu: 160,
  coneArcDeg: 60,
};

const CATALOG_BEFORE = getSpellCatalog();
setSpellCatalog([METEOR, CONE]);
afterAll(() => setSpellCatalog(CATALOG_BEFORE));

function host(patch: Partial<DefenseSpellDirectorHost> = {}) {
  return {
    scene: asScene(fakeScene()),
    wu: (n: number) => n,
    groundReticle: { showAt: vi.fn(), hide: vi.fn() },
    maskWorldObject: vi.fn(),
    groundAoeTelegraph: null,
    blizzardChannelFx: null,
    healChannelFx: null,
    spellChannelArea: null,
    groundAim: null,
    player: { getFacingAngle: () => 0.5, sprite: { x: 0, y: 0 } },
    coneOfFireIncinerateFx: null,
    ...patch,
  } as unknown as DefenseSpellDirectorHost;
}

const defaultGroundTarget = () => ({ x: 7, y: 8 });

describe("syncDefenseGroundCastTelegraphs", () => {
  it("falls back to the supplied ground target when nothing is aimed", () => {
    const h = host();
    syncDefenseGroundCastTelegraphs(
      h,
      METEOR,
      "windup",
      0.25,
      16,
      defaultGroundTarget,
    );
    expect(h.groundReticle.showAt).toHaveBeenCalledWith(
      7,
      8,
      expect.any(Number),
      expect.anything(),
    );
  });

  it("stops the blizzard channel once the phase is not its own", () => {
    const stop = vi.fn();
    const h = host({ blizzardChannelFx: { stop } as never });
    syncDefenseGroundCastTelegraphs(
      h,
      METEOR,
      "windup",
      0.25,
      16,
      defaultGroundTarget,
    );
    expect(stop).toHaveBeenCalled();
  });
});

describe("syncDefenseHealChannelFx", () => {
  it("fades a heal channel left over from another spell", () => {
    const fadeOut = vi.fn();
    const h = host({ healChannelFx: { fadeOut } as never });
    syncDefenseHealChannelFx(h, METEOR, "windup", 1, 2);
    expect(fadeOut).toHaveBeenCalled();
    expect(h.healChannelFx).toBeNull();
  });
});

describe("syncDefenseCastWindupFx", () => {
  it("stops the windup FX instead of throwing when its texture is missing", () => {
    const stop = vi.fn();
    const h = host({ castWindupFx: { stop, follow: vi.fn() } as never });
    syncDefenseCastWindupFx(h, METEOR, "windup", 1, 2);
    expect(stop).toHaveBeenCalled();
    expect(h.castWindupFx).toBeNull();
  });
});

describe("syncDefenseConeOfFireIncinerateFx", () => {
  it("draws nothing for a cone spell outside its channel", () => {
    const facing = vi.fn(() => 0.5);
    const h = host({
      player: { getFacingAngle: facing, sprite: { x: 0, y: 0 } } as never,
    });
    syncDefenseConeOfFireIncinerateFx(h, CONE, "windup", 1, 2);
    expect(facing).not.toHaveBeenCalled();
    expect(h.coneOfFireIncinerateFx).toBeNull();
  });
});
