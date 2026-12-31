# Talents — what shipped and the kits still owed

Companion to [TALENTS.md](./TALENTS.md), which documents the rules and the
shipped content. This file records the seven-tree pass and the kits. Blade,
Destruction, Bone Choir, Kairos, Wager and Survivor have shipped kits; Defender
still holds the old Marksman nodes.

## What shipped (seven-tree pass)

| Area | State |
|------|-------|
| Trees | Seven in `public/data/talents.json`: Blade 17 nodes, Destruction 18, Bone Choir 19, Kairos 19, Wager 19, Survivor 18, Defender 10. Sorcery and Marksman are gone |
| Defender | Holds the ten ranged nodes from the retired Marksman tree (same ids, pick-one groups renamed `defender_*`) until its own kit is written. The empty-tree stub path stays in the panel and the normalizer for a future tree with no nodes |
| Destruction | New tree in Marksman's slot: spell power, element damage, crit and cooldowns. Bombs now blast through `gearSpellDamageMult`, so spell power and element damage lift the flasks too — the one behaviour change beyond data this pass |
| Kairos | Slow and stun procs plus the clock: a short HP history, one shared refused-death charge (Second Chance, which Rewind requires and supersedes), a still-time multiplier on flat reduction, and Stopped Clock freezing nearby enemies and their shots on a timer. Values are the drafts below |
| Pacts | All 21 pairs of the seven trees, same 4 / 8 / 12 ladder, drawn on the ring as 21 chords with gems on two staggered inner rings (0.72 / 0.42) so none covers a rim label |
| Panel | Seven-chip bar with `fitText` (names still truncate at seven wide), node labels fitted to the gap to their nearest neighbour in the same row, `stubSheet()` kept for a tree that ships with no nodes |
| Vocabulary | Every tree uses the shared stat/proc vocabulary; Destruction also uses its own abilities (`stillness`, `combustion`, `spellCritBurn`, `powderKeg`, `damageVsControlPct`, `critVsControlPct`, `empoweredBomb`, chaining `spellEcho`), all implemented in the talent combat modules (map below), `gearRuntime`, `DamageSystem` and `DefenseConsumables` |
| Sim | `ranged` spends in Defender (where its nodes live) and `spell-caster` in Bone Choir; a profile with no `talentBranches` spends in the core trees (Blade, Defender), so the generic profiles keep measuring what they are named for |
| Docs | `TALENTS.md` rewritten (seven-tree intro, per-tree station tables, 21-row pact table, sim paragraph); `ECONOMY_SIM.md` updated for the Bone Choir caster and the core-tree fallback |

## Where the combat rules live

The runtime is one face, fifteen rule-family modules and six HUD modules, all
in `src/talents/`. Callers still import `talentCombat.ts`: it re-exports every
family, so the old path keeps working.

| Module | Owns |
|--------|------|
| `talentCombat.ts` | The face: the learned abilities for a caller, the sweeping row, and every family re-exported |
| `talentCombatInstall.ts` | The shared hook table, the lifesteal rows, and the reset of every family |
| `talentCombatBuffRows.ts` | The live rows the HUD strip and the gear stack buffs read |
| `talentCombatScene.ts` | The player body, the night's hooks, control queries, live armour |
| `talentCombatMovement.ts` | Stillness and movement ramps, Hold the Line's steps |
| `talentCombatDefence.ts` | Hit stacks (Grit, Rebuke), mitigation, cast guards |
| `talentCombatRefusal.ts` | The refused death, its ward, Rewind's HP history, Nine Lives |
| `talentCombatCrit.ts` | The crit face: the two hit hooks, the crit reset, and the crit modules re-exported |
| `talentCombatCritChance.ts` | Crit chance rows, Combustion stacks, The Twenty-First's counter |
| `talentCombatCritDamage.ts` | Crit damage rows, Gambler's Edge and Reckless Spellweaving kills, Lucky 7 |
| `talentCombatCritRolls.ts` | The crit rolls and riders: reroll, double crit, Sharp Edge, Fate's Favour, Snake Eyes, a control |
| `talentCombatCritClock.ts` | Fate's Clock's melee-crit and spell-crit move-speed windows |
| `talentCombatCritCoin.ts` | The wager coin's live pricing, the crit flip, Wildcard's flip |
| `talentCombatStrike.ts` | Weapon hits, riposte, Second Cut, kill payouts |
| `talentCombatSpells.ts` | Burning Effigy, spell damage, Fury of Flames riders |
| `talentCombatDamage.ts` | Damage and control multipliers, stuns and the line stun |
| `talentCombatHud.ts` | The HUD face: the strip's stable tile order, the HUD modules re-exported |
| `buffDefinitions.ts` | One shared tile definition for talent, gear, Shadowform, Frost Armor, player debuffs and enemy afflictions: icon, category, priority band, stack unit, pulse rule and tooltip text (stack gain line included), plus the gear window defs and the warm-icon list |
| `talentCombatHudTypes.ts` | The tile, icon and per-frame snapshot shapes |
| `talentCombatHudEvents.ts` | The callout queue: the HUD layer's only state |
| `talentCombatHudIcons.ts` | The strip's icon art, and the icons it bakes at load |
| `talentCombatHudStacks.ts` | The tiles that report a climbing count (armour, Grit, the line, Static Charge, Rebuke) |
| `talentCombatHudWindows.ts` | The tiles that report a countdown (ward, Second Cut, Gambler's Edge, the coin) |
| `talentCombatHudRamps.ts` | The gear ramp rows, the shared stack buffs and the gear mechanic windows (aegis, riposte, thermal shock) |

Each module owns its own state and clears it in a `reset*` function, and
`resetTalentCombat()` calls them all.

Blade and Destruction have combat kits, spread across the modules in that map.
Blade: wide-arc stacks, sweeping strikes, riposte and its ward, hang on, heavy
blow, flurry and momentum stacks, crushing blow, bloodthirst. Destruction:
stillness ramp, Combustion stacks, Ignite burn, Powder Keg on crit, damage and
crit against controlled enemies, Detonate's bomb charge, and the echo roll
shared with gear. Kairos: the refused-death guard with Rewind's HP history,
Still Field's still-time reduction, and Stopped Clock's enemy/shot freeze.
Wager: the wager coin (heads pays, tails cuts, both scaled by the build's
crit) with Loaded Dice' and House Odds' crit reroll, Oddsmaker's double roll,
Sharp Edge, Lucky 7 and The Twenty-First's certain crit. Bone Choir: risen
zombies and wraiths, the Gravecall revive, spell vamp and shadow damage (19
nodes). Survivor's kit is in (18 nodes, values are
drafts). Defender still holds stats and procs only.

**Ground rule for the kit pass:** outside Destruction, a node keeps its id,
name, station, rank count and chains. Destruction was rebuilt from scratch in
v3 (new ids, ranks and prerequisites) because nothing was shipped; a save with
retired Destruction ids has that tree refunded by the normal load-time safety.
Bone Choir is the second exception: its rebuild below moves two nodes between
stations, changes three rank counts and two prerequisites, retires every
lifesteal line and adds two nodes. No Bone-Choir-only migration shipped (see
[Data migration](#data-migration)).
The Wager review pass moved Sharp Edge to station IV and Stubborn to II, raised
Loaded Deck to five ranks and added Lucky 7; its table in `TALENTS.md` is the
current source.

Weapon Mastery (Blade, station III) has two ranks of +5% melee range each,
+10% at full rank. Blade has 17 nodes / 32 ranks.
Anything that changes what a node *does* gets its table row in `TALENTS.md`
updated in the same change.

## Kairos — time, slows, stuns and the Rewind capstone

**Shipped** in `talents.json`, `talentCombat`, `DamageSystem`,
`enemySpellStatus`, `SpellCastController` and `DefenseScene`. The tree was
reworked once after its first pass; the numbers below are what data holds now
and all of them are still drafts.

**Approved scope: time control with a Rewind capstone.** Kairos owns slows and
stuns; the kit adds tempo (cooldown resets, a movement ramp, a trail), a
dodge/reflect pair at station IV, a stun-duration doubler, and a line stun.
No number in the kit has been agreed.

### What the nodes do now

| Node | Station | Kit |
|------|---------|-----|
| Slowglass | I | 30% on hit: slow 20% for 0.8 s per rank |
| Echo Step | I, 2 ranks | Moving drops a 26 WU trail dot every 250 ms; each lives 1 s at rank 1 and 2 s at rank 2, slowing 30% then 60% |
| Sands of Time | I | Move speed ramps from 1% to 10% per rank over 4 s of continuous movement, reset when you stop |
| Sandglass | I | −4% spell cooldowns per rank; moved down from IV, still needs Slowglass 2/2 |
| De-sync | II | 5% chance per rank that a hit taken deals no damage |
| Borrowed Hour | II | +5% attack speed per rank |
| Still Hour | II | +10% max HP (a new `maxHpPct` stat) and 50% less damage after mitigation while channelling a spell; needs Sands of Time 2/2 |
| Winds of Change | II | +2% slow strength per rank and +15% frost spell range and radius per rank |
| Stutter | III | Every 12 s every cooldown resets (spells, gear active, bomb and potion), with a shockwave at the player |
| Drift | III | +8% move speed and the player ↔ enemy collider is turned off; pick-one against Stutter |
| Long Second | III | 10% on hit: stun 1.2 s per rank — the tree's long, low-chance stun; gates Kairos' Due |
| Second Chance | IV | +12 max HP; first lethal blow of the night leaves 1 HP and 0.8 s ward; needs Still Hour |
| Kairos' Due | IV | When Long Second's stun procs, 50% per rank chance to stun a 35 × 200 WU line behind the target instead of only that enemy |
| Stolen Frame | IV | A hit De-sync ignored is returned to its attacker as magic damage for the hit's damage (scaled by spell power) plus a 2 s stun; needs De-sync 3/3 |
| Time Well | IV | 10% chance per rank that any stun the player applies lasts ×2; gates Still Field |
| Rewind | V | +15 max HP, −5% spell cooldowns; the first lethal blow returns the last 3 s of health and wards 1 s; needs Second Chance and supersedes its guard, so the pair spends one refusal a night; needs Attunement III (`attunement: 3`) |
| Stopped Clock | V | 25% stun 0.7 s proc; every 10 s enemies and shots within 130 WU (130 px at the default world scale) stop for 0.7 s; pick-one against Rewind |
| Due Time | V | −5% spell cooldowns per rank, and 10% damage reduction per rank after mitigation during the cast windup (`castMs`); no attunement gate (`attunement: 0`) |
| Still Field | V | +0.5 flat damage reduction per rank; ×2 after 0.6 s standing still; needs Time Well 3/3 |

Attunement: I +4% move speed, II −3% cooldowns, III a 12% slow 20% / 1 s proc.

### Where the behaviours live

- **Stuns and slows:** `EnemySpellStatusMap.applyStun` rolls Time Well's
  doubling, and `applySlow` multiplies by Winds of Change's slow strength.
  Frost blast radius and cone reach widen through `spellBlastRadiusWu` /
  `spellConeRangeWu` when the spell's type is frost.
- **De-sync and Stolen Frame:** `DamageSystem` checks the dodge before any HP
  is lost and reports the ignored hit through `talentHooks`; the scene returns
  it with `gearSpellDamageMult()` and a stun.
- **Still Hour and Due Time:** the scene reports the cast phase each frame
  (`windup` / `channeling` / idle); Still Hour reads the channel, Due Time the
  windup, and both multiply into the same after-mitigation step as Grave Pact.
- **Stutter:** `SpellCastController.resetCooldowns()`, the gear active's
  `resetActiveCooldown()` and `DefenseConsumables.resetCooldowns()`, driven by
  a timer and shockwave in `DefenseScene`.
- **Drift:** `bootstrapDefenseWorld` hands the scene its player ↔ enemy
  collider, and the scene disables it when Drift is learned.
- **Sands of Time:** `talentCombat.movingSpeedMult()` reads a movement run
  clock fed by `noteTalentMovement`, applied in `DefenseFrameTick`.
- **Echo Step / Winds of Change:** trail dots live in `DefenseScene` at their
  authored radius; frost spell areas go through `combat/rules/spellRadius.ts`
  for Winds of Change reach. Each dot draws the 64-frame frost-patch loop
  `fx_kairos_frost_trail` as a fading ground sprite (art credit in
  `CREDITS.md`). A dot slows as soon as it drops, but draws no marker until the
  deferred FX batch has loaded the sheet.
- **Kairos' Due:** when a Long Second stun proc applies (`gearProcs`), the talent
  runtime may ask the scene to stun the line behind the target instead of only
  that enemy.

### Still open

- Winds of Change widens **frost** spell blast radius and cone reach only; slow
  strength still applies to every slow the player applies.
- Slowglass's slow duration stacking with other slows is still just
  longest-wins in the status map, not a Kairos-specific rule.
- The economy model prices most of these behaviours; Drift's walk-through,
  Stolen Frame's stun and the gear-active / bomb / potion part of Stutter's
  reset are not priced ([ECONOMY_SIM.md](./ECONOMY_SIM.md)).

## Wager — crits, and the coin's cut

**Shipped** in `talents.json`, `talentCombat`, `DamageSystem`, `talentHooks`
and `DefenseScene`. Every number is a draft.

**Scope: real coin flips with a downside.** The tree's stats stay (crit chance,
crit damage, damage, attack speed); the kit makes part of its power
*conditional*: a share of the crits flip a coin, heads pays extra damage for a
window, and tails takes damage away for a window. The window can only be
replaced once every 0.5 s, so a crit-heavy build keeps it moving without
re-rolling on every hit. Failing that, the tree retakes failed crit rolls,
rolls crit twice, and guarantees one crit in every 21 hits, so Wager is lucky
rather than merely bigger.

**The payout is the build's own crit.** There is no payout stat: a flip pays
`crit chance × crit damage ÷ 50` (base 10% / +50% pays 10%), and the cut is the
same number, so a lost flip risks what a won flip pays and more crit multiplies
both harder. All In lowers
that multiplier as health falls; Lucky 7 and Oddsmaker pay extra crit damage on
special crits. A cut never takes a hit that would land below 1 damage.

### What the nodes do now

| Node | Station | Kit |
|------|---------|-----|
| Loaded Dice | I | +1% crit chance, and 40% chance a failed crit roll is taken again |
| Copper Coin | I | +2% damage; starts the coin: each crit flips it, 50% heads pays the crit-scaled bonus for 2.5 s and tails takes the same cut for 2.5 s |
| Beginner's Luck | I | +5% crit damage/rank (which raises every coin payout) |
| Double or Nothing | II | +2% crit damage/rank; the coin's payout and cut are ×2 per rank (×2, then ×4) |
| House Odds | II | +1.5% crit chance/rank, +30% chance/rank a failed crit roll is taken again (70% then 100% with Loaded Dice; needs Loaded Dice) |
| Lucky Coin | II | +4% crit damage; the coin is 60/40 (needs Copper Coin) |
| Stubborn | II | +3% crit chance/rank · 12% chance to ignore an enemy crit |
| Snake Eyes | III | +6% crit damage; an enemy crit rolls your crit chance and a success takes no damage |
| Jackpot | III | +4% crit chance; every won flip banks 1 gold, paid only if the night is won — the pick-one pair |
| Card Sharp | III | +4% attack speed and +4% move speed per rank |
| Lucky 7 | III | every 7th crit deals +50 / +100 / +777% crit damage at ranks 1–3 |
| Sharp Edge | IV | +1 weapon damage per rank for every 8% crit chance |
| All In | IV | up to +30% crit damage as health falls from 50% to 0 |
| Wildcard | IV | +15% chance/rank a failed crit still flips the wager coin (needs Lucky Coin; does not deal crit damage) |
| Oddsmaker | IV | +5% crit damage/rank; crit is rolled twice every hit, and both landing adds 30%/rank of the crit's damage (needs House Odds) |
| Loaded Deck | IV | each kill loads a card: +0.2% crit chance and +0.2% crit damage per rank per card for the night, up to 52 cards; a full deck adds +100% crit chance; each hit the player takes discards one card, down to zero; losing a card from a full deck removes the full-deck bonus until another kill refills the deck |
| The House Always Wins | V | the coin is 75/25, or 85/15 with Lucky Coin; while the coin is heads, +10% attack speed and +10% move speed |
| Fate's Favour | V | +4% crit chance; every hit taken rolls crit and a crit halves it; a lethal crit is refused for 1 HP and 1 s ward (the shared refused-death charge) |
| The Twenty-First | V | +6% crit damage, +3% damage/rank; one hit in every 21 is a certain crit (16 at rank 2, 11 at rank 3) |

Attunement: I +3% crit chance, II +8% crit damage, III +4% damage (unchanged).

### Where the behaviours live

- **The coin:** `talentCoin` keeps one window — which side is up and when it
  ends. A crit flips it after the crit's own damage is read, and the side that
  lands replaces the other: a heads roll during tails turns the window to
  heads, a tails roll during heads turns it to tails. The window can only be
  replaced once every 0.5 s (`COIN_REFRESH_MS`), so a crit burst is one gamble
  rather than a flip per hit. **Wildcard** may also flip the coin when a hit
  failed to crit, at its per-rank chance, priced from live crit stats without
  spending a sure-crit hit.
- **Pricing:** the payout is `crit chance × crit damage ÷ 50`, read live from
  the player's current stats and the crit that opened the window (whichever are
  higher; the flipping crit keeps its own Lucky 7 / The Twenty-First bonuses),
  so a stat that moved since the flip (All In at low health, Combustion stacks,
  a gear change) re-prices the open window instead of waiting for the next one.
  The cut matches the payout and neither side is capped; Double or Nothing
  multiplies both sides, Lucky Coin and The House Always Wins
  add heads, and Jackpot banks gold in its own pot that a won night pays and a
  lost night drops.
  `damageDealtMult` multiplies the coin into every hit the player deals, so
  weapon, spell and DoT damage all take it, and a cut above 100% stops the hit's
  damage: a hit that would land still deals at least 1.
- **The House Always Wins:** while the coin is heads, `coinHeadsBuffPct` reports
  +10% attack and move speed. `DefenseFrameTick` feeds the attack speed to
  `gearSetTalentAttackSpeedPct` (the gear runtime re-applies the player's swing
  timing) and multiplies the move speed into the stick velocity. Tails, a lapsed
  window or an unlearned node reads as zero.
- **Loaded Dice / House Odds:** `DamageSystem.rollCrit` asks
  `talentCritRerollPct()` after a failed roll and takes the roll again at the
  same chance. House Odds' two ranks reach 70% and 100% with Loaded Dice.
- **Oddsmaker:** `rollCrit` rolls twice whenever the node is learned; one hit is
  a normal crit, both hits add `doubleCrit.bonusPct` of the crit's damage.
- **Sharp Edge:** `DamageSystem` adds the flat weapon damage (from the player's
  active crit chance) to melee and ranged hits before the crit multiplier.
- **The Twenty-First:** the count of rolled crits lives in
  `talentCombatCritChance`; the hit whose turn it is gets +100% crit chance
  from `critChanceBonusPct`, so it goes through the same crit roll and
  crit-damage path as everything else.
- **Lucky 7:** the crit counter in `talentCombatCritDamage` pays the node's
  per-rank bonus on the seventh crit through `critDamageBonusPct`.
- **Enemy crits:** every damage kit in `enemies.json` carries its own required
  `critChancePct` / `critDamagePct`: grunt melee 10/50, bruiser melee 20/50,
  reaver melee and bolt 25/50, lobber blast 40/50, and 0/0 on every other kit
  (arrow rain ticks, javelins, sentry bolts, charger dashes, siege sapper and
  ward swipes). `DamageSystem.applyDamage` rolls the chance for hits on the
  player and adds that kit's crit damage (`50` = ×1.5); each melee step, rain
  tick, dash, shot and lob carries the kit that dealt it, so a hybrid's swing
  and bolt crit on their own numbers. Lob blasts roll once per blast.
- **Snake Eyes / Fate's Favour:** Snake Eyes only answers a crit that would
  land: `DamageSystem` rolls the player's own crit chance on that hit and a
  success takes no damage. Fate's Favour keeps its own independent roll — a crit
  of that roll halves the hit, and it is the only roll that can refuse a lethal
  blow here. The refusal shares the single refused death a night with Kairos'
  Second Chance and Rewind.
- **Visibility:** `DefenseScene` keeps one `HEADS +n%` / `TAILS −n%` label,
  moves and re-colours it on each flip (green payout, red cut) and restarts one
  fade tween. A crit-heavy build therefore allocates no text per flip.

### Still open

- Enemy crits have no dedicated feedback: the hit number and screen shake are
  the same as a normal hit, so a crit only shows through Snake Eyes' silence or
  a bigger chunk of health. A tinted floater or a short flash would read better.
- Snake Eyes is a large dodge at high crit chance (a 40% lobber crit becomes a
  ~70% damage-free hit once the player holds 70% crit), so the capstone sits
  close to old unconditional negation against crit-heavy enemies.
- The refresh gate limits the coin to two flips a second, so once a build
  crits often the window is up almost all the time and the coin's downside is
  the tails side, not downtime. Watch whether that reads as a gamble or as a
  permanent buff in play; the gate length is the lever.
- The one-window rule keeps the downside: with 75/25 heads (85/15 with Lucky
  Coin) and a flip at most every 0.5 s, a tails roll replaces the heads window
  instead of multiplying with it. At the capstone heads still dominates, so
  watch whether the window side-switches often enough to feel like a gamble; a
  heads cap (~75%) is the other lever if it does not.
- The capstone's +10% attack speed while heads is priced by the economy sim
  (`wager` strategy) as weapon haste; its +10% move speed is not priced.
- The cut matches the payout and neither side is capped, so at high crit heads
  pays a very large bonus and tails leaves hits at 1 damage for the window.
  Watch whether the uncapped heads payout climbs too far.
- The economy model prices the coin as one expected window (side shares,
  refresh gate and uptime), so a swingy Wager build reads slightly better here
  than it plays; the runtime's live re-pricing is not modelled.

## Bone Choir — raising the dead

**Shipped rebuild.** The tree used to be eighteen stat nodes with no behaviour.
This pass changes ids' stations, ranks and chains, adds two nodes and two new
engine surfaces (spell vamp, shadow damage), so the data was rebuilt like
Destruction's rather than extended. No save migration ships: the owner deletes
old saves by hand, and the load-time safety still refunds a tree whose ranks no
longer fit.

**Approved identity: spell vamp, not lifesteal.** Bone Choir stops being a
second lifesteal tree and becomes the tree that trades spell damage for a
second body on the field. Every lifesteal line becomes spell vamp — Marrow
Gift, Requiem, Kindred Bones — and the tree's subtitle changes from
"frost, spell power, borrowed strength" to "frost, spell power, spell vamp and
the risen". Lifesteal stays Blade's and gear's.

**Approved shape:** Grave Gift at station I raises a zombie; Spirit Caller (new,
station II) raises a wraith; Gravecall (station II, gated by Ossuary) raises a second zombie
and puts a revive charge on the bar; Deathless Vow raises the second wraith;
Kindred Bones and The Choir carry the ally scaling. The rebuild takes the tree
from 18 nodes / 30 ranks to **19 nodes / 33 ranks** (now **19 nodes / 31 ranks**, since Bone Wall went from five ranks to three).

### What the nodes do

| Station | Node | Ranks | Kit |
|---------|------|-------|-----|
| I | **Grave Touch** | 2 | +4% spell power per rank; allies gain +3% lifesteal per rank |
| I | **Ossuary** | 2 | +4 armour per rank; allies gain +15% of their own armour per rank (a wraith has none of its own) |
| I | **Choir Initiate** | 1 | +6 max HP per ally summoned this fight, counting every summon including a re-summon |
| I | **Grave Gift** | 1 | **Raises the zombie at night start**. Moved here from II |
| II | **Cold Hands** | 2 | +10% frost damage per rank (up from 8%); for 5 s after you cast a frost spell, melee allies' hits slow 40% |
| II | **Marrow Gift** | 2 | +1% spell vamp per rank (was +2% lifesteal) |
| II | **Spirit Caller** | 1 | **New.** Raises the wraith at night start |
| II | **Gravecall** | 1 | Raises a second zombie *(needs Ossuary 2/2)*. Also unlocks **Gravecall**, the revive charge on the bar |
| III | **Dirge** | 1 | −5% spell cooldowns; allies +10% attack speed and +3% lifesteal |
| III | **Requiem** | 1 | Each ally hit grants you 5% spell vamp for 2 s; each ally grants it separately, so two allies reach 10% |
| III | **Chorus Master** | 2 | +4% attack speed per ally currently summoned, per rank |
| IV | **Necrotic Bloom** | 2 | +8% frost damage per rank; frost spells deal 50% / 100% **additional shadow damage** *(needs Cold Hands 2/2)* |
| IV | **Bone Wall** | 3 | When any ally (zombie, wraith or contract ally) dies, a bone wall rises where it fell, blocking enemies and absorbing hits until it is destroyed or expires or the night ends. By rank 1 / 2 / 3: HP 60 / 120 / 180, duration 4 / 6 / 8 s. An enemy that touches or hits the wall takes 2 / 4 / 6 impact damage, is slowed 10% / 15% / 20% and is cursed to take 5% / 10% / 15% more damage. The slow and curse last 2 s; touch retaliation applies at most once a second per enemy per wall. Replaces the old ally damage reduction, armour and max HP bonuses |
| IV | **Deathless Vow** | 1 | +10 max HP; raises the second wraith; wraiths gain +5% lifesteal and you heal for 30% of the damage they deal *(needs Spirit Caller)* |
| IV | **Rite of Bones** | 3 | +5% damage per rank; allies gain +5% damage. No prerequisite, third rank new *(was 2 ranks, needed Grave Touch 2/2)* |
| IV | **Grave Pact** | 1 | **New.** When an ally dies, regain 20% of your max HP over 4 s and take half damage for those 4 s; the halving lands after armour and flat reduction |
| V | **The Choir** | 1 | +10% damage, +20% frost damage, +20% attack speed, and the attack speed applies to allies too; allies deal an extra 20% of their melee damage as a separate frost hit. Pick-one against Deathless |
| V | **Deathless** | 1 | Shadowform lasts 50 s; while it is up it grants +20% spell damage and +100% shadow spell damage, and each spell you cast also throws a fireball at the nearest enemy and a shadow bolt at the second nearest, both at the fireball's damage, ignoring terrain and line of sight. Pick-one against The Choir |
| V | **Kindred Bones** | 3 | +1% spell vamp per rank, no armour any more; each rank cuts the zombie revive's kill requirement by 5 |

Attunement stays frost/spell-power flavoured: I +4% spell power, II +6 max HP,
III +5% frost damage.

Chains: Necrotic Bloom ← Cold Hands 2/2, Gravecall ← Ossuary 2/2, Deathless
Vow ← Spirit Caller, Rite of Bones none, Grave Pact
none. The pick-one pairs stay: Dirge / Requiem at III and The Choir / Deathless
at V. Stations now hold I 4, II 4, III 3, IV 5, V 3.

### The two allies

Both are new entities under one controller. Neither is a second player: they
walk, pick a target and swing, and the player's dodge, ward, crit and weapon
hooks stay off their path.

| Property | Zombie | Wraith |
|----------|--------|--------|
| Raised by | Grave Gift (1); Gravecall adds a second | Spirit Caller (1); Deathless Vow adds a second |
| Max HP | 50% of the player's max HP | 30% of the player's max HP |
| Armour | 50% of the player's armour | None of its own; only talent armour |
| Melee stats | 50% of the player's — damage, attack speed, lifesteal, crit chance and crit damage are read live each swing; HP and armour are snapshotted at summon; timings, reach and arc cloned | 100% of the player's, same live/snapshot split |
| Move speed | The player's | The player's |
| Talent buffs | Spell vamp tree's armour, flat reduction, max-HP%, damage, attack speed, lifesteal, frost rider | Same, plus the wraith-specific Deathless Vow lines |
| Enemies target it? | Yes — same priority as the player, whichever is closer | No |
| Can be hit? | Yes, by anything aimed at a body | Only by a hitbox it happens to stand in — a melee swing's arc, an area blast or a shot flying through it; no shot picks it as a target |
| Collides? | No collider, but it is solid ground traffic: it paths the nav grid like an enemy, around rocks and standing structures, and only the map edge clamps it | Nothing; it passes through everything but cannot leave the map |
| Position rule | Chases the closest enemy within 320 WU of itself, wherever the player is; with nothing in reach it walks back to within 180 WU of the player | More than 420 WU away it walks straight to the player until within 46 WU; otherwise it fights |
| Target choice | Closest living enemy within 320 WU | The enemy the player most recently damaged, held until it dies; retargets when the player damages another |
| Death | Dies once, no respawn except the Gravecall charge | Can die; Deathless Vow's second wraith is a second body, not a re-raise |
| Raised at | Night start | Night start |

Zombie target priority is literal: its 320 WU aggro radius is measured from
its own body, not from the player, so it will chase a stand-off shooter that
the hero has walked away from. The 180 WU player ring is a leash of last
resort: once nothing is in reach it walks back inside it. The wraith is the
opposite: it follows the player's damage rather than proximity, which is why
enemies cannot target it.

Both swing through `DamageSystem` with a new **ally** attacker source, so
damage numbers and kill credit share one path. Ally hits do not feed
`gearProcs`, Kairos' on-hit procs, Wager's coin or Blade's flurry — those are
the player's weapon. Ally kills advance the wave and pay gold but credit no
player talent or kill-triggered gear (Bloodthirsty's HP, Blood Fury's momentum,
kill heals and cooldown refunds): the death reports its killer and the ally
path skips them. Gravecall's revive charge is the one exception, and counts an
ally killing blow `allyKillsCount` (2). Both bodies die at night end, so they
cannot bank kills or swings past the result screen. Allies do crit, with their
own inherited chance and
damage (see the table above); the crit is rolled by the ally, not by
`DamageSystem`'s player roll.

### New engine surfaces

- **Spell vamp.** A new `spellVampPct` stat: heal the player for that share of
  spell damage dealt, on the same tick the damage lands, capped at missing HP.
  It reads the same spell-damage path as spell power, so the bar, bombs and
  Necrotic Bloom's shadow rider all feed it. DoT ticks heal on each tick. A
  gear proc counts by its damage class: a magic proc pays spell vamp, an
  `impact` (physical) proc pays lifesteal. Stolen Frame's return is `arcane`,
  so it pays spell vamp. Weapon hits pay lifesteal as they always did; thorns
  is `impact` and pays lifesteal too, while structure damage and ally swings
  pay the player nothing.
- **Shadow damage.** A damage type with its own `hit-flash.json` entry and
  `damage-numbers.json` style. Frost spells with Necrotic Bloom deal a second,
  separately coloured hit; Deathless' shadow bolt is a plain shadow hit.
  `elementDamagePct:shadow` is legal in talents and gear. The twin bolts fly
  from the caster to their targets as a fire bolt and a purple-tinted shadow
  bolt; the shot is presentation only, and the hit lands instantly.
- **Arcane damage.** The seventh type, first used by Stolen Frame's reflect:
  its own hit-flash and damage-number entries, and `elementDamagePct:arcane`.
- **The revive charge.** A HUD action pinned to the right corner of the action
  row (gear actives wrap before it), not a spell slot: 0/50 kills at night
  start, +1 per enemy the player kills, +2 when an ally lands the killing blow
  (`allyKillsCount`), −5 per Kindred Bones rank. Pressing it with fewer than two
  zombies alive raises one at the player; with two alive it does nothing and
  keeps its charge. It starts at 0 every night — no charge carries over (review
  decision).
- **Grave Pact.** A last-multiplier hook on incoming damage, applied after
  armour and flat reduction (the `gearRuntime` player-hit resolver), plus a
  heal-over-time on the player. One window at a time; a second ally dying
  refreshes it rather than stacking.

### The art

Both packs are 3/4 top-down pixel art and both are free for commercial use
with a credit line; the zombie pack is the one the game's 64×64 4-dir sheets
already match.

- **Zombie — "[LPC] Zombie" by Benjamin K. Smith** (OpenGameArt,
  <https://opengameart.org/content/lpc-zombie>), CC-BY-SA 3.0 / GPL 3.0. LPC
  base 64×64, four directions, walk / swing / thrust / cast / hurt frames, plus
  optional damage overlays. Attribution is required and goes in `CREDITS.md`.
- **Wraith — "Animated Filthy Ectoplasm"** (OpenGameArt,
  <https://opengameart.org/content/animated-filthy-ectoplasm>), original by
  Winternaut, animation by Tuomo Untinen, LPC-compatible 32×64 sheet. Reads as
  a hooded spectral body at field scale. If its licence turns out to be
  share-alike in a way the project will not accept, the fallback is
  Calciumtrice's "Ghost" (CC-BY 3.0), which is a different perspective but
  reads correctly at 64 px.

Both load through the existing enemy-art path (`src/content/assets.ts`
`ENEMY_SPRITE_ASSETS` sets the shape: one 64×64 PNG per direction, nearest
filter in Boot), so no new loader is needed. The shipped assets are listed in
`ALLY_SPRITE_IDS` and `ALLY_SPRITE_ASSETS` under
`public/assets/sprites/allies/`.

### Where the behaviours live

- **`talentTypes.ts` / `normalizeTalents.ts`:** new kinds — `risenZombie`,
  `risenWraith`, `allyArmour`, `allyMaxHpPct`, `allyFlatReduction`,
  `allyLifeSteal`, `allyDamagePct`, `allyAttackSpeed`, `allyFrostRider`,
  `allyKillHeal`, `allyOnHitSlow`, `spellVampOnAllyHit`, `summonMaxHp`,
  `spellVampPct` (stat), `shadowRider`, `zombieRevive`, `gravePact`,
  `deathlessShadowform`. Unknown kinds fail the load, so schema, data and
  `TALENTS.md` ship in one change.
- **`talentLogic.ts`:** `talentAllies()` derives the night's roster — how many
  zombies, how many wraiths, each body's share of the player's stats and which
  ally buffs apply — and the ability kinds fold into `TalentAbilities` through
  `abilityAtRank` / `addAbility`.
- **`src/entities/Ally.ts`:** one factory, `kind: "zombie" | "wraith"`, owning
  the sprite, HP, swing spec and nav state. Its Arcade body is inert
  (`moves = false`, no collider), so movement is manual: the zombie follows an
  A* path around rocks and standing structures, the wraith flies straight
  through them.
- **`src/scenes/defense/DefenseAllies.ts`:** roster, spawn at night start,
  frame tick, targeting, zombie path following (replans on `enemy-ai.json`'s
  pathing cadence), deaths, the revive charge, cleanup on reset and night end.
  The scene owns it and `DefenseFrameTick` ticks it; scene setup rebuilds it
  each night.
- **`DefenseEnemyTargets` / `DefenseEnemyTick` / `ai/behaviors/*`:** enemies
  pick the closer of the player and a targetable zombie, then a landed melee
  swing catches every body in its arc through the normal hitbox test — the
  wraith is not targeted, but it is not immune to a swing either.
- **`DefenseProjectileTick`:** an enemy shot is aimed at the player or a
  targetable zombie but hits whichever body its path reaches first, so a
  wraith that crosses the shot can intercept it by accident; a blast (the
  lobber) damages every body inside its radius.
- **`DamageSystem`:** an `ally` attacker source and `team` value (allies roll
  their own crits in `DefenseAllies`), kill
  credit tagged with its source so the revive charge and player-only talents
  can tell the difference. Spell vamp hooks the player's spell damage here.
- **`gearRuntime`:** Grave Pact's halving goes in the player-hit resolver after
  armour and flat reduction.
- **`DefenseSpellResolve` / `shadowform`:** Deathless raises Shadowform's
  duration, adds the two extra projectiles on each cast, and applies the +20%
  spell / +100% shadow multipliers only while Shadowform is up.
- **Docs in the same change:** `TALENTS.md` (the whole Bone Choir table, the
  two lifesteal pact rows, the tree subtitle), `DATA_FIELDS.md` (new ability
  kinds, `spellVampPct`, `shadow` flavor), `ECONOMY_SIM.md` (the minion and
  spell-vamp terms), `CREDITS.md` (both packs).

### Data migration

None, by review decision: the owner deletes old saves by hand. The data still
changed shape (Grave Gift moved to I and Gravecall to II, Spirit Caller and Grave
Pact added, ranks and lifesteal lines changed), and that rebuild did not bump
`SAVE_VERSION` (it was 3 then; the current version is 7).
The existing load-time safety still refunds a tree whose saved ranks no longer
fit the new nodes.

### Sim and pacts

Four profiles spend in Bone Choir — `spell-caster`, `fire-caster`,
`frost-caster` and `lightning-caster`. `power.ts` prices the risen allies'
damage and effective HP and the healing from spell vamp; see
[ECONOMY_SIM.md](./ECONOMY_SIM.md).

Pacts: Bone Guard's second rank (+0.5% lifesteal, +0.5% spell vamp) and Undying's
second rank (up to +3% spell vamp at low health) match the tree. Burning Effigy, Grave
Hour, Roll the Bones and Bone Rampart keep their own shape. Bone Guard, Undying
and Bone Rampart still push this tree at the tank role, which the ally kit now
partly answers.

### Questions before implementation

**Answered, and confirmed in a browser playtest:** all drafts approved except 4
(Ossuary is a share of the ally's own armour, so a 0-armour wraith gets nothing
from it), 6 (Grave Pact lasts 4 s), 9 (Kindred Bones takes the revive cost to
35 kills, floor 5), 12 (The Choir's attack speed reaches allies, its frost is a
separate hit, and the zombie's inherited 50% stacks with the node's +20%), 14
(half of the player's damage, attack speed, lifesteal and crit, read live; HP
and armour snapshotted), 15 (the revive charge starts at 0 each night) and 17
(no save migration). Choir Initiate's +6 lands on current and max HP for every
summon, revives included, and resets each night.

Each row carries the draft the plan assumes; answering "drafts" accepts them
all.

| # | Question | Draft |
|---|----------|-------|
| 1 | Does spell vamp heal off every spell hit, including DoT ticks, bombs and Necrotic Bloom's shadow rider? Is Marrow Gift 1% per rank (2% at 2/2)? | Yes to the first; 1% per rank |
| 2 | Grave Touch's "lifelink" for allies: does it heal the ally or the player, and is it 3% per rank? | Heals the ally; 3% per rank (6% at 2/2) |
| 3 | Cold Hands: is the 5 s a buff window after any frost cast, and how long does the 40% slow last? Does the wraith count as a melee ally? | 5 s window, 2 s slow, wraith counts |
| 4 | Ossuary's ally +15/30% armour: a share of the ally's own armour (nothing for a 0-armour wraith) or of the player's armour? | **Decided: share of the ally's own armour.** The wraith gets nothing from it. Accepted as intended; Bone Wall, formerly its only armour source, now raises a wall when an ally dies |
| 5 | Choir Initiate's +6 HP: do the night-start summons count, and does every re-summon stack for the rest of the night? | **Decided: yes.** +6 current and max HP per summon, revives included, stacks, resets each night |
| 6 | Grave Pact: duration of the heal and the halving ("over rs" in the brief), does a second ally death refresh it, and do wraith deaths trigger it? | 3 s, refreshes, yes |
| 7 | Chorus Master: 4% per rank per ally (8% per ally at 2/2), on the player only? | Yes |
| 8 | Rite of Bones: allies +5% damage per rank, so +15% at 3/3, with no prerequisite? | Yes |
| 9 | Kindred Bones: 1% spell vamp per rank (3% at 3/3) and the revive cost 50 → 35? | Yes |
| 10 | Necrotic Bloom's shadow hit: a separate number and a separate hit that can feed spell vamp, or folded into the frost hit? | Separate shadow hit, feeds spell vamp |
| 11 | Deathless' fireball/shadow bolt: only while Shadowform is up, and do they count as spells for spell vamp? Is +100% shadow a flat stat? | Yes; the twin bolts, the +20% spell and the +100% shadow all apply only while Shadowform is up |
| 12 | The Choir's +20% attack speed: player only or allies too? Is the frost rider a separate 20% hit? | **Decided: allies too, separate frost hit.** A zombie therefore swings at +30% (node + inherited half) and a wraith at +40%; the double benefit is intended |
| 13 | Wraith: does "hold this target" override the 420 WU leash, and what does it do before the player has damaged anything? | Leash wins; follows the player when it has no target |
| 14 | Zombie's "half melee combat stats": damage only at 50%, with timings, reach and arc cloned? Are HP and armour snapshotted at summon? | Damage 50%, rest cloned; snapshot HP/armour, read damage live |
| 15 | Revive charge: a run resource that carries between nights, hidden until Gravecall, and does it floor at 35 kills? | **Decided:** starts at 0 every night (no carry-over), hidden until Gravecall, floor 5 kills per rank-off |
| 16 | Art: the zombie pack is CC-BY-SA 3.0 (share-alike) — acceptable with a `CREDITS.md` line? | Yes |
| 17 | Saves: `SAVE_VERSION` 4 with a Bone-Choir-only refund, every other tree kept? | Yes |

### Still open

- The Choir / Deathless pick-one now decides between ally scaling and the
  Shadowform capstone, so an ally build that wants Shadowform gives up The
  Choir's frost rider and attack speed. Accepted; watch whether it reads as a
  trap at V.
- Two zombies, two wraiths, the trail and the shot FX on a 540-wide portrait is
  a lot. The ally cap (2 + 2) is the lever.
- Spell vamp has no visible feedback: there is a heal number but nothing on the
  spell hit that says the heal came from it. One tinted "+" on the player per
  spell is the cheapest read.
- The wraith's "hold the target the player damaged" rule needs a target that
  dies to a DoT two seconds later; the retarget rule is written for the
  player's next hit, not for the DoT's.


## Survivor — the tank wage (shipped, rebuilt to 18 nodes)

**Shipped.** Every number below is a draft. The tree was rebuilt after its
first pass: Thick Hide became Adaptive Armor, Second Wind became the first of
five threshold heals, six stat nodes were replaced with behaviours, and two new
nodes (Nine Lives, Sixth Wind) were added at station V.

**Identity:** mitigation and recovery paid out for enduring, not for damage
dealt. Survivor has no crit, no spell power and no allies; it wins by not dying
while the night runs out. Blade pays for aggression, Kairos for tempo, Bone
Choir for bodies, Wager for risk — Survivor pays a wage for endurance.

**Shape: 18 nodes / 29 ranks** after Stubborn, Steady and Tough were removed. All ids that already shipped are kept
(`thick_hide` is still Adaptive Armor, `cheat_death` is Thunderous Rebuke,
`regrowth` is Regenerate) so saves and chains hold; only names, text and
effects changed. Two new ids: `sixth_wind` and `nine_lives`.

### What the nodes do

| Station | Node | Ranks | Effect |
|---------|------|-------|--------|
| I | **Adaptive Armor** | 3 | a hit taken adds +2 armour per rank for 5 s, to 3 stacks (18 armour at 3/3), each hit refreshing |
| I | **Endure** | 2 | +8 max HP |
| I | **Second Wind** | 1 | at 10% HP, heal 20% of max HP over 4 s *(needs Adaptive Armor 3/3)* |
| II | **Grit** | 3 | no base reduction; each hit taken adds +0.75 per rank, to 4 stacks (3 at 1/3, 9 at 3/3), each stack lapsing 6 s after its hit |
| II | **Iron Stomach** | 2 | +10% healing received per rank, from any source |
| II | **Third Wind** | 1 | at 20% HP, heal 25% over 5 s *(needs Second Wind)* |
| III | **Last Stand** | 1 | +6% damage; below 35% HP another +10% damage and +0.5 reduction (pick-one with Bulwark Stance; needs attunement II) |
| III | **Bulwark Stance** | 2 | +5 armour per rank while the melee weapon deals slashing damage (pick-one with Last Stand; needs attunement II) |
| III | **Fourth Wind** | 1 | at 30% HP, heal 30% over 6 s *(needs Third Wind)* |
| IV | **Regenerate** | 2 | +1% max HP a second per rank, once unhit for 3 s |
| IV | **Shieldwall** | 1 | ranged hits deal 25% less while every armour slot is mail *(needs Bulwark Stance)* |
| IV | **Iron Grit** | 2 | +1% lifesteal, +1 armour |
| IV | **Fifth Wind** | 1 | at 40% HP, heal 35% over 7 s *(needs Fourth Wind)* |
| V | **Thunderous Rebuke** | 1 | every 5 hits taken, a lightning shockwave for 200% weapon damage plus 15% max HP in a 140 WU radius, 70 WU knockback (pick-one) |
| V | **Undying Will** | 1 | +45% melee damage, rising from 60% HP to 0 (pick-one) |
| V | **Hold the Line** | 3 | +1 flat reduction every 0.5 s planted (to +3 at 3/3); one planted step decays every 0.25 s moving |
| V | **Sixth Wind** | 1 | at 50% HP, heal 40% over 8 s *(needs Fifth Wind)* |
| V | **Nine Lives** | 1 | at 1 HP, survive the hit and ignore the next 8 hits taken; a hit that would deal damage spends a charge (no size floor) *(needs Sixth Wind)* |

Chains: Second → Third → Fourth → Fifth → Sixth → Nine Lives. The pick-one
pairs are Last Stand / Bulwark Stance at III and Thunderous Rebuke / Undying
Will at V. Fourth Wind is not part of the choice. Stations hold I 3, II 3,
III 3, IV 4, V 5, so no row is wider than five orbs.

Attunement: I +3 armour, II +10 max HP, III +1 flat reduction.

### Engine surfaces

- **Live armour** — `armourStacks` (Adaptive Armor) and `slashingArmour`
  (Bulwark Stance) both need armour *during* the fight, so the scene pushes
  `talentLiveArmour()` into the gear resolver each frame and the resolver
  re-derives its armour damage-taken multiplier. `gearMeleeDamageType()` gates
  Bulwark on a slashing weapon.
- **`windHeal`** — `{ hpPct, healPct, ms }`, one per node, all collected into
  `windHeals`. `talentNightTick()` fires each once per night when HP crosses
  its threshold and pays the heal out over its own duration. The ticks go
  through `applyHealAmount`, so Iron Stomach multiplies them.
- **`healingReceived`** — multiplied into `applyHealAmount` for the player
  only, which is the one choke point every heal uses: potions, channelled
  heals, spell heals, lifesteal and spell vamp.
- **`outOfCombatRegen`** — `{ hpPctPerSec, delayMs }`, ticked from
  `talentNightTick()`; `DamageSystem` reports every landed hit, so the timer is
  exact.
- **`mailRangedGuard`** — the resolver already tells melee from ranged by the
  attacker id, so the guard multiplies only the ranged branch, and
  `gearArmourIsAllMail()` reads the five armour slots at loadout time.
- **`critIgnore`** — **Stubborn** (Wager): `rollEnemyCrit` re-rolls a landed crit as a plain hit.
- **`thunderousRebuke`** — `{ hits, weaponDamagePct, knockbackWu, radiusWu }`;
  the hit-taken report counts to five and asks the scene for the shockwave,
  which damages and knocks back everything in radius.
- **`lowHpMeleeDamage`** — `{ maxBonusPct, fromHpPct }`, applied in
  `DamageSystem` to player-dealt melee weapon hits only.
- **`nineLives`** — armed at 1 HP by the frame tick, or by the first lethal hit
  (survived at 1 HP). Each hit then costs one charge instead of HP. It sits
  *after* the ward and refusal guards, so a ward absorbs hits without spending
  charges; when the charges run out the next hit kills.
- **`gritStacks`** — `{ perStack, maxStacks, holdMs }`. The old `windowMs` was
  removed: it could never bind before `holdMs`.
- **`plantedGuard`** (removed) — Shieldwall no longer reads Hold the Line.

### Sim, pacts and open questions

`power.ts` now prices all of it: Adaptive Armor and Bulwark Stance as live
armour, the winds and Iron Stomach as healing, Grit / Hold the Line /
Last Stand / Regenerate as effective HP, Nine Lives as a hit buffer, and Shieldwall
as reduced incoming damage, and Thunderous Rebuke as damage off
hits taken. The stack and low-HP shares it assumes are `PowerModel` knobs with
documented defaults, not fitted values. Pacts are not part of this pass;
their shipped values are in `TALENTS.md`.

| Question | Answer |
|----------|--------|
| Radius of Thunderous Rebuke's shockwave? | 140 WU, with 70 WU of knockback (short enough that a melee target stays in swing range) |
| Do the winds stack, and can each fire more than once a night? | They stack; each fires once, keyed by its threshold, and a multi-threshold burst staggers them 1.2 s apart |
| Does Nine Lives spend the refusal charge? | No — it is a separate buffer, so a ward and Nine Lives can both save the player. Every hit that would deal damage spends one; sub-1 chip ticks are left to land, so the buffer cannot become permanent immunity |
| Does Undying Will stack with Last Stand? | Yes: Undying Will has no prerequisite, so both can be learned |
| Ranks of the rewritten fixed-effect nodes | 1 each (Shieldwall dropped from 2), one rank per wind and for Nine Lives |

## Defender — after Survivor

Holds the ten old Marksman nodes for now, so a ranged build has somewhere to
spend. Its own kit replaces them; its six pacts are already drawn and gated
against the parked nodes. No design drafted yet.

## Open questions for the kit pass

| Question | Why it matters |
|----------|----------------|
| The draft Rewind window (3 s) and whether it restores position | Position restore is the strongest part, but a snap-back can undo a deliberate dodge; the window itself is a feel question for play |
| Does Stopped Clock freeze projectiles or only enemies? | Settled: it freezes both projectiles and enemies every 10 s within 130 WU (see the Kairos table above) |
| Does a build with both Second Chance and Rewind bank two refusals? | No: Rewind requires Second Chance and supersedes its guard, so the pair is still one refusal a night (settled in this pass) |
| Is Still Field's bonus worth adding when standing still already powers the spell bar? | It stacks two reasons onto one play pattern, which may over-reward standing |

Every value named in these questions is a draft from the Kairos table above.
