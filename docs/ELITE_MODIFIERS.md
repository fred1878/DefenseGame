# Elite modifiers

A wave group at or above `waves.eliteHpMul` spawns as an elite. Each elite
group also gets one modifier. The modifier comes from the group key
(`textureKey|hpMul|damageMul`), so every enemy in that group carries the same
one for the whole night. It shows in the nameplate: "Elite Armored Grunt".

Data lives in `enemies.json` only through the group's `hpMul`; modifiers are
picked in code (`src/core/eliteModifiers.ts`), so wave rows and their review
table are unchanged.

## Implemented

| Modifier | Effect | Lever |
| --- | --- | --- |
| Armored | Takes 25% less damage from every source. | `damageable.damageTakenMult` (0.75) |
| Swift | Moves 20% faster, dashes included. | `enemy.speedWu` × 1.2 |
| Volatile | Explodes on death: 18 damage inside 60 WU. | death blast in the spawner host |

## Drafted, not implemented

These need a code path that does not exist yet. Each one is a small, contained
piece of work.

1. **Frenzied** — attacks 25% faster. Scale the kit's `cooldownMs` at spawn.
   Needs attack timing to read a per-enemy multiplier, not the row value.
2. **Spellward** — takes 25% less damage from spells and spell procs. Needs a
   type/delivery check in hit mitigation, so weapons still hit full.
3. **Vampiric** — heals itself for 20% of the damage it deals to the player.
   Needs a heal path on enemy health (`onHealed` exists for allies only).
4. **Last Stand** — below 35% HP it gains 30% speed and 15% attack speed.
   Needs the hp-ratio check in the speed/timing read.
5. **Cursed** — on death, slows the player for 2 s. Reuses the spell status map
   and the frost slow effect; needs an enemy-to-player status call.
6. **Phasing** — walks through obstacles but not the wall. Needs the nav cost to
   treat static obstacles as passable for this enemy only.

## Balance notes

- Pick one modifier per group, never two. Stacking Armored and Swift on one
  body makes the night's counterplay unclear.
- Volatile adds burst to a body the player must kill anyway; keep its damage
  below the line's own hit so it reads as a consequence, not a second enemy.
- Armored and Swift both raise effective HP or pressure by about 25–33%. Check
  the night's challenge rating after adding them to a group, not before.
