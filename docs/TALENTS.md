# Talents — trees, attunement and pacts

A talent screen opened from the **Talents** button in town. Data:
[`public/data/talents.json`](../public/data/talents.json) (fields in
[DATA_FIELDS.md](./DATA_FIELDS.md#talentsjson)). Code: `src/talents/` (rules,
text, runtime), `src/ui/panels/TalentPanel.ts` +
`src/ui/talentPanel/` (the screen and the pact web), and
`src/core/data/normalizeTalents.ts` (loading and checks).

## Rules

- **Vigils.** One vigil buys one rank. A new save starts with `startingPoints`;
  each campaign night won adds `pointsPerNightWon` and each night lost adds
  `pointsPerNightLost`. Endless and wave-planner runs give nothing. Saves made
  before talents existed get `startingPoints + (night − 1) × pointsPerNightWon`
  on load. The save version does not change.
- **Rows are global.** Station N opens when the save has spent `rowGates[N]`
  vigils *anywhere* — not in one tree. Splashing never blocks progress; only
  which nodes you can buy is limited. The tree cap is the ladder's top rung.
- **One board per tree.** A tree is a flat list of nodes on five stations; a
  station can hold one node or five, empty cells stay empty and nothing
  subdivides the board.
- **Chains are optional modifiers, never access.** A node may carry
  `requires: [{ node, minRank }]` pointing at a node in the same tree, on its
  own station or a lower one (Blood Fury sits beside Bloodletting at II and
  needs it). Every listed parent must be at its `minRank`; the normaliser
  rejects a parent on a station below the child and any dependency loop. Both
  the row gate and the chain must pass.
- **Pick one of two.** Nodes sharing a `group` on one station are exclusive:
  learning one locks the other. Stations III and V use this in all three trees.
- **Attunement** is free and derived: at ¼, ½ and ¾ of `treeCap` vigils spent
  in one tree (with a cap of 15: 4 / 8 / 12) the tree grants its next passive.
  A station V capstone additionally needs `capstoneAttunement` (attunement II)
  in its own tree, unless the node sets its own `attunement` (`0` opts out, as
  Ironclad does).
- **Pacts** are free and derived too. A pact is a pair of trees; its rank 1 / 2
  / 3 opens at `pactGates` (3 / 6 / 10) vigils in **each** of the two trees.
  Ranks escalate rather than stack — the current rank's effect is the one that
  applies.
- **Reset is free, always** — no gold, no cap, no cooldown. It needs a confirm
  tap. With `freeResetAfterLoss` on, a lost night also refunds every vigil, so
  a build is never punished twice.
- **Effects.** Talents go into the gear stat sum (`gearStatsFor` /
  `applyGearLoadout`), so combat, max HP, the Gear panel totals and the economy
  sim all include them. Only `spellCooldownPct` still has an `items.json`
  `statCaps` ceiling (99); every other stat is uncapped. Attunement and pacts
  use the same `StatBonus` vocabulary as nodes.
- **Behaviours.** A stat modifier is always on, which cannot express a parry or
  a stack that expires. Nodes (and, when needed, attunement tiers and pacts) may
  also carry `abilities`: `wideArcStacks`, `sweepingStrikes`, `riposte`,
  `riposteWard`, `hangOn`, `heavyBlow`, `flurryStacks`, `crushingBlow`,
  `momentumStacks`, `bloodthirst`. `talentAbilities()` collapses them into
  one runtime profile, `talentCombat` holds the per-fight state, and the melee
  hit path in the defense scene feeds them. Chances scale with rank; windows,
  cooldowns and caps do not. Flurry and momentum are stacking buffs, so they are
  not written twice: `talentStackBuffDefs()` hands their defs to the gear
  runtime, where `combat/rules/stackBuffs.ts` merges them with the item stacks of
  the same id (per-stack value, stack cap and window all add) and one
  melee hit / kill feeds both sources. Blade's flurry is melee only — it merges
  with melee item flurry and never with ranged flurry, which is a separate buff
  fed only by shots. See
  [DATA_FIELDS.md](./DATA_FIELDS.md#talentsjson).
- **Safety on load.** Saved ranks are dropped when their id is unknown, clamped
  to `maxRank`, then replayed station by station against the current tree. If
  any rank no longer fits (removed node, lowered `maxRank`, broken chain or
  pick-one clash), the whole tree is refunded, so vigils are never lost.

## Current content

Three trees ship (Blade, Marksman, Sorcery); the bar and the pact web are
written for more, and a new tree costs only data. Ten to twenty nodes per
tree, and a station row can hold up to five (Blade's and Sorcery's station IV
do).

### Blade — melee, armour, sustain

Two poles (Flurry and Heavy Swing), a third free node at III beside the
pick-one pair, and a row at IV that carries every choice into a follow-up.

| Station | Nodes |
|---------|-------|
| I | **Sharpened Edge** 3: +3 melee damage · **Footwork** 2: +4% move speed, +3% attack speed · **Thick Skin** 1: +4 armour |
| II | **Heavy Swing** 2: 15% chance for a heavy blow at +70% · **Flurry** 2: +2% attack speed per melee hit, 5 stacks, 4 s *(needs Footwork 2/2)* · **Bloodletting** 2: +2% lifesteal · **Blood Fury** 3: momentum, +3 attack speed per kill, 5 stacks, 6 s *(needs Bloodletting 1/2)* |
| III | **Wide Arc** 1: +30% swing arc, +5% melee damage per enemy hit · **Riposte** 1: +8 armour, a hit taken opens 0.5 s to answer with a 0.5 s stun · 2 s cooldown — those two are pick-one · **Weapon Mastery** 5: +2% melee range, no pick-one |
| IV | **Iron Hide** 2: +6 armour, +8 max HP · **Crushing Blow** 1: a heavy blow pushes 100% further and deals its damage to the bodies it throws into *(needs Heavy Swing 2/2)* · **Sweeping Strikes** 3: 15% chance to also strike an enemy in reach *(needs Wide Arc)* · **Counterguard** 1: 0.5 s invulnerable when an answer lands *(needs Riposte)* · **Bloodthirsty** 1: a kill adds 3 current and max HP for that fight *(needs Bloodletting 2/2)* |
| V | **Executioner** 1: +15% weapon damage, 15% stun 0.5 s · **Undying** 1: +5% lifesteal rising to ×2 at low health, +10 armour — pick one · **Ironclad** 3: +1 damage reduction per rank, applied after armour, no attunement gate (`attunement: 0`) *(needs Iron Hide 2/2)* |

Attunement: I +4 armour · II +10 max HP · III +6% weapon damage.

Blade is the only tree with parry state: a hit you take arms Riposte, and your
next melee hit inside 0.5 s stuns at 100% and (with Counterguard) makes you
invulnerable for 0.5 s. The window re-arms at most every 2 s, counted from the
hit that opened it. Flurry mirrors the item mechanic: each melee hit banks
attack speed, five stacks at most, four seconds each; Blood Fury is the same
idea off kills (momentum, six seconds a stack). Bloodthirsty's HP is a run-only
bonus (a fresh player starts every night); Ironclad's flat reduction comes off
every hit on the player after armour has taken its share. A Crushing Blow throw
hurts bodies frame by frame as the thrown enemy actually travels, not once at
the hit.

### Marksman — range, tempo, precision

| Station | Node A | Node B |
|---------|--------|--------|
| I | **Steady Aim** 3: +2 ranged damage | **Keen Eye** 2: +12% ranged range |
| II | **Quick Nock** 2: +5% attack speed | **Long Draw** 2: +2 ranged damage, +6% range |
| III (pick one) | **Frost Tips** 1: 30% chance to slow 30% for 1.5 s | **Piercing Shot** 1: +5 ranged damage, 15% chance to burn 3/s for 2 s |
| IV | **Deadeye** 2: +5% weapon damage | **Suppressing Fire** 2: +5% attack speed |
| V (pick one) | **Volley** 1: +15% attack speed, +6 ranged damage | **Hunter's Mark** 1: +12% weapon damage, +20% range |

Attunement: I +2 ranged damage · II +4% attack speed · III +5% weapon damage.

### Sorcery — spells, elements, cooldowns

Three elements on the board by II, a pick-one pair at III with Echo beside it,
one follow-up at IV for every choice made below, and three capstones at V.

| Station | Nodes |
|---------|-------|
| I | **Arcane Study** 3: +8% spell power · **Kindling** 2: +12% fire damage · **Frostbite** 2: +12% frost damage |
| II | **Focus** 2: −6% spell cooldowns · **Conduction** 2: +12% lightning damage · **Cinder** 2: +15% fire damage *(needs Kindling 2/2)* · **Runic Ward** 1: +10 max HP |
| III | **Deep Winter** 1: +25% frost damage · **Overcharge** 1: +25% lightning damage — those two are pick-one · **Echo** 2: 10% chance per rank for a spell to repeat at 50% power |
| IV | **Battle Trance** 2: +7% spell power · **Shatter** 1: +20% frost damage *(needs Deep Winter)* · **Surge** 1: +20% lightning damage *(needs Overcharge)* · **Emberheart** 1: +15% fire damage *(needs Cinder 2/2)* · **Quick Study** 2: −4% spell cooldowns *(needs Focus)* |
| V | **Meteor Storm** 1: +15% spell power, +30% Meteor damage · **Rimebind** 1: −10% cooldowns, +20% frost damage *(needs Deep Winter)* — pick one · **Archmage** 3: +4% spell power, −2% cooldowns, no pick-one |

Attunement: I +5% spell power · II −4% spell cooldowns · III +8% spell power.

Echo is the tree's runtime behaviour: a damaging or healing cast has a chance to
resolve a second time at half power, rolled per cast and independently of a gear
`spellEcho`, so both can fire on one cast. The chance scales with rank; the 50%
power does not. Every other Sorcery node is a stat, and frost/fire/lightning
bonuses multiply the spell's own element (`gearSpellDamageMult`).

### Pacts

| Pact | Pair | R1 (3 each) | R2 (6 each) | R3 (10 each) |
|------|------|-------------|-------------|--------------|
| **Skirmisher** | Blade + Marksman | +4% attack speed | +4% weapon damage | +6% weapon damage, +8% attack speed |
| **Spellblade** | Blade + Sorcery | +8% spell power, +4% lifesteal | 20% chance to burn 4/s for 2 s on hit | +12% spell power, +6% lifesteal |
| **Stormcaller** | Marksman + Sorcery | +2 ranged damage | +15% lightning damage | +10% spell power, +15% lightning damage |

## The screen

One tree per screen: a scrollable tree bar (name, points spent, attunement),
the vigil strip (`N VIGILS REMAINING · N SPENT · ATTUNED n/3`), the flat board
with connectors drawn behind the orbs, the pacts nav row (`Pacts · N earned`),
the node card and `LEARN · 1 VIGIL` / `RESET · FREE`.

Node states are the three locks: **row-locked** (silhouette, no ring — the total
spend is short), **prerequisite-locked** (dull steel ring, dim icon and label),
then **available** (gold-bright ring and glow), **partial** (gold ring, rank
pill) and **maxed**. Selecting a chained node pulses the card line naming the
parent it needs, with its rank.

The pact screen is a ring: trees on the rim, one chord per pair, the pact's gem
at each midpoint (28 px drawn, 40 px touch), gold once the pact has a rank.
Tapping a gem opens its card: tag, name, rank, the three gate lines and the
effect at the current rank.

## Placeholders awaiting confirmation

| Key | Value | Why |
|-----|-------|-----|
| `pointsPerNightWon` | 1 | About 13 vigils by night 12 (21 by night 20): one tree nearly full plus a second started |
| `pointsPerNightLost` | 0 | Losing a night already repeats it, and `freeResetAfterLoss` refunds the vigils |
| `startingPoints` | 1 | Night 1 has something to learn, so the screen isn't empty |
| `rowGates` | 0 / 3 / 6 / 10 / 15 | One ladder reused by the rows, the tree cap and the pact gates' lower rungs |
| `treeCap` | 15 | The ladder's top rung; deliberately below what a campaign yields, so every finished build splashes |
| `capstoneAttunement` | 2 | A capstone needs half a tree behind it, not just the row |
| `pactGates` | 3 / 6 / 10 | Same numeric language as the rows |
| Effect values, rank counts, descriptions | see the tables | Tuned so a full build adds roughly 15–20% power |

## Economy sim

Profiles spend one rank at a time on whatever raises their own score most, and
stay in their tree first: melee/tank/sustain/wall-turtle → Blade, ranged →
Marksman, spell-caster → Sorcery, everyone else → the whole set. When the
preferred tree has nothing learnable the profile falls back to the rest. Turn
talents off with `--no-talents` to compare. The school builds
(`npm run sim:fights -- --schools …`) rebuild the save as a Sorcery build and
trim anything the row ladder no longer allows. See
[ECONOMY_SIM.md](./ECONOMY_SIM.md).

The sim values damage, attack speed, armour, HP, lifesteal, procs (slow and
stun as crowd control), spell power, cooldowns and the behaviour talents above.
A melee swing's crowd is priced from its arc against a *pack* area
(`meleePackAreaWu2`, 80 000 wu² — enemies converge on the player), so a wider
swing banks more wide-arc stacks and sweeps more often; cleave damage itself is
still damped by `weaponCrowd` (0, fitted to real fights). Ranged range and melee
arc's extra targets therefore count only where a talent converts them, so Keen
Eye and Long Draw's range are still underrated here.
