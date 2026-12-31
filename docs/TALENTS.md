# Talents — trees, attunement and pacts

A talent screen opened from the **Talents** button in town. Data:
[`public/data/talents.json`](../public/data/talents.json) (fields in
[DATA_FIELDS.md](./DATA_FIELDS.md#talentsjson)). Code: `src/talents/` (rules,
text, runtime), `src/ui/panels/TalentPanel.ts` +
`src/ui/talentPanel/` (the screen and the pact web), and
`src/core/data/normalizeTalents.ts` (loading and checks).

## Rules

- **Vigils.** One vigil buys one rank. A new save starts with `startingPoints` (2);
  each campaign night won adds `pointsPerNightWon` (2) and each night lost adds
  `pointsPerNightLost` (0). Daytime activity and quest `talentPoint` rewards add
  more ([ADVENTURE.md](./ADVENTURE.md#reward-archetypes)). Endless and
  wave-planner runs give nothing for the night itself. Saves made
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
  rejects a parent on a station above the child and any dependency loop. Both
  the row gate and the chain must pass.
- **Pick one of two.** Nodes sharing a `group` on one station are exclusive:
  learning one locks the other. Stations III and V use this in every tree.
- **Attunement** is free and derived: at 5, 10 and 15 vigils spent in one tree
  the tree grants its next passive.
  Station V **pick-one** nodes (`group` at station V) need `capstoneAttunement`
  (attunement III) in their tree. Other station V nodes have no attunement gate
  unless they set `attunement` (Ironclad and Still Field use `0` for clarity in
  data). Station III pick-one nodes need attunement II (`attunement: 2` on each
  `*_3` group node); station III lines have no extra attunement gate.
- **Pacts** are free and derived too. A pact is a pair of trees; its rank 1 / 2
  / 3 opens at `pactGates` (4 / 8 / 12) vigils in **each** of the two trees.
  Ranks stack: every bonus already unlocked keeps applying, so a rank-3 pact
  pays its rank 1, rank 2 and rank 3 effects together. The data carries the
  whole stack at each rank — `pactEffectWith` reads only the current rank's
  entry — so a new rank repeats the bonuses of the ranks below it, and the
  loader rejects a rank that drops one, so `check:data` catches it instead of
  a player silently losing a bonus at the next gate.
- **Rank scales what a rank can multiply.** `abilityAtRank` scales a kind only
  when a rank can multiply a number the kind owns: a chance, a percent, a
  per-stack value, a multiplier, a count or a radius. A duration, a cooldown, a
  threshold or a flag stays as the node wrote it. So a kind that does not scale
  on a node with more than one rank pays for the extra rank through the node's
  `modifiers` instead — Cold Hands buys frost damage, Still Field buys flat
  reduction. Lucky 7 is the one kind that carries its own value per rank. The
  table test records one decision per kind (`RANK_RULES`), so a new kind must
  say which of the three it is.
- **Two sources add.** When a node, an attunement tier and a pact grant the
  same ability, their values combine: damage, chances, stacks and charges add;
  windows, ranges, caps, durations and thresholds take the larger one;
  cooldowns, intervals and rates that ask for fewer kills, hits or steps take
  the smaller one; a guard multiplier takes the stronger one. A trigger that
  can fire only once takes the stronger value instead of adding. A kind that
  holds only one spell keeps the learned spell, while a parry or a coin takes
  the stronger value of each field. Sharp Edge restates a second source's
  damage at the learned crit-chance rate, so its damage adds without
  compounding the learned node. So a pact never replaces a learned node.
- **Reset is free, always** — no gold, no cap, no cooldown. It needs a confirm
  tap. With `freeResetAfterLoss` on, a lost night also refunds every vigil, so
  a build is never punished twice.
- **Effects.** Talents go into the gear stat sum (`gearStatsFor` /
  `applyGearLoadout`), so combat, max HP, the Gear panel totals and the economy
  sim all include them. Spell power and element damage reach bombs because a
  bomb's blast is resolved as a spell (`gearSpellDamageMult`). `items.json`
  `statCaps` sets ceilings for `spellCooldownPct` (99), `critChancePct` (100),
  `windupPct` (40) and `recoveryPct` (40); see
  [ITEMS.md](./ITEMS.md#5-stat-caps). Attunement and pacts
  use the same `StatBonus` vocabulary as nodes.
- **Behaviours.** A stat modifier is always on, which cannot express a parry or
  a stack that expires. Nodes (and, when needed, attunement tiers and pacts) may
  also carry `abilities`: `wideArcStacks`, `sweepingStrikes`, `riposte`,
  `riposteWard`, `hangOn`, `heavyBlow`, `flurryStacks`, `crushingBlow`,
  `momentumStacks`, `bloodthirst`, `spellEcho`, `stillness`, `combustion`,
  `spellCritBurn`, `powderKeg`, `damageVsControlPct`, `critVsControlPct`,
  `empoweredBomb`, plus the Blade pacts' melee-only kinds (`meleeCritChance`,
  `critDamageOnMeleeKill`, `meleeCritBleed`, `meleeHasteOnHit`,
  `meleeDamageVsControl`, `meleeCooldownRefund`, `meleeDamageVsBurning`,
  `spellDamageInMeleeRange`, `meleeElementalRider`, `spellPhysicalRider`),
  and the Blade/Bone Choir and Blade/Survivor pacts' kinds (`armourPerEnemyInRange`,
  `armourFromMaxHp`, `lifestealFromMaxHp`, `allyKillWeaponDamage`,
  `meleeKillHealAllies`).
  `talentAbilities()` collapses them into
  one runtime profile, the talent combat modules hold the per-fight state (the
  module map is in
  [TALENT_KITS.md](./TALENT_KITS.md#where-the-combat-rules-live)), and the melee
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
  to `maxRank`, then replayed station by station against the current tree. A
  rank that no longer fits (removed node, lowered `maxRank`, broken chain or
  pick-one clash) is refunded on its own and the rest of the build stays, so an
  edit costs vigils instead of the whole tree — and vigils are never lost.

## Current content

Seven trees ship: Blade, Destruction, Bone Choir, Kairos, Wager, Survivor and
Defender. A tree costs only data. Ten to twenty nodes per tree, and a station
row can hold up to five (Blade's station IV; Destruction's and Bone Choir's
station II; Bone Choir's station IV; Wager's II and IV; Survivor's II–V).

Every tree is written against the vocabulary the engine has today — stats,
crit, procs, flat reduction — so every node does what its text says.
Destruction is new this pass: spell power and element damage that lift the
spell bar and, because a bomb lands through the spell path, the flasks too.
Kairos is now the control tree, built almost entirely from slows and stuns.
Wager's kit is real now: Copper Coin flips on every crit and the payout scales
with the build's crit chance and crit damage. Bone Choir ships its kit (the
risen, spell vamp and shadow) and Survivor ships the tank wage described below;
Defender holds the ten ranged nodes from the retired Marksman tree until its
own kit is written. [TALENT_KITS.md](./TALENT_KITS.md) records what
shipped and the node-by-node details of those kits, plus the remaining
Defender kit;
[TALENT_FLAVOUR.md](./TALENT_FLAVOUR.md) fixes which tree owns which idea, so a
new node has one place to go.

### Blade — melee, armour, sustain

Two poles (Flurry and Heavy Swing), a third free node at III beside the
pick-one pair, and a row at IV that carries every choice into a follow-up.

| Station | Nodes |
|---------|-------|
| I | **Sharpened Edge** 3: +3 melee damage · **Footwork** 2: +4% move speed, +3% attack speed · **Thick Skin** 1: +3 armour |
| II | **Heavy Swing** 2: 15% chance for a heavy blow at +70% · **Flurry** 2: +2% attack speed per melee hit, 5 stacks, 4 s *(needs Footwork 2/2)* · **Bloodletting** 2: +1% lifesteal · **Blood Fury** 3: momentum, +3 attack speed per kill, 5 stacks, 6 s *(needs Bloodletting 1/2)* |
| III | **Wide Arc** 1: +30% swing arc, +5% melee damage per enemy hit · **Riposte** 1: +5 armour, a hit taken opens 0.5 s to answer with a 0.5 s stun and 100% weapon damage · 2 s cooldown — those two are pick-one · **Weapon Mastery** 2: +5% melee range per rank (+10% at 2/2), no pick-one |
| IV | **Crushing Blow** 1: a heavy blow pushes 100% further and deals its damage to the bodies it throws into *(needs Heavy Swing 2/2)* · **Sweeping Strikes** 3: 15% chance to also strike an enemy in reach *(needs Wide Arc)* · **Counterguard** 1: 0.5 s invulnerable when an answer lands *(needs Riposte)* · **Bloodthirsty** 3: a kill adds 1/2/3 current and max HP for that fight per rank *(needs Bloodletting 2/2)* |
| V | **Executioner** 1: +15% weapon damage, +15% damage to stunned or slowed enemies · **Undying** 1: +3% lifesteal rising to ×2 at low health, +7 armour — pick one · **Ironclad** 3: +2 armour and +3% damage per rank, no attunement gate (`attunement: 0`), no parent gate |

Attunement: I +3 armour · II +6% attack speed · III +6% weapon damage.

Blade is the only tree with parry state: a hit you take arms Riposte, and your
next melee hit inside 0.5 s stuns at 100%, deals 100% weapon damage and (with Counterguard) makes you
invulnerable for 0.5 s. The window re-arms at most every 2 s, counted from the
hit that opened it. Flurry mirrors the item mechanic: each melee hit banks
attack speed, five stacks at most, four seconds each; Blood Fury is the same
idea off kills (momentum, six seconds a stack). Bloodthirsty's HP is a run-only
bonus (a fresh player starts every night); Ironclad gives armour and a small damage rider, so its armour takes
the same diminishing curve as every other armour point. A Crushing Blow throw
hurts bodies frame by frame as the thrown enemy actually travels, not once at
the hit.

### Destruction — blasts, burns and bombs

The damage tree: spell power, elements, crit, blasts and flasks. No weapon
stats and no control (that is Kairos). A bomb is a blast spell once it lands,
so blast damage lifts every flask and every explosion, while the bomb stats
lift only the flasks.

| Station | Nodes |
|---------|-------|
| I | **Kindling** 3: +5% DoT and ticking area damage · **Sure Grip** 2: +3% crit chance, +10% bomb range, +6% bomb radius · **Volatile Mix** 2: +8% blast damage |
| II | **Static Charge** 1: standing still ramps up to +100% spell damage over 5 s and up to +150% lightning knockback · **Overcharge** 3: +5% spell power · **Brittle** 2: +8% frost damage, frost spells mark Brittle for 3 s (+5/10% damage taken from non-frost sources per rank) · **Short Fuse** 2: −3% spell cooldowns, +30% bomb damage · **Hair Trigger** 2: +5% crit chance, +10% crit damage, −2% spell cooldowns *(needs Sure Grip 2/2)* |
| III | **Ignite** 1: spell crits burn for 20% of the hit a second until the target dies · **Combustion** 1: each spell hit that fails to crit adds +5% spell crit chance and +10% spell crit damage, resetting on a spell crit — those two are pick-one · **Fuse Cutter** 2: +40% bomb damage and knockback *(needs Short Fuse 2/2)* · **Chain Reaction** 2: 8% chance a spell recasts at 100% power *(needs Overcharge 2/2)* |
| IV | **Powder Keg** 1: spell crits leave a keg that detonates after 1.5 s for 20 damage · **Shatterpoint** 2: +8% frost damage, +10% damage to rooted, stunned or slowed enemies *(needs Brittle 2/2)* · **Deep Shatter** 1: +50% crit chance against rooted or stunned enemies *(needs Shatterpoint)* |
| V | **Detonate** 1: every 15 s the next bomb deals 400% damage *(needs Powder Keg)* · **Cascade** 1: +12% lightning damage, 15% chance a spell echoes at 150% power and echoes may echo — pick one · **Master Artificer** 3: +6% spell power, −4% spell cooldowns, +5% crit damage, +10% bomb damage |

Attunement: I +5% spell power · II +8% bomb damage · III +8% blast damage.

Brittle shows on the focus-target affliction strip (snowflake icon, pulses in its
last seconds) and tints the enemy sprite ice blue while no stronger body tint
owns the sprite; deep-freeze stun and curse keep their tints when they overlap,
and brittle will not call `clearTint` on expiry if either debuff is still up.

Destruction replaces Marksman on the bar and in six pacts; the ranged nodes
moved to Defender, below. Spell power and element damage apply to every spell
on the bar, and bombs take `gearSpellDamageMult` at the blast so a flask scales
with spell power and blast damage, then again with the bomb stats. Crit rolls
catch spells and blasts because every hit that names a source can crit, and
`DamageSystem` asks the talent runtime for extra chance (Combustion stacks on
spell hits, Deep Shatter) and extra damage (Shatterpoint) before it lands.
Ignite uses the spell-crit signal to apply a burn worth a share of the hit that lasts until the target dies; Powder Keg uses
it to leave a keg on a spell crit;
Detonate charges a bomb in `DefenseConsumables` and shows a red aura on the
player while the next flask is empowered. Static Charge ramps while the stick
is still, and its lightning knockback multiplies the spell knockback helpers.
Echo is one roll: gear and talent chances and powers are added, and a chaining
echo (Cascade) rolls again after every repeat, with no depth limit. Each
repeat lands 120ms after the previous one, so a chain spreads over time instead
of stacking in a single frame. The attunement's middle tier pays +8% bomb
damage, not a cooldown cut, because cooldowns belong to Kairos: the ladder now
reads spells, then flasks, then blasts.

### Bone Choir — frost, spell power, spell vamp and the risen

The caster tree trades lifesteal for a second body on the field: Grave Gift
raises a zombie at night start, Spirit Caller a wraith, Gravecall a second
zombie plus a revive charge on the bar, and Deathless Vow a second wraith.
Every lifesteal line became spell vamp, so the tree is the spell-sustain tree
and Blade keeps lifesteal.

| Station | Nodes |
|---------|-------|
| I | **Grave Touch** 2: +4% spell power, allies +3% lifesteal · **Ossuary** 2: +4 armour, allies +15% of their own armour · **Choir Initiate** 1: +6 current and max HP for every ally summoned this fight · **Grave Gift** 1: raises a zombie |
| II | **Cold Hands** 2: +10% frost damage; for 5 s after a frost cast, melee allies' hits slow 40% for 2 s · **Marrow Gift** 2: +1% spell vamp · **Spirit Caller** 1: raises a wraith · **Gravecall** 1: raises a second zombie and unlocks the revive charge *(needs Ossuary 2/2)* |
| III | **Dirge** 1: −5% spell cooldowns, allies +10% attack speed and +3% lifesteal · **Requiem** 1: each ally hit grants 5% spell vamp for 2 s — pick one · **Chorus Master** 2: +4% attack speed per ally summoned |
| IV | **Necrotic Bloom** 2: +8% frost damage, frost spells deal 50% / 100% additional shadow damage *(needs Cold Hands 2/2)* · **Bone Wall** 3: when an ally dies, a bone wall rises where it fell, blocking enemies and absorbing hits (60 / 120 / 180 HP for 4 / 6 / 8 s); enemies that touch or hit it take 2 / 4 / 6 damage, 10% / 15% / 20% slow and a curse of +5% / 10% / 15% damage taken · **Deathless Vow** 1: +10 max HP, raises a second wraith with +5% lifesteal, you heal 30% of wraith damage *(needs Spirit Caller)* · **Rite of Bones** 3: +5% damage, allies +5% damage · **Grave Pact** 1: an ally's death heals 20% of your max HP over 4 s and halves damage taken for those 4 s |
| V | **The Choir** 1: +10% damage, +20% frost damage, +20% attack speed; allies +20% attack speed and 20% of their melee damage as frost · **Deathless** 1: Shadowform lasts 50 s; while it is up, +100% shadow damage and +8% move speed, and each cast also throws a fireball at the nearest enemy and a shadow bolt at the second nearest — pick one · **Kindred Bones** 3: +1% spell vamp; each rank cuts the revive charge by 5 kills |

Attunement: I +4% spell power · II +6 max HP · III +5% frost damage.

The zombie inherits half of your melee damage, attack speed, lifesteal and
crit, read live every swing; its HP (50% of yours) and armour (50% of yours)
are snapshotted at summon. The wraith takes the melee stats whole and has no
armour of its own, so Ossuary's share of its own armour gives it nothing. Enemies target the zombie with the same
priority as the player — whichever is closer — while the wraith is never
targeted and only takes damage from a hitbox it stands in (an enemy shot that
flies through it still hits, like any other body). The zombie chases the closest enemy within
320 WU of itself wherever the player is, and with nothing in reach walks back
inside 180 WU of the player; the wraith follows the enemy you last damaged and
returns when it drifts past 420 WU.

**Bone Wall:** When any ally (zombie, wraith or contract ally) dies, a bone wall rises where it fell, blocking enemies and absorbing hits until it is destroyed or expires or the night ends. By rank 1 / 2 / 3: HP 60 / 120 / 180, duration 4 / 6 / 8 s. An enemy that touches or hits the wall takes 2 / 4 / 6 impact damage, is slowed 10% / 15% / 20% and is cursed to take 5% / 10% / 15% more damage. The slow and curse last 2 s; touch retaliation applies at most once a second per enemy per wall. Retaliation uses thorns damage, so it does not crit, and damage from an enemy attack lands after the combat loops finish. These walls are not allies and do not trigger ally-death effects.

Spell vamp heals on every spell hit,
including DoT ticks, bombs and Necrotic Bloom's shadow rider; Requiem's windows
are tracked per ally so two allies reach 10%. Grave Pact joins armour and flat
reduction in the player-hit resolver, so its halving is the last multiplier.
Gravecall's revive charge starts at 0 each night, banks +1 per kill and +2 per
ally killing blow, and raises a zombie at the player only while fewer than two
are alive. Choir Initiate's HP is night-only and stacks with every summon,
revives included; the next night starts from the saved maximum again. The
Choir's +20% attack speed reaches the zombies as well as you, and the zombie
also inherits half of your own attack speed, so a Choir zombie swings at +30%
while the wraith takes +40% — that stacking is intended, not a bug.

### Kairos — time, slows and stuns

Control first, and now tempo on top of it. Station I is the slow, the speed ramp
and the trail; station II turns hits taken and stuns landed into time, and holds
the slow multiplier; station III is the cooldown reset, the phase and the long
stun; station IV spends that tempo on survival and punishment, and carries the
stun doubler; station V is the Rewind capstone, with the still-time guard behind
it.

| Station | Nodes |
|---------|-------|
| I | **Slowglass** 2: 30% chance to slow 20% for 0.8 s · **Echo Step** 2: moving leaves a 26 WU trail that slows 30% for 1 s (60% for 2 s at 2/2) · **Sands of Time** 2: +1–10% move speed while moving, max after 4 s (20% at rank 2) · **Sandglass** 2: −4% spell cooldowns *(needs Slowglass 2/2)* |
| II | **De-sync** 3: 5% chance a hit taken deals no damage · **Borrowed Hour** 2: +5% attack speed · **Still Hour** 1: +10% max HP, and 50% less damage after mitigation while channelling a spell *(needs Sands of Time 2/2)* · **Winds of Change** 3: +2% slow strength and +15% frost spell range and radius per rank |
| III | **Stutter** 1: every 12 s every cooldown resets · **Drift** 1: +8% move speed and you pass through enemies — those two are pick-one · **Long Second** 2: 10% chance to stun 1.2 s *(gates Kairos' Due)* |
| IV | **Second Chance** 1: +12 max HP, the first lethal blow of the night leaves you at 1 HP with 0.8 s of ward *(needs Still Hour)* · **Kairos' Due** 2: when Long Second stuns, 50/100% chance per rank to stun a 35 × 200 WU line behind the target instead of only that enemy *(needs Long Second 2/2)* · **Stolen Frame** 1: a hit De-sync ignored is thrown back at its attacker, scaled by spell power, with a 2 s stun *(needs De-sync 3/3)* · **Time Well** 3: 10% chance a stun lasts twice as long *(gates Still Field)* |
| V | **Rewind** 1: +15 max HP, −5% spell cooldowns — the first lethal blow of the night returns the last 3 s of health then wards 1 s *(needs Second Chance, whose guard it supersedes; pick-one, Attunement III)* · **Stopped Clock** 1: 25% chance to stun 0.7 s; every 10 s enemies and shots within 130 WU (130 px at the default world scale) stop for 0.7 s — pick one · **Due Time** 3: −5% spell cooldowns, and 10% damage reduction after mitigation during a spell’s cast windup *(no attunement gate)* · **Still Field** 2: +0.5 damage reduction per rank, ×2 while you have stood still for 0.6 s *(needs Time Well 3/3; no attunement gate)* |

Attunement: I +4% move speed · II −3% spell cooldowns · III 12% chance to slow 20% for 1 s.

Slow and stun procs roll on weapon hits and on spell direct hits — melee
swings, shots and spell blasts alike, never on a DoT or channel tick — so a
Kairos build controls whatever it is hitting with, and Stopped Clock pulses
control on its own timer. Sands of Time scales its bonus from 1% up to its rank
cap over 4 s of continuous movement and resets the moment you stop. Time Well
rolls on every stun the player applies, Stopped Clock's pulse included; the
roll happens in the enemy status map, so every source of stun shares it.
De-sync is checked in the player's damage path before HP is lost, and Stolen
Frame turns that ignored hit into spell-power-scaled damage plus a stun.
Stutter clears spell, gear-active and consumable cooldowns outright. Drift turns off the
player ↔ enemy collider for the night. Echo Step drops a slowing dot every
250 ms while moving; each lives 1.5 s. Winds of Change multiplies the slow
percentage in the same status map every slow passes through, and widens every
blast that carries a slow (blizzard and the Echo Step trail) by 20% per rank
(20 / 40 / 60%), with one shared radius helper so damage, telegraph and FX agree. Rewind needs Second Chance and supersedes its guard: the
pair still spends one refused-death charge a night, so the killing blow is
stopped at the HP floor, Rewind's ward starts, and health rises to its sample
from 3 s ago (health only, never lower). Second Chance's own shorter guard
adds nothing once Rewind is learned. Still Hour and Due Time both cut damage
after mitigation, from the cast phase the scene reports: Still Hour only while
a channel runs, Due Time only during the cast windup (`castMs`), 10% a rank. Still Field doubles a positive flat reduction the gear resolver
applies while the player stands still; a negative total (Nimble) is not
doubled. The values are drafts;
[TALENT_KITS.md](./TALENT_KITS.md) keeps the list.

### Wager — crit, and the house's cut

Every node is crit chance, crit damage or raw damage, and the tree adds a
coin: Copper Coin starts it, and a crit flips it. Heads pays extra damage for
2.5 s and tails takes the same cut for 2.5 s. Only one side is up at a time — the side
that lands replaces the other — and the window can be replaced at most once
every 0.5 s, so a crit burst is one gamble rather than one flip per hit. The
payout is not a node value: it is `crit chance × crit damage ÷ 50`, read live
from the stats the window landed with (the flipping crit, its own bonuses and
all, or the player's current stats, whichever are higher), so the tree's own
crit chance and crit damage feed the coin and a stat that has moved since the
flip re-prices the open window. The cut is the same as the payout and neither
side is capped, so a lost flip risks exactly what a won flip pays at every crit
stat. A cut above 100% stops the hit's damage, but a hit that would land still
deals at least 1. At base crit (10% / +50%) that is +10% / −10%; big crit
numbers raise both sides together.

The rest of the tree moves the coin: Lucky Coin and The House Always Wins buy
heads, Double or Nothing doubles the whole modifier (×2 per rank), and Jackpot pays gold per
win. The roll is the normal crit roll, so the tree leans on `critChancePct` /
`critDamagePct`; Loaded Dice and House Odds retake a failed crit, Loaded Deck loads one card on each kill (+0.2% crit chance and +0.2% crit damage per rank per card for the night, to 52 cards; a full deck adds +100% crit chance; each hit the player takes discards one card, down to zero; losing a card from a full deck removes the full-deck bonus until another kill refills the deck), Card Sharp grants attack and move speed after a crit, and The Twenty-First pays a certain crit once
every 21 hits (each rank counts five hits sooner). Oddsmaker rolls every crit
twice and pays a bonus when both land.

| Station | Nodes |
|---------|-------|
| I | **Loaded Dice** 1: +1% crit chance · 40% chance a failed crit roll is taken again · **Copper Coin** 1: +2% damage · the coin (50% heads, 2.5 s each way) · **Beginner's Luck** 2: +5% crit damage |
| II | **Double or Nothing** 2: +2% crit damage · the coin's payout and cut are ×2 per rank · **House Odds** 2: +1.5% crit chance/rank · +30% chance/rank a failed crit roll is taken again (70%/100% with Loaded Dice) *(needs Loaded Dice)* · **Lucky Coin** 1: +4% crit damage · the coin is 60/40 *(needs Copper Coin)* · **Stubborn** 2: +3% crit chance · 12% chance to ignore an enemy crit · **Card Sharp** 2: a crit grants +4% attack speed and +4% move speed per rank for 2 s |
| III | **Snake Eyes** 1: +6% crit damage · an enemy crit rolls your crit chance and a success takes no damage · **Jackpot** 1: +1% crit chance · every won flip banks 1 gold, paid only if the night is won — those two are pick-one · **Lucky 7** 3: every 7th crit deals +50 / +100 / +777% crit damage (the card shows the saved rank's value) |
| IV | **Sharp Edge** 3: +1 weapon damage per rank for every 8% crit chance · **All In** 1: up to +30% crit damage as health falls from 50% to 0 *(needs Double or Nothing 2/2)* · **Wildcard** 2: +15% chance/rank a failed crit still flips the coin *(needs Lucky Coin)* · **Oddsmaker** 2: +5% crit damage · crit is rolled twice, and a double crit adds 30% per rank of the crit's damage *(needs House Odds 2/2)* · **Loaded Deck** 5: each kill loads a card: +0.2% crit chance and +0.2% crit damage per rank per card for the night, up to 52 cards; a full deck adds +100% crit chance; each hit the player takes discards one card, down to zero; losing a card from a full deck removes the full-deck bonus until another kill refills the deck |
| V | **The House Always Wins** 1: the coin is 75/25 (85/15 with Lucky Coin) and heads is +10% attack speed, +10% move speed · **Fate's Favour** 1: +4% crit chance · every hit taken rolls your crit chance: a crit halves it, and a lethal crit is refused for 1 HP and 1 s of ward — pick one · **The Twenty-First** 3: +6% crit damage, +3% damage · a certain crit every 21 / 16 / 11 hits |

Attunement: I +3% crit chance · II +8% crit damage · III +4% damage.

The coin is state in `talentCoin`, which `talentCombatCritCoin` prices and
`talentCombat` re-exports: one window, which side is up and when it ends. The
side that lands replaces the other rather than stacking with it, and the payout
is read from the player's current crit chance and crit damage (the
crit that opened the window or the live stats, whichever are higher), so a
change since the flip re-prices it. Double or Nothing multiplies both sides,
Lucky Coin and The House Always Wins add heads, The House Always Wins also hastes
attack and move speed while the coin is heads, and Jackpot banks its gold in its
own pot: a won night pays it, a lost night pays none of it (it is not part of
the reward, so the loss cut never touches it). Every coin node except Copper
Coin does nothing until it is learned (Lucky Coin also needs Copper Coin). `DamageSystem` asks the talent
hooks for the reroll chance after a failed crit roll and for the second roll
Oddsmaker makes, and The Twenty-First turns the counter of rolled hits into
+100% crit chance on the hit that is due. Fate's Favour shares the one
refused-death charge a night with Kairos' Second Chance and Rewind, and its
lethal refusal only fires when the crit roll lands. The scene keeps one
`HEADS +n%` / `TAILS −n%` label and re-floats it on each flip, so a build can
see what the coin is doing without a text per crit. The values are drafts;
[TALENT_KITS.md](./TALENT_KITS.md) keeps the list.

### Survivor — armour, health, healing

The tank tree. Its currency is mitigation and recovery rather than damage
dealt: live armour while the fight is on you, flat reduction paid after
armour, threshold heals that buy back a mistake, and one very large buffer
against dying at all. Fifteen of its eighteen nodes hold a behaviour, so it
is the busiest tree in the game and the one that most needs a feel pass.

| Station | Nodes |
|---------|-------|
| I | **Adaptive Armor** 3: a hit taken adds +2 armour per rank for 5 s, to 3 stacks (18 armour at 3/3 and full), each hit refreshing it · **Endure** 2: +8 max HP · **Second Wind** 1: at 10% HP, heal 20% of max HP over 4 s *(needs Adaptive Armor 3/3)* |
| II | **Grit** 3: a hit taken adds +0.75 damage reduction per rank, to 4 stacks (3 at 1/3, 9 at 3/3), each stack lapses 6 s after the hit that banked it · **Iron Stomach** 2: +10% healing received from every source · **Third Wind** 1: at 20% HP, heal 25% over 5 s *(needs Second Wind)* |
| III | **Last Stand** 1: +6% damage; below 35% HP another +10% damage and +0.5 reduction · **Bulwark Stance** 2: +5 armour while the melee weapon deals slashing damage — those two are pick-one and need attunement II · **Fourth Wind** 1: at 30% HP, heal 30% over 6 s *(needs Third Wind)* |
| IV | **Regenerate** 2: +1% max HP a second, once unhit for 3 s *(needs Endure 2/2)* · **Shieldwall** 1: ranged hits deal 25% less while every armour slot is mail *(needs Bulwark Stance)* · **Iron Grit** 2: +1% lifesteal, +1 armour *(needs Iron Stomach 2/2)* · **Fifth Wind** 1: at 40% HP, heal 35% over 7 s *(needs Fourth Wind)* |
| V | **Thunderous Rebuke** 1: every 5 hits taken, a lightning shockwave centred on the player for 200% weapon damage plus 15% of max HP in a 140 WU radius, knocking enemies back 70 WU · **Undying Will** 1: +45% melee damage, rising from 60% HP to 0 — pick one · **Hold the Line** 3: +1 flat reduction every 0.5 s planted (to +3 at 3/3); one planted step decays every 0.25 s moving · **Sixth Wind** 1: at 50% HP, heal 40% over 8 s *(needs Fifth Wind)* · **Nine Lives** 1: at 1 HP the player survives the hit and ignores the next 8 hits taken; any hit that would deal damage spends one, with no size floor *(needs Sixth Wind)* |

The five winds are one chain and stack: each fires once a night when its own
threshold is crossed, and their heals overlap. Each pays 5% of max HP a second
for four to eight seconds; a burst that crosses several thresholds starts them
1.2 s apart instead of all at once, so the cascade is readable rather than a
single frame of full health. Nine Lives is
not a refusal — it does not spend the one charge Kairos' Second Chance and
Rewind share, so a ward that saves the player leaves its eight hits untouched
until the guard ends.

Attunement: I +3 armour · II +10 max HP · III +1 damage reduction.

### Defender — the parked ranged nodes

Defender is not written yet, so the ten ranged nodes from the retired Marksman
tree live here for now: Steady Aim, Keen Eye, Quick Nock, Long Draw, Frost Tips,
Piercing Shot, Deadeye, Suppressing Fire, Volley and Hunter's Mark, with
Marksman's attunement. They keep their ids, so a saved build's ranks follow
them into the new home, and they keep the pick-one at III (Frost Tips /
Piercing Shot) and at V (Volley / Hunter's Mark). They gate and learn like any
other node; the tree's own kit replaces them in a later pass. Its six pacts are
drawn and gated as before.

### Pacts

Each cell is what that rank adds; ranks stack, so a rank-3 pact pays all three
columns.

| Pact | Pair | R1 adds (4 each) | R2 adds (8 each) | R3 adds (12 each) |
|------|------|------------------|------------------|-------------------|
| **Fury of Flames** | Blade + Destruction | +10% melee damage to enemies burning with a fire DoT | +25% spell damage to enemies in melee reach | Melee hits also deal random fire/lightning/shadow damage worth your spell power bonus, and spells on a target within melee reach + 120 WU also deal slashing damage worth your physical damage bonus |
| **Bone Guard** | Blade + Bone Choir | +3 armour for each enemy within 120 WU | +0.5% lifesteal, +0.5% spell vamp | Each ally kill adds +3% weapon damage for the rest of the fight (no stack limit), and your melee kills heal every ally for 20% of its max HP |
| **Second Cut** | Blade + Kairos | A melee hit grants +3% attack speed and +6% move speed for 1 s | +10% melee damage to rooted, stunned or slowed enemies | A landing melee swing takes 0.3 s off every cooldown that is running (never below zero), once per swing however many enemies it catches |
| **Gambler's Edge** | Blade + Wager | +4% crit chance with melee weapons | A melee kill adds +15% crit damage for 6 s, to 2 stacks | A melee crit makes the target bleed for 50% of the hit over 3 s (bleeds tick on their own channel, so a fire DoT keeps burning) |
| **Sentinel** | Blade + Survivor | +10 max HP | Armour equal to 7% of max HP | Lifesteal equal to 0.5% of max HP |
| **Shield Wall** | Blade + Defender | +3 armour | +1 damage reduction | +5 armour, +8 max HP |
| **Burning Effigy** | Destruction + Bone Choir | +12% fire and shadow damage | +1% spell vamp | Fire and shadow spells burn for another 20% of the hit over 3 s; a death inside that window explodes for 50% of the hit in 90 WU as shadow damage |
| **Warlock** | Destruction + Kairos | +6% spell power | Damage over time and channeled ticking effects deal +20% more damage | Control effects last 20% longer, −8% spell cooldowns |
| **Reckless Spellweaving** | Destruction + Wager | +4% spell crit chance, +10% spell crit damage | Flipping heads on the coin casts Fire Nova for free, without its cooldown | +1% spell crit damage for each kill this night |
| **Last Ember** | Destruction + Survivor | +9 max HP, +25% bomb damage | +3 armour, +5% spell power; once a night below 25% HP, Chain Lightning casts 3 times, 0.2 s apart, for free | +10 max HP, +6% spell power |
| **Wall Watch** | Destruction + Defender | +4 armour | +4% spell power, +3 armour | +5% spell power, +4 armour |
| **Grave Hour** | Bone Choir + Kairos | −4% spell cooldowns | +12% frost damage | −5% spell cooldowns, +2% spell vamp; allies slow enemies within 70 WU by 40% |
| **Roll the Bones** | Bone Choir + Wager | +1% crit chance, +1% crit damage, +5% shadow damage | +2% spell vamp while the coin is heads | Allies gain +20% crit chance and +30% crit damage |
| **Undying** | Bone Choir + Survivor | +10 max HP | Up to +3% spell vamp as health falls from 50% to 0 | +5% max HP for each ally currently summoned |
| **Bone Rampart** | Bone Choir + Defender | +4 armour | +1 damage reduction, +5% spell power | +6 armour, +8 max HP |
| **Fate's Clock** | Kairos + Wager | A melee crit grants 10% move speed for 4 s, and a direct hit spell crit grants 10% move speed for 4 s on its own window; the two stack | Crit damage equal to half your frost damage bonus | Every control effect rolls your spell crit chance on its own, talent crit bonuses included; a crit control lasts longer by your crit damage |
| **Borrowed Time** | Kairos + Survivor | +10 max HP | Once a night when health reaches 40%: Frost Nova at double radius, for free and without its cooldown | +2 damage reduction |
| **Still Wall** | Kairos + Defender | +4 armour | 20% chance to slow 30% for 1.5 s | +6 armour, +1 damage reduction |
| **All In** | Wager + Survivor | +4% crit chance | +10% crit damage, +8 max HP | +5% crit chance, +1 damage reduction; below 50% HP another +1 damage reduction and up to +15% crit damage |
| **House Edge** | Wager + Defender | +3% crit chance | +8% crit damage | +5% crit chance, +5 armour |
| **Hold the Line** | Survivor + Defender | +4 armour | +10 max HP | +6 armour, +1 damage reduction |

All 21 pairs of the seven trees are on the ring; the gates are the same
4/8/12 ladder, paid in ranks on both trees.

## The screen

One tree per screen: an icon-only tree bar (each chip is the tree's icon, its
rank count including zero, and three attunement pips), the vigil strip
(`N TO OPEN STATION III · TREE · N SPENT · ATTUNED n/3`, or `ALL OPEN` once
every station gate is met), the flat board with connectors drawn behind the orbs,
the pacts nav row (`Pacts · N earned`), the node card, the attunement box and
`LEARN · 1 VIGIL` / `RESET · FREE`. The strip's left side is how many more
vigils open the next station; `N SPENT` beside the tree name is vigils spent
in the open tree. The header pill is the vigils still available. Requirement links are parchment with a dark
edge until the parent is learned, gold once it is, and bright gold once the
child is learned too. A chain drops straight from the parent orb through the
name between them; when the child sits in another column the line still
descends under its parent and only steps across in the air above the child's
orb, so the sideways run never lands on a rank badge. A link never travels
through another node's orb: where one stands in the drop, the line runs down a
lane beside that column, at the edge of the name box, and steps back in above
the child. The lane takes the child's side where it can, so the line does not
cross back over the column it just left. The board seats talents so there is as
little of that as the rows allow: when a link would jog around an orb, the
blocking talent steps one column aside and takes the chain under it along —
into an empty seat, or swapping with a neighbour that gates nothing — and the
step is kept only when it clears at least one jog without pushing any link
further from its parent. So a talent that gates another moves too, with its
children, rather than leaving their chains to elbow around it; a talent that
gates nothing gives up its seat the same way when a straight drop from a
neighbour needs the column. The air
above an orb whose own link drops down its column belongs to that link: a run
that would otherwise come back down that column beside it steps aside at the
neck just under the parent orb and takes a lane of its own, since two elbows
a stroke apart read as one chain into the wrong orb. No two chains are drawn
on one line
and no run ends where another begins: a run that would meet another steps
across on its own line, higher up or level with the orb, since two runs on one
line read as a single chain between the wrong orbs. Links may cross each other
at a right angle, never share a line.

A node can be read and learned without leaving the board: tap it once to select
it, tap the same node again within a moment to learn one rank (the second tap
re-selects first). The card always lists every effect the node has — wrapped,
not cut — and only adds its flavour description when there is room left.

The attunement box says what the strip's `ATTUNED n/3` means: the bar is
labelled `spent / last tier TO ATTUNE` and runs from nothing to the last
tier's cost (15 vigils), so it fills only when the tree is
fully attuned, with a steel tick standing proud of the bar at each earlier
tier boundary (visible while that tier is still empty). Each tier gets a
column — a downward chevron, then `n · m VIGILS` and the tier's bonus.
The three columns read as one ladder, so every payoff is visible without
tapping. The node card no longer repeats progress; it names the lock that still
blocks the selected node.

Node states are the three locks: **row-locked** (silhouette, no ring — the total
spend is short), **prerequisite-locked** (dull steel ring, dim icon and label),
then **available** (gold-bright ring and glow), **partial** (gold ring, rank
pill) and **maxed**. Nodes in a pick-one `group` also wear a **dashed outer
ring** on the orb so the pair reads as exclusive before either is chosen.
Selecting a chained node pulses the card line naming the
parent it needs, with its rank. The learn button stays `MAXED` on a finished
node.

The pact screen is a ring: trees on the rim, one chord per pair, the pact's gem
on one of two inner rings (28 px drawn, 40 px touch) so 21 of them do not pile
up at the centre; gold once the pact has a rank. Each rim tree carries its own
attunement as a three-segment arc around its dot, plus `N PTS · ATT n/3`, so the
pact ladder and the attunement ladder can be read in one place.
Tapping a gem opens its card: tag, name, rank, the three gate lines, every
bonus of the current rank and, below it, only the lines the next rank adds. A
gate line says `R2 · 8 EACH · 2 + 1 TO GO` (vigils still missing in each tree)
until it reads `EARNED`.

A won night pays two vigils (`pointsPerNightWon`) straight into the purse (the night-end summary shows
no reminder line), and the town's Talents button badges any unspent vigils.

## Placeholders awaiting confirmation

| Key | Value | Why |
|-----|-------|-----|
| `pointsPerNightWon` | 2 | After winning night 12 a save has 26 vigils (42 after night 20), before daytime and quest rewards |
| `pointsPerNightLost` | 0 | Losing a night already repeats it, and `freeResetAfterLoss` refunds the vigils |
| `startingPoints` | 2 | Night 1 has something to learn, so the screen isn't empty |
| `rowGates` | 0 / 6 / 12 / 18 / 24 | The station ladder: total vigils spent, wherever they went |
| `capstoneAttunement` | 3 | Station V pick-one nodes need attunement III in their tree, not just the row gate |
| `pactGates` | 4 / 8 / 12 | Vigils needed in each tree of a previewed pact pair |
| Effect values, rank counts, descriptions | see the tables | Tuned so a full build adds roughly 15–20% power |

## Economy sim

Profiles spend one rank at a time on whatever raises their own score most, and
stay in their tree first: melee/tank/sustain/wall-turtle → Blade, ranged →
Defender (where the old ranged nodes live), spell-caster → Bone Choir. A
profile with no branch of its own (balanced, walls-first, potion-hoarder and the
rest) spends in the two core trees, Blade and Defender; Destruction, Bone
Choir, Kairos, Wager and Survivor are opt-in through `talentBranches`, so the
generic profiles keep measuring the builds they are named for. Turn
talents off with `--no-talents` to compare. The school builds
(`npm run sim:fights -- --schools …`) rebuild the save as a Bone Choir build and
trim anything the row ladder no longer allows. See
[ECONOMY_SIM.md](./ECONOMY_SIM.md).

The sim values damage, attack speed, armour, HP, lifesteal, procs (slow and
stun as crowd control), spell power, cooldowns and the behaviour talents above.
A melee swing's crowd is priced from its arc against a *pack* area
(`meleePackAreaWu2`, 80 000 wu² — enemies converge on the player), so a wider
swing banks more wide-arc stacks and sweeps more often; cleave damage itself is
priced by `weaponCrowd` (1, the top of its grid after the 11 Dec 2026 refit, so
a bound, not a measurement). Ranged range and melee arc's extra targets
therefore count with the arc; Keen Eye and Long Draw's range are still
underrated here.
