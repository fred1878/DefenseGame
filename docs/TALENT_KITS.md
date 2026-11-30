# Talents — what shipped and the kits still owed

Companion to [TALENTS.md](./TALENTS.md), which documents the rules and the
shipped content. This file records the state of the seven-tree pass and the
behaviour each new tree still has to gain, so the next pass starts from a
written plan instead of a screenshot. Kairos is the first kit and it has
shipped.

## What shipped (seven-tree pass)

| Area | State |
|------|-------|
| Trees | Seven in `public/data/talents.json`: Blade 18 nodes, Destruction 18, Bone Choir 18, Kairos 18, Wager 19, Survivor 18, Defender 10. Sorcery and Marksman are gone |
| Defender | Holds the ten ranged nodes from the retired Marksman tree (same ids, pick-one groups renamed `defender_*`) until its own kit is written. The empty-tree stub path stays in the panel and the normalizer for a future tree with no nodes |
| Destruction | New tree in Marksman's slot: spell power, element damage, crit and cooldowns. Bombs now blast through `gearSpellDamageMult`, so spell power and element damage lift the flasks too — the one behaviour change beyond data this pass |
| Kairos | Slow and stun procs plus the clock: a short HP history, one shared refused-death charge (Second Chance and Rewind), a still-time multiplier on flat reduction, and Stopped Clock freezing nearby enemies and their shots on a timer. Values are the drafts below |
| Pacts | All 21 pairs of the seven trees, same 4 / 8 / 12 ladder, drawn on the ring as 21 chords with gems on two staggered inner rings (0.72 / 0.42) so none covers a rim label |
| Panel | Seven-chip bar with `fitText` (names still truncate at seven wide), node labels fitted to the gap to their nearest neighbour in the same row, `stubSheet()` kept for a tree that ships with no nodes |
| Vocabulary | Every tree uses the shared stat/proc vocabulary; Destruction also uses its own abilities (`stillness`, `combustion`, `spellCritBurn`, `powderKeg`, `damageVsControlPct`, `critVsControlPct`, `empoweredBomb`, chaining `spellEcho`), all implemented in `talentCombat`, `gearRuntime`, `DamageSystem` and `DefenseConsumables` |
| Sim | `ranged` spends in Defender (where its nodes live) and `spell-caster` in Bone Choir; a profile with no `talentBranches` spends in the core trees (Blade, Defender), so the generic profiles keep measuring what they are named for |
| Docs | `TALENTS.md` rewritten (seven-tree intro, per-tree station tables, 21-row pact table, sim paragraph); `ECONOMY_SIM.md` updated for the Bone Choir caster and the core-tree fallback |

Blade and Destruction have combat kits (`src/talents/talentCombat.ts`).
Blade: wide-arc stacks, sweeping strikes, riposte and its ward, hang on, heavy
blow, flurry and momentum stacks, crushing blow, bloodthirst. Destruction:
stillness ramp, Combustion stacks, Ignite burn, Powder Keg on crit, damage and
crit against controlled enemies, Detonate's bomb charge, and the echo roll
shared with gear. Kairos: the refused-death guard with Rewind's HP history,
Still Field's still-time reduction, and Stopped Clock's enemy/shot freeze.
Wager: the wager coin (heads pays, tails cuts, both scaled by the build's
crit) with Loaded Dice' and House Odds' crit reroll, Oddsmaker's double roll,
Sharp Edge, Lucky 7 and The Twenty-First's certain crit. Bone Choir, Survivor
and Defender are stats and procs only for now.

**Ground rule for the kit pass:** outside Destruction, a node keeps its id,
name, station, rank count and chains. Destruction was rebuilt from scratch in
v3 (new ids, ranks and prerequisites) because nothing was shipped; a save with
retired Destruction ids has that tree refunded by the normal load-time safety.
The Wager review pass moved Sharp Edge to station IV and Roulette to II, raised
Loaded Deck to five ranks and added Lucky 7; its table in `TALENTS.md` is the
current source.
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
| Long Second | I | 10% on hit: stun 1.2 s per rank — the tree's long, low-chance stun |
| Sands of Time | I | Move speed ramps from 1% to 10% per rank over 4 s of continuous movement, reset when you stop |
| Sandglass | I | −4% spell cooldowns per rank; moved down from IV, still needs Slowglass 2/2 |
| Time Well | II | 10% chance per rank that any stun the player applies lasts ×2 |
| De-sync | II | 5% chance per rank that a hit taken deals no damage |
| Borrowed Hour | II | +5% attack speed per rank |
| Still Hour | II | +10% max HP (a new `maxHpPct` stat); needs Sands of Time |
| Stutter | III | Every 12 s every cooldown resets (spells, gear active, bomb and potion), with a shockwave at the player |
| Drift | III | +8% move speed and the player ↔ enemy collider is turned off; pick-one against Stutter |
| Echo Step | III | Moving drops a 26 WU trail dot every 250 ms; each lives 1.5 s and slows 25% for 0.6 s |
| Winds of Change | III | +3% slow strength per rank and +30% radius on every blast that carries a slow |
| Second Chance | IV | +12 max HP; first lethal blow of the night leaves 1 HP and 0.8 s ward; needs Still Hour |
| Still Field | IV | +1 flat damage reduction per rank; ×2 after 0.6 s standing still; needs Time Well 2/3 |
| Kairos' Due | IV | 10% chance per rank on a weapon hit: stun 0.5 s, and stun every enemy in a 35 WU wide, 200 WU long line behind the target |
| Stolen Frame | IV | A hit De-sync ignored is returned to its attacker for the hit's damage (scaled by spell power) plus a 2 s stun; needs De-sync 3/3 |
| Rewind | V | +15 max HP, +2 flat reduction; the first lethal blow returns the last 3 s of health and wards 1 s |
| Stopped Clock | V | 25% stun 0.7 s proc; every 10 s enemies and shots within 260 px stop for 0.7 s; pick-one against Rewind |
| Due Time | V | −5% spell cooldowns per rank |

Attunement: I +4% move speed, II −3% cooldowns, III a 12% slow 20% / 1 s proc.

### Where the behaviours live

- **Stuns and slows:** `EnemySpellStatusMap.applyStun` rolls Time Well's
  doubling, and `applySlow` multiplies by Winds of Change's slow strength, so
  procs, spells and the trail all share both.
- **De-sync and Stolen Frame:** `DamageSystem` checks the dodge before any HP
  is lost and reports the ignored hit through `talentHooks`; the scene returns
  it with `gearSpellDamageMult()` and a stun.
- **Stutter:** `SpellCastController.resetCooldowns()`, the gear active's
  `resetActiveCooldown()` and `DefenseConsumables.resetCooldowns()`, driven by
  a timer and shockwave in `DefenseScene`.
- **Drift:** `bootstrapDefenseWorld` hands the scene its player ↔ enemy
  collider, and the scene disables it when Drift is learned.
- **Sands of Time:** `talentCombat.movingSpeedMult()` reads a movement run
  clock fed by `noteTalentMovement`, applied in `DefenseFrameTick`.
- **Echo Step / Winds of Change:** trail dots live in `DefenseScene`; every
  spell blast radius goes through `combat/rules/spellRadius.ts`, which widens
  the area when the spell's on-hit applies a slow, so the damage radius,
  telegraph and FX always match.
- **Kairos' Due:** a weapon-hit hook (`gearProcs`) calls back into the talent
  runtime, which asks the scene to stun the target and the line behind it.

### Still open

- Winds of Change widens a blast only when the spell itself applies a slow in
  its area; slows delivered by a separate zone or cone keep their authored
  radius.
- Slowglass's slow duration stacking with other slows is still just
  longest-wins in the status map, not a Kairos-specific rule.
- None of these behaviours is priced by the economy model, so `power.ts` reads
  Kairos weaker than play does.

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
`crit chance × crit damage ÷ 50` (base 10% / +50% pays 10%) and the cut is half
that, so upside is twice downside and more crit multiplies harder. All In lowers
that multiplier as health falls; Lucky 7 and Oddsmaker pay extra crit damage on
special crits. A cut never takes a hit that would land below 1 damage.

### What the nodes do now

| Node | Station | Kit |
|------|---------|-----|
| Loaded Dice | I | +4% crit chance/rank, and 40%/rank chance a failed crit roll is taken again |
| Copper Coin | I | +3% damage; starts the coin: each crit flips it, 50% heads pays the crit-scaled bonus for 2.5 s and tails takes half that for 2.5 s |
| Beginner's Luck | I | +6% crit damage/rank (which raises every coin payout) |
| Double or Nothing | II | +10% crit damage/rank; the coin's payout and cut are ×2 per rank (×2, then ×4) |
| House Odds | II | +2% crit chance/rank, +30% chance/rank a failed crit roll is taken again (70% then 100% with Loaded Dice; needs Loaded Dice) |
| Lucky Coin | II | +5% crit damage; the coin is 60/40 (needs Copper Coin) |
| Roulette | II | +5% crit chance/rank |
| Snake Eyes | III | +12% crit damage; an enemy crit rolls your crit chance and a success takes no damage |
| Jackpot | III | +6% crit chance; every won flip banks 1 gold, paid only if the night is won — the pick-one pair |
| Card Sharp | III | +4% attack speed and +4% move speed per rank |
| Lucky 7 | III | every 7th crit deals +50 / +100 / +777% crit damage at ranks 1–3 |
| Sharp Edge | IV | +1 weapon damage per rank for every 10% crit chance |
| All In | IV | up to +100% crit damage as health falls from 50% to 0 |
| Wildcard | IV | +3% damage/rank |
| Oddsmaker | IV | +6% crit damage/rank; crit is rolled twice every hit, and both landing adds 30%/rank of the crit's damage (needs House Odds) |
| Loaded Deck | IV | +3% crit chance and +3% crit damage per rank, 5 ranks |
| The House Always Wins | V | the coin is 75/25, or 85/15 with Lucky Coin; while the coin is heads, +10% attack speed and +10% move speed |
| Fate's Favour | V | +4% crit chance, +1 damage reduction; every hit taken rolls crit and a crit halves it; a lethal crit is refused for 1 HP and 1 s ward (the shared refused-death charge) |
| The Twenty-First | V | +6% crit damage, +3% damage/rank; one hit in every 21 is a certain crit (16 at rank 2, 11 at rank 3) |

Attunement: I +3% crit chance, II +8% crit damage, III +4% damage (unchanged).

### Where the behaviours live

- **The coin:** `talentCombat` keeps one window — which side is up and when it
  ends. A crit flips it after the crit's own damage is read, and the side that
  lands replaces the other: a heads roll during tails turns the window to
  heads, a tails roll during heads turns it to tails. The window can only be
  replaced once every 0.5 s (`COIN_REFRESH_MS`), so a crit burst is one gamble
  rather than a flip per hit.
- **Pricing:** the payout is `crit chance × crit damage ÷ 50`, read live from
  the player's current stats and the crit that opened the window (whichever are
  higher; the flipping crit keeps its own Lucky 7 / The Twenty-First bonuses),
  so a stat that moved since the flip (All In at low health, Combustion stacks,
  a gear change) re-prices the open window instead of waiting for the next one.
  Double or Nothing multiplies both sides, Lucky Coin and The House Always Wins
  add heads, and Jackpot banks gold in its own pot that a won night pays and a
  lost night drops.
  `damageDealtMult` multiplies the coin into every hit the player deals, so
  weapon, spell and DoT damage all take it, and a cut never zeroes a hit that
  would land: the tails side leaves it at 1 damage.
- **The House Always Wins:** while the coin is heads, `coinHeadsBuffPct` reports
  +10% attack and move speed. `DefenseFrameTick` feeds the attack speed to
  `gearSetTalentAttackSpeedPct` (the gear runtime re-applies the player's swing
  timing) and multiplies the move speed into the stick velocity. Tails, a lapsed
  window or an unlearned node reads as zero.
- **Loaded Dice / House Odds:** `DamageSystem.rollCrit` asks
  `talentCritRerollPct()` after a failed roll and takes the roll again at the
  same chance. House Odds' two ranks sum to 100%.
- **Oddsmaker:** `rollCrit` rolls twice whenever the node is learned; one hit is
  a normal crit, both hits add `doubleCrit.bonusPct` of the crit's damage.
- **Sharp Edge:** `DamageSystem` adds the flat weapon damage (from the player's
  active crit chance) to melee and ranged hits before the crit multiplier.
- **The Twenty-First:** the count of rolled crits lives in `talentCombat`;
  the hit whose turn it is gets +100% crit chance from
  `critChanceBonusPct`, so it goes through the same crit roll and crit-damage
  path as everything else.
- **Lucky 7:** the crit counter in `talentCombat` pays the node's per-rank bonus
  on the seventh crit through `critDamageBonusPct`.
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
- The tails cut floors a hit at 1 damage, so Double or Nothing's ×4 cut can no
  longer turn a build's damage off, but at high crit it does flatten every hit
  to 1 for the window; that needs a balance pass before shipping.
- The economy model prices the coin as one expected window (side shares,
  refresh gate and uptime), so a swingy Wager build reads slightly better here
  than it plays; the runtime's live re-pricing is not modelled.

## Bone Choir, Survivor — after Wager

Sketches only; each already has the stat skeleton in `talents.json`.

- **Bone Choir** — raising allies. The tree's frost/spell nodes stay; the kit
  adds the minion side: Grave Gift and Deathless Vow become the nodes that
  bring a risen ally up, Kindred Bones and The Choir the ones that make the
  ally hit harder. Needs a small allied-entity runtime (spawn, follow, attack,
  expire) that the defense scene can own, and a cap on how many are up.
- **Survivor** — the tank wage. Flat reduction already stacks (Grit, Shieldwall,
  capstones). The kit adds the thing the reduction is paid for: Cheat Death
  becomes the shared refuse-death guard, and Hold the Line converts standing
  ground into damage reduction that decays when the player retreats.
- **Defender** — holds the ten old Marksman nodes for now, so a ranged build
  has somewhere to spend. Its own kit replaces them; its six pacts are already
  drawn and gated against the parked nodes.

## Open questions for the kit pass

| Question | Why it matters |
|----------|----------------|
| The draft Rewind window (3 s) and whether it restores position | Position restore is the strongest part, but a snap-back can undo a deliberate dodge; the window itself is a feel question for play |
| Does Stopped Clock freeze projectiles or only enemies? | Frozen projectiles are the memorable half, but they need a clock the projectile runtime reads |
| Do Second Chance and Rewind share one charge when both are learned? | They are on different rows (IV and V), so a build can have both; two refusals per night may be too much |
| Is Still Field's bonus worth adding when standing still already powers the spell bar? | It stacks two reasons onto one play pattern, which may over-reward standing |

Every value named in these questions is a draft from the table above.
