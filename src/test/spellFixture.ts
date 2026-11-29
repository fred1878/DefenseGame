/** Inline spell rows for the spell unit tests (not `public/data/spells.json`). */
import type { SpellDefinition } from "../content/spells";

function spell(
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

/** Channeled fire cone: 3 × 250 ms ticks with a fire DoT on hit. */
export const coneOfFireFixture = (): SpellDefinition =>
  spell({
    id: "cone_of_fire",
    name: "Cone Of Fire",
    shortLabel: "Cone",
    mechanicType: "channeled_cone",
    implementationPhase: 3,
    cooldownMs: 6000,
    channelMs: 750,
    channelTickMs: 250,
    baseDamage: 72,
    coneRangeWu: 220,
    coneArcDeg: 72,
    damageFlavor: "fire",
    knockbackWu: 80,
    onHit: { dotDps: 5, dotMs: 5000 },
  });

/** Ground-aim spells the director tap-casts, plus a plain projectile. */
export const groundSpellFixture = (): SpellDefinition[] => [
  spell({
    id: "blizzard",
    name: "Blizzard",
    shortLabel: "Bliz",
    mechanicType: "channeled",
    implementationPhase: 4,
    cooldownMs: 1500,
    channelMs: 4000,
    castMs: 200,
    channelTickMs: 250,
    baseDamage: 64,
    blastRadiusWu: 80,
    damageFlavor: "frost",
    targetMode: "ground",
    groundTargetMaxRangeWu: 270,
  }),
  spell({
    id: "meteor",
    name: "Meteor",
    shortLabel: "Met",
    mechanicType: "blast",
    implementationPhase: 4,
    cooldownMs: 20000,
    castMs: 1100,
    baseDamage: 50,
    blastRadiusWu: 44,
    damageFlavor: "fire",
    targetMode: "ground",
    groundTargetMaxRangeWu: 280,
    blastKnockbackWu: 400,
  }),
  spell({
    id: "flamestrike",
    name: "Flamestrike",
    shortLabel: "Strike",
    mechanicType: "blast",
    implementationPhase: 4,
    cooldownMs: 8500,
    castMs: 850,
    baseDamage: 40,
    blastRadiusWu: 78,
    damageFlavor: "fire",
    targetMode: "ground",
    groundTargetMaxRangeWu: 240,
    blastKnockbackWu: 0,
  }),
  spell({
    id: "fire_blast",
    name: "Fire Blast",
    shortLabel: "Blast",
    mechanicType: "blast",
    implementationPhase: 3,
    cooldownMs: 10000,
    baseDamage: 35,
    blastRadiusWu: 72,
    damageFlavor: "fire",
    targetMode: "ground",
    groundTargetMaxRangeWu: 240,
    blastKnockbackWu: 300,
  }),
  spell({
    id: "fire_bolt",
    name: "Fire Bolt",
    shortLabel: "Fire",
    mechanicType: "projectile",
    baseDamage: 40,
    projectileSpeedWu: 320,
    projectileMaxTravelWu: 340,
    damageFlavor: "fire",
    castMs: 800,
    knockbackWu: 70,
  }),
];
