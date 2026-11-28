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

Seven trees ship: Blade, Marksman, Bone Choir, Kairos, Wager, Survivor and
Defender. A tree costs only data. Ten to twenty nodes per tree, and a station
row can hold up to five (Blade's and Bone Choir's station IV do).

Four of them (Bone Choir, Kairos, Wager, Survivor) are written against the
vocabulary the engine has today — stats, crit, procs, flat reduction — so every
node they list already does what its text says. Their kits (raising the dead,
battlefield time control, real coin flips with a downside, the tank wage) land
in the next pass; the nodes keep their names and flavour now and get their
behaviour then. [TALENT_KITS.md](./TALENT_KITS.md) records what the seven-tree
pass shipped and the node-by-node plan for those kits, Kairos first. Defender is an empty stub: the tree is on the bar with a `SOON`
chip and a card that says it is in progress, its learn button is hidden and its
nodes are empty, so every pact pair that names it can still be drawn on the
ring. The validator allows a tree with no nodes for exactly that case.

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

### Bone Choir — frost, spell power, borrowed strength

The caster tree now: spell power and frost at I–II, a cooldown/lifesteal
pick-one at III, one follow-up at IV for every opener, and three capstones.

| Station | Nodes |
|---------|-------|
| I | **Grave Touch** 2: +4% spell power · **Ossuary** 2: +5 armour · **Choir Initiate** 1: +6 max HP |
| II | **Cold Hands** 2: +8% frost damage · **Marrow Gift** 2: +2% lifesteal · **Bone Armour** 2: +2 damage reduction · **Grave Gift** 1: +4 max HP |
| III | **Dirge** 1: −5% spell cooldowns · **Requiem** 1: +4% lifesteal — those two are pick-one · **Chorus Master** 2: +4% attack speed |
| IV | **Necrotic Bloom** 2: +8% frost damage *(needs Cold Hands 2/2)* · **Gravecall** 1: +6 armour *(needs Ossuary 2/2)* · **Bone Wall** 3: +1 damage reduction · **Deathless Vow** 1: +10 max HP *(needs Bone Armour 2/2)* · **Rite of Bones** 2: +5% damage *(needs Grave Touch 2/2)* |
| V | **The Choir** 1: +10% damage, +8% frost damage · **Deathless** 1: +2 damage reduction, +8 max HP — pick one · **Kindred Bones** 3: +2% lifesteal, +2 armour |

Attunement: I +4% spell power · II +6 max HP · III +5% frost damage.

### Kairos — tempo and the battlefield's clock

Movespeed and slows open the tree, stuns and attack speed sit at II, the
pick-one at III trades control for pace, and the capstones are the two defensive
answers plus the flat damage/cooldown ladder.

| Station | Nodes |
|---------|-------|
| I | **Slowglass** 2: 15% chance to slow 20% for 0.8 s · **Long Second** 2: +3% damage · **Sand** 2: +4% move speed |
| II | **Time Well** 2: 10% chance to stun 0.6 s · **De-sync** 2: +4% attack speed · **Borrowed Hour** 2: +5% attack speed · **Still Hour** 1: +8 max HP |
| III | **Stutter** 1: 20% chance to stun 0.4 s · **Drift** 1: +8% move speed — those two are pick-one · **Echo Step** 2: +3% damage, +3% attack speed |
| IV | **Sandglass** 2: −4% spell cooldowns *(needs Slowglass 2/2)* · **Second Chance** 1: +12 max HP *(needs Still Hour)* · **Still Field** 2: +1 damage reduction *(needs Time Well 2/2)* · **Kairos' Due** 2: +5% spell power *(needs Long Second 2/2)* · **Stolen Frame** 1: +6% attack speed *(needs De-sync 2/2)* |
| V | **Rewind** 1: +15 max HP, +2 damage reduction · **Stopped Clock** 1: 25% chance to stun 0.7 s — pick one · **Due Time** 3: −3% spell cooldowns, +3% damage |

Attunement: I +4% move speed · II −3% spell cooldowns · III +4% attack speed.

### Wager — crit, and the house's cut

Every node is crit chance, crit damage or raw damage, so the tree leans on the
crit rolls the combat layer already makes (`critChancePct`, `critDamagePct`);
the coin-flip downsides arrive with the kit.

| Station | Nodes |
|---------|-------|
| I | **Loaded Dice** 2: +4% crit chance · **Copper Coin** 1: +3% damage · **Beginner's Luck** 2: +6% crit damage |
| II | **Sharp Edge** 3: +3% crit chance · **Double or Nothing** 2: +10% crit damage · **House Odds** 2: +2% crit chance · **Lucky Coin** 1: +5% crit damage |
| III | **Snake Eyes** 1: +12% crit damage · **Jackpot** 1: +6% crit chance — those two are pick-one · **Card Sharp** 2: +4% attack speed |
| IV | **Roulette** 2: +5% crit chance *(needs Loaded Dice 2/2)* · **All In** 1: +15% crit damage *(needs Double or Nothing 2/2)* · **Wildcard** 2: +3% damage *(needs Copper Coin)* · **Oddsmaker** 2: +6% crit damage *(needs House Odds 2/2)* · **Loaded Deck** 2: +3% crit chance *(needs Beginner's Luck 2/2)* |
| V | **The House Always Wins** 1: +8% crit chance, +10% crit damage · **Fate's Favour** 1: +4% crit chance, +1 damage reduction — pick one · **The Twenty-First** 3: +6% crit damage, +3% damage |

Attunement: I +3% crit chance · II +8% crit damage · III +4% damage.

### Survivor — armour, health, flat reduction

The tank tree. It is the only place besides Blade's Ironclad that pays flat
damage reduction, and it stacks it: Grit, Shieldwall and the capstones all
add to the per-hit subtraction that lands after armour.

| Station | Nodes |
|---------|-------|
| I | **Thick Hide** 3: +3 armour · **Endure** 2: +8 max HP · **Second Wind** 1: +1 damage reduction |
| II | **Grit** 3: +1 damage reduction · **Iron Stomach** 2: +1% lifesteal · **Steady** 2: +4% move speed · **Tough** 1: +6 max HP |
| III | **Last Stand** 1: +6% damage · **Unbowed** 1: +2 damage reduction — those two are pick-one · **Bulwark Stance** 2: +4 armour |
| IV | **Regrowth** 2: +6 max HP *(needs Endure 2/2)* · **Shieldwall** 2: +1 damage reduction *(needs Second Wind)* · **Survivor's Instinct** 2: +4% move speed *(needs Steady 2/2)* · **Stubborn** 1: +8 armour *(needs Thick Hide 2/2)* · **Iron Grit** 2: +1% lifesteal, +2 armour *(needs Iron Stomach 2/2)* |
| V | **Cheat Death** 1: +8 max HP, +2 damage reduction · **Undying Will** 1: +6 armour, +1 damage reduction — pick one · **Hold the Line** 3: +3 armour, +4 max HP |

Attunement: I +4 armour · II +10 max HP · III +1 damage reduction.

### Defender — the stub

Defender ships empty on purpose: it is the tree the next pass fills. It takes a
chip on the bar (marked `SOON`), opens a card that says it is in progress, hides
`LEARN`, and offers no node taps. It still counts as a tree for the pacts, so
its six pairs are drawn and gated like any other; earning one needs ranks on
both sides, so a Defender pact waits for the tree to exist.

### Pacts

| Pact | Pair | R1 (3 each) | R2 (6 each) | R3 (10 each) |
|------|------|-------------|-------------|--------------|
| **Skirmisher** | Blade + Marksman | +4% attack speed | +4% weapon damage | +6% weapon damage, +8% attack speed |
| **Bone Guard** | Blade + Bone Choir | +4 armour | +3% lifesteal, +8 max HP | +6 armour, +5% weapon damage |
| **Second Cut** | Blade + Kairos | +5% attack speed | +6% weapon damage | +6% attack speed, −3% spell cooldowns |
| **Gambler's Edge** | Blade + Wager | +4% crit chance | +10% crit damage | +5% crit chance, +3 melee damage |
| **Hard to Kill** | Blade + Survivor | +10 max HP | +5 armour | +12 max HP, +3% lifesteal |
| **Shield Wall** | Blade + Defender | +3 armour | +1 damage reduction | +5 armour, +8 max HP |
| **Bone Arrows** | Marksman + Bone Choir | +2 ranged damage | +12% frost damage | +4 ranged damage, +10% frost damage |
| **Bullet Time** | Marksman + Kairos | +5% attack speed | 20% chance to slow 25% for 1.2 s | +8% attack speed, +6% ranged range |
| **Long Odds** | Marksman + Wager | +4% crit chance | +10% crit damage | +5% crit chance, +3 ranged damage |
| **Last Quiver** | Marksman + Survivor | +8 max HP | +3 ranged damage, +3 armour | +10 max HP, +5% attack speed |
| **Wall Watch** | Marksman + Defender | +8% ranged range | +3 ranged damage | +5 ranged damage, +4 armour |
| **Grave Hour** | Bone Choir + Kairos | −4% spell cooldowns | +12% frost damage | −5% spell cooldowns, +6% spell power |
| **Grave Gamble** | Bone Choir + Wager | +4% crit chance | +6% spell power, +8% crit damage | +5% crit chance, +10% frost damage |
| **Undying Choir** | Bone Choir + Survivor | +10 max HP | +4% lifesteal | +12 max HP, +5 armour |
| **Bone Rampart** | Bone Choir + Defender | +4 armour | +1 damage reduction, +5% spell power | +6 armour, +8 max HP |
| **Fate's Clock** | Kairos + Wager | +4% crit chance | −4% spell cooldowns, +8% crit damage | +6% crit chance, +5% attack speed |
| **Borrowed Time** | Kairos + Survivor | +10 max HP | +1 damage reduction | +12 max HP, +6% move speed |
| **Still Wall** | Kairos + Defender | +4 armour | 20% chance to slow 30% for 1.5 s | +6 armour, +1 damage reduction |
| **All In** | Wager + Survivor | +4% crit chance | +10% crit damage, +8 max HP | +5% crit chance, +1 damage reduction |
| **House Edge** | Wager + Defender | +3% crit chance | +8% crit damage | +5% crit chance, +5 armour |
| **Hold the Line** | Survivor + Defender | +4 armour | +10 max HP | +6 armour, +1 damage reduction |

All 21 pairs of the seven trees are on the ring; the gates are the same
3/6/10 ladder, paid in ranks on both trees.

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
on one of two inner rings (28 px drawn, 40 px touch) so 21 of them do not pile
up at the centre; gold once the pact has a rank.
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
Marksman, spell-caster → Bone Choir. A profile with no branch of its own
(balanced, walls-first, potion-hoarder and the rest) spends in the two core
trees, Blade and Marksman; the newer trees are opt-in through `talentBranches`,
so the generic profiles keep measuring the builds they are named for. Turn
talents off with `--no-talents` to compare. The school builds
(`npm run sim:fights -- --schools …`) rebuild the save as a Bone Choir build and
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
