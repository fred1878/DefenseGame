# Economy and progression simulator

A headless Monte Carlo sim of the night → town → night campaign, used to tune
prices, rewards, drop rates and wave difficulty. It imports the real game code
(`src/gear/*` item generation, loot, shops, pricing and stats; wall upgrades
via `upgradeWall`; `createNewSave`; the night-end path
`resolveCampaignNightEnd`) and the bundled JSON in `public/data/`, so formulas are not
duplicated. Code: `src/sim/economy/`.

For how rarity and item level work, see [ITEMS.md](ITEMS.md) (also embedded
at the bottom of the HTML report).

## Run it

```bash
npm run sim:economy                          # 1000 runs × every strategy, seed 1
npm run sim:economy -- --runs 200 --strategy balanced
npm run sim:economy -- --strategy wager-survivor --runs 60  # pact build (Wager + Survivor)
npm run sim:economy -- --win-model fixed --win-rate 0.85
npm run sim:economy -- --set loot.sellBackPct=30 --set waves.10.rewardGold=170
npm run sim:economy -- --overrides my-tuning.json --out sim-output/tuning-a
npm run sim:bands                             # fixed seed vs docs/sim-baselines/economy.json
npm run sim:gear-vs-talents                   # gear vs talents on the same save (below)
npm run test:sim                              # the sim's own Vitest suite (advisory, not in verify)
npm run sim:economy -- --help
```

On a GitHub runner (an agent container can run out of resources on big sweeps):
**Actions → Simulation sweeps → Run workflow** with `mode: economy`, or
dispatch `sim.yml` with `workflow_dispatch`. It takes `runs`, `seed`,
`strategy`, `jobs` and optional `reseeds` (e.g. `2-20`, which refits the band
tolerances for the selected strategies), plus optional `model` (a fitted model
file to score the run with instead of the shipped defaults) and `sets`
(comma-separated `--set` expressions such as `waves.20.rewardGold=200`, to test
one data lever without editing `public/data`), and uploads `sim-output/` as the
`economy-sim` artifact (7 days). A run that already commits its results
(`write_baseline`, or `commit_results_to` set) instead uploads only the report
and log files (`sim-output/sim/headline.json`, `curve.md`, `console.txt`, and
`sim-output/bands.json` when a band fit was written) as `economy-sim-report`
for 7 days; the raw output and per-seed folders are not kept. `mode:
fight-model` replays the saves in the real game
and then either sweeps one power-model knob (`task: sweep`), refits the whole
model on those fights (`task: refit`), fits one model per regime
(`task: regimes`) or only scores a model against them (`task: report`); see
"The `crowdControl` 0".

### Full-size replay with `model`

A dispatch reproduces either fight baseline without refitting anything: mode
`fight-model`, `task: report`, `fight_strategies: all`, `fight_tiers:
p10,p50,p90`, `fight_runs: 150`, and `nights` left at the default fourteen
(7–20). Thirty-one strategies × three tiers × fourteen nights is 1,302 fights.
`model` takes the fit whose coefficients are scored; left blank, the report
scores the shipped model (`DEFAULT_POWER_MODEL`), so
`commit_results_to: docs/sim-baselines/fights-nights-7-20.md` with `model`
blank writes the shipped model's table there — the 7–20 counterpart of
`fights-nights-5-12.md`. `fight_runs: 150`
campaigns per strategy is the same runner budget as the default 600 over eight
`diverse` builds; the workflow's own comment prices the 7–20 replay at about
100 minutes on a 4-vCPU runner, against the job's 360-minute timeout. The
default sample is 8 builds × 5 evenly spaced power tiers × 14 nights = 560
fights, measured at 1 hour 43 minutes on run 120 (12 Dec 2026) — about a third
of the job's 360-minute timeout, and well under the 2¼ hours the slow per-fight
rate that put the 980-fight sweep past four hours would predict. The fights job
uses GitHub's 360-minute maximum. `task: enemy-power` cuts its nights list into
five contiguous parts and runs one job per part, because the 1,000-fight
nights 1–25 sweep plus its paired enemy replay filled the limit on a slow
runner (runs 51068612376 and 51214123267, 22–23 Dec 2026). Each part plays and
replays a fifth of the nights and writes its own night factors to
`fights/sweep/enemy-power.md` in its `fight-model-enemy-power-part-<n>-results`
artifact (the corpus saves are `fight-model-enemy-power-part-<n>`); read the
five parts together for the full nights 1–25 table. Every other fight task is
still one job with the whole nights list.

For the nights 5–12 table, leave `model` blank (the shipped model) and
set `nights: 5,6,7,8,9,10,11,12` with
`commit_results_to: docs/sim-baselines/fights-nights-5-12.md` — 720 fights at
the same roster and tiers. `report` writes `summary.md` (the `Fights:` line,
then per-night, per-strategy and per-cell tables), which the commit step
copies to `commit_results_to` and lands via `scripts/land-sim-result.sh`: on
the branch tip, or on the shared `sim/results` branch and its pull request
when `main` rejects the push.

`model` changes only what the fights are scored against; `task: refit`
is the task that replaces the coefficients. The sample is seeded (`--seed 1`,
fixed 1/60 s fight steps), so the same inputs replay the same fights.

The sample a dispatch plays is chosen by `fight_stratify` (default `power`):
`power` ranks each night's saves by the model's own power ratio, the axis the
win model is read on and the one the committed baselines were played on, so a
default dispatch replays their fights at the same tiers. `gear` is opt-in: it
ranks by the summed item levels the run carries, a model-independent axis, so a
`gear` run is not the same fights at the same tiers.
`fight_seed` is the fight RNG seed, and `fight_corpus` names an earlier
dispatch's run id: its `fight-model-<task>` artifact carries only the sweep
saves (`fights/sweep/snapshots.json`) and keeps them 90 days, and the cleanup
keeps at most the newest two copies per task name. An `enemy-power` run splits
into five parts, so its corpus artifacts are `fight-model-enemy-power-part-1`
to `-part-5`, and the download merges their snapshots into one file. The
replay scores that run's fights again instead of playing the sim, which is how
a report and a refit are compared on one sample. The run's reports, fit
results and logs are in the `fight-model-<task>-results` artifact (the five
`fight-model-enemy-power-part-<n>-results` artifacts for `enemy-power`), kept
7 days.

The run checks its inputs before the replay: a model path that does not parse,
a malformed `nights` or `fight_tiers` list, or a corpus id that is not a run
id fails in seconds instead of after the 100-minute replay.

### What the report carries

Four additions are there to read a result rather than trust it:

- **Quality gates.** Rows whose telemetry says the fight did not happen are
  dropped before scoring and counted on a `Dropped … recorded fights` line:
  the time cap hit, no enemies ever on the map, a win that dealt no damage, a
  win in under two seconds. A bot regression then reads as dropped fights,
  not as a balance win. Older runs without the telemetry are kept.
- **Intervals.** The `Fights:` line carries a 95% bootstrap interval on log
  loss and Brier, resampling fights with a fixed seed, so a difference inside
  the interval is not read as an effect. `--bootstrap 2000` sets the count and
  `--bootstrap 0` turns intervals off.
- **Model comparison.** `--model a.json,b.json` scores both models on the same
  fights and prints a paired table: each model's log loss with its interval,
  and the change against the first with an interval from resampling one fight
  at a time and scoring both models on it.
- **A content stamp.** The last line is
  `Content: waves@… enemies@… player@… spells@… items@… model@…`.
  `npm run check:sim-stamp` recomputes it and fails when a committed report
  was measured on data that has since moved (reports written before the stamp
  existed are listed as unstamped).

`sweep` prints the same interval per value, so a knob's curve is read as a
range; `fit` prints a start-vs-fitted coefficient table with the `atBound`
edges marked, and the paired interval of the improvement on the fights it was
fitted on — the "what changed" paragraph without the transcription.
`task: regimes` fits one model on either side of the regime shift the report
detects and commits `docs/sim-baselines/power-model-regimes.json` and `.md`;
`min_night` moves the train / held-out split for both tasks, which used to be
pinned at night 13.

Result files land on the branch tip, so their diff is only the files the run
recorded, and a run dispatched on a code branch never commits to it: a bot
commit at a feature pull request's head carries no checks, so that result
lands on the shared `sim/results` branch instead. `main` requires a pull
request, so its result takes the same branch. That branch keeps one commit per
landing (merging `main` in when either moved) and its pull request targets
`main`, not the branch the run played on, so merging (then deleting) that
branch leaves the result pull request open. The step adds this run's result
instead of replacing the branch, so a later run never erases an earlier run's
files: a file measured again is updated by the newest run that recorded it, and
the step rewrites the same pull request's title and description to name that
newest landing. Consecutive runs therefore leave one result pull request with
every landing in its history, rather than one branch each.

Output goes to `sim-output/` (gitignored):

| File | Contents |
|---|---|
| `report.html` | Self-contained report (no scripts/network): strategy table, charts (gold, power vs difficulty, rarity mix, affordability), per-night tables, blacksmith price table, item-system explainer |
| `nights.csv` | One row per strategy × night: reach %, losses, flag, rarity mix, and p10/p50/p90 of every per-night metric |
| `trader-stock-bands.csv` | Per strategy and night band (5–10, 11–20, 21–25): mean and min % of trader gear rows in weapons / armour / jewellery (after each town restock). Console and `report.html` show the same table; when both ran, `balanced` and `shop-investor` are listed first. |
| `runs.csv` | One row per run (totals, losses, final power) |
| `summary.json` | Everything above, machine-readable |

A run costs roughly linearly in `runs × strategies × nights`. Power, score and
talent effects are memoised per gear / talent object, so the same candidate
loadout is only rated once per night; 60 runs over 20 nights took about 290
seconds with `--jobs 4` on the 27-strategy roster of the 29 Nov 2026 refit
(runs replay many more lost nights than before), so the current 31 strategies
run roughly a tenth longer, and one thread takes about three times that
(strategies are pulled from one shared queue, so workers stay busy even though
`ranged` takes twice as long as `saver`). Run a single strategy for a quick
check, and send big sweeps to `sim.yml` rather than an agent container.

## Options

| Flag | Default | Meaning |
|---|---|---|
| `--runs N` | 1000 | Runs per strategy |
| `--seed N` | 1 | Base seed; run *i* uses seed + i (same seeds for every strategy) |
| `--strategy S` | all | `all` or one strategy id (see Strategies below) |
| `--nights N` | waves.json length | Campaign length |
| `--win-model` | power | `power` (power vs difficulty) or `fixed` |
| `--win-rate P` | 0.85 | Win chance per attempt for `--win-model fixed` |
| `--jobs N` | 1 | Worker threads pulling strategies from one queue; 1 runs in-thread |
| `--set file.path=value` | – | Override any data value (repeatable). Files: `items`, `loot`, `shops`, `consumables`, `waves`, `buildings`, `player`, `enemies`, `spells`, `talents`, `structures`, `wall_defenses`. Object keys and array indexes are path segments (e.g. `waves.10.rewardGold`). Values are parsed as JSON, else string |
| `--overrides file.json` | – | `{ "loot": { "sellBackPct": 30 }, ... }` deep-merged (arrays replace) |
| `--no-sell` | – | Never sell surplus drops |
| `--no-talents` | – | Never spend talent points (compare against talent builds) |
| `--model fitted.json` | – | Power model knobs from a fitted model file (`npm run sim:fights -- fit --out`); the flags below override it |
| `--still-share`, `--moving-share` | 0.1, 0.5 | Share of the fight standing still (whole bar auto-casts) and moving (instant spells only) |
| `--crowd-area`, `--exposure` | 640000, 0.5 | Crowd area (wu²) for area hits; incoming damage × (kill time ÷ fight time)^exposure |
| `--move-avoid` | 0.5 | Share of incoming damage a +100% move speed bonus avoids |
| `--near-wall` | 0.5 | Share of the fight within a Wallbond item's range of the wall |
| `--grace`, `--threat`, `--steepness` | 45, 0.35, 2 | Power model knobs (below) |
| `--weights O,D,W` | 0,0.9,0.1 | Offence, defence and wall exponents of the power ratio. Offence still counts through `exposure` (fast kills take less damage) |
| `--easy`, `--hard` | 2, 1 | Power-ratio thresholds for the "too easy"/"too hard" flags |
| `--bands FILE` | – | Compare this run's fixed-seed metrics with a band file and exit 1 on drift |
| `--write-bands FILE` | – | Write this run's metrics as a band file |
| `--band-seeds DIRS` | – | With `--write-bands`: comma-separated output folders of the same run on other seeds; fits per-strategy tolerances from their spread |
| `--out DIR` | sim-output | Output folder |
| `--quiet` | – | Skip the console tables |

## What a run does

Randomness is split into independent streams per (seed, subsystem, night,
attempt): night rolls, loot, shop stock and trader rerolls. Shop luck cannot
shift the win rolls (or the other way around), so the same seed gives every
strategy the same run of night luck — a paired comparison, not two different
campaigns. Stream seeds are in `streamSeed` (`simulate.ts`).

Per night attempt:

1. **Fight.** Win chance from the win model (below). If the chance is under
   75% the strategy uses all its potions and bombs first. The power model then
   resolves the night **spawn group by spawn group** (`resolveNightStages`,
   `stages.ts`): each group is scored with the HP and wall budget left after
   the groups before it, the night's fitted chance is split across groups by
   their risk, and survival is rolled in spawn order. The night chance is
   unchanged (the stage chances multiply to it), but a loss now records which
   group broke the player, on which resource (offence / defence / wall), and
   how much HP and wall were left. The `fixed` model keeps one roll per night
   so economy runs stay pure.
2. **Result** via the game's own `resolveCampaignNightEnd` (same as the real night end): a win pays
   `rewardGold` and advances; a loss pays `loot.lostNightGoldPct` (15%) and repeats the night (capped at
   nights × 4 attempts, then the run is "unfinished"). Drops come from
   `rollNightDrops` (won / lost table) into the bag; full bag ⇒ auto-sold.
   The wall takes no wear: every night starts at its full max HP.
   The sim plays the 25 authored nights (`waves.json`); the campaign itself continues past them in the game.
3. **Town.** Shops restock (`ensureShopStock`: trader stock and blacksmith
   masterworks at the bought shop level), blacksmith catalogue unlocks by
   night. The strategy equips upgrades, sells surplus at `sellBackPct`, and
   first sells any bag item that matches a trader **buy request** (best
   payout first, 155% of the item's value), then spends gold: wall levels (`upgradeWall`), gear, potions, shop
   levels (`upgradeShop`, which restocks that shop) and trader rerolls
   (`rerollTrader`) — all through the game's own functions.

### Strategies

The roster is 31 strategies (`STRATEGY_IDS` in `src/sim/economy/simulate.ts`);
`--strategy all` plays all of them. The Kairos and tree-order sweeps below are
opt-in and are not in that count.

Spending plans:

- **walls-first** – buy every wall level it can, then gear.
- **gear-first** – best gear upgrade per gold until nothing helps, then walls.
- **balanced** – greedy: whatever (gear or wall level) gives most power per gold.
- **potion-hoarder** – buy the cheapest potions/bombs until stacks are full or gold runs out, then balanced.
- **no-spend** – never buys; drops only. A baseline for "is the shop needed?".
- **shop-investor** – buys shop levels first (cheapest next level of either shop), then balanced.
- **reroller** – buys trader levels first, balanced, then rerolls the trader
  (up to 3 times a day, only while it has at least 2× the reroll cost) and
  shops again after each reroll.

Spell builds: every caster profile carries its own bar
(`src/sim/economy/simulate.ts`) — the starting bar for spell-caster, fire for
fire-caster and destruction, frost for frost-caster and kairos, lightning for
lightning-caster. Each of those bars also carries `heal` and `flash_heal` and
`shadow_bolt`, and is put in auto-cast order (cooldown spells longest first,
then a stationary filler, then `shadow_bolt` last so it casts while moving;
`profileBarSlots`). The run writes it onto the save's spell bar, so the
real-fight harness replays the same spells the power model priced (before
29 Nov 2026 the save kept the starting bar). The `spell-caster` profile is
spell-only (`noMelee`): its power drops weapon and melee damage and prices
only spells. The power model reads control, DoT and area from whichever bar
the profile uses, so the same talent is priced differently on a fire and a
frost build. The default starting spell bar (`createDefaultSpellBarSlots` in
`src/content/spells.ts`) uses the same order: cooldown spells first, spammable
spells after them, `shadow_bolt` last.

Gear-priority profiles (balanced spending, but gear is scored as
`power ratio × focus stat / focus stat with no gear`, so they chase their stat
while still caring about overall power):

- **melee-dps** – melee DPS (weapon damage, attack speed).
- **ranged** – ranged DPS.
- **spell-caster** – average spell damage multiplier (spell power, element and named-spell boosts).
- **fire-caster**, **frost-caster**, **lightning-caster** – throw the same Bone
  Choir kit on three different bars (fire/blast, frost/control, lightning),
  scored by spell DPS, so the sim prices each spell build rather than one bar
  for every caster.
- **tank** – effective HP (armour, HP).
- **sustain** – lifesteal (`1 + lifesteal% / 10`).
- **wall-turtle** – walls first, then gear scored by effective HP; keeps spare gold.

Mixed / deeper agents:

- **saver** – balanced, but only buys rare-or-better gear: it hoards through
  cheap upgrades to afford quality.
- **lookahead** – balanced, but scores an upgrade by the geometric mean of its
  power ratio on the coming night *and* the next one, so it buys for the wave
  that is about to get harder.
- **adaptive** – balanced, but its gear focus flips between effective HP and
  offence DPS depending on which ratio is currently behind.
- **request-flipper** – balanced, then buys shop items that match an
  outstanding trader buy request when the payout beats the price (155% of
  value), and sells them to the request.
- **kairos** – balanced spending, every talent point in Kairos. The bar
  opens on Shadowform, then a frost bar (slows, roots, stuns) so the tree's
  control synergies are live, and bombs are carried for their knockback.
  Ice Wall is never placed on a sim bar.
- **blade** – balanced spending, every talent point in Blade (melee).
- **destruction** – balanced spending, every talent point in Destruction, with
  a fire / blast / burn bar and bombs carried: Detonate and Fuse Cutter pay
  only on bombs a build has.
- **wager** – balanced spending, every talent point in Wager: crit chance and
  damage, the rerolled crits and the coin.
- **survivor** – balanced spending, every talent point in Survivor (armour,
  HP, flat mitigation), gear and talents scored by the night's **defence
  ratio** rather than effective HP, so flat reduction (Grit, Hold the Line,
  Last Stand) counts instead of scoring as a tie.
- **survivor-gear**, **survivor-walls** – the same tank on gear-first and
  walls-first spending: a defence build that pours gold into armour versus one
  that pours it into walls, which is what separates defence from wall weight
  in a refit.
- **survivor-caster** – the same tank on a frost bar, so defence variation is
  measured against a different damage profile instead of one melee build.
- **hybrid** – walls to level 5, then best-upgrade-per-gold, then shop levels
  and trader rerolls (a mix of the wall, gear and shop plans).

- **fortifier** – balanced, plus Gravewright's Yard and structures: from night 3
  it repairs, buys Yard levels (2 from night 6, 3 from night 11) and spends up
  to 35% of its gold per visit on the structure with the best power gain per
  gold. See "Structures" below.
- **adventurer** – balanced spending, and each calendar day on the ready town
  activities (`playAdventurerDay`).

walls-first, gear-first, balanced, the gear-priority profiles (except
wall-turtle), saver, lookahead, adaptive, request-flipper, shop-investor and
reroller put any gold left after their plan into shop levels, then shop again
at the new level. All strategies equip strictly better items and (unless
`--no-sell`) sell the rest of the bag.

### Kairos sweep

`--strategy kairos-sweep` plays the Kairos variants side by side, each changing
one axis of the `kairos` profile, to answer whether any Kairos build clears the
campaign: spend plans (walls-first, gear-first, shop levels, hybrid, trader
rerolls, rare-only, structures, never-buy), gear focus (effective HP, spell
DPS, melee DPS, lifesteal, adaptive, lookahead), spell bars (fire, lightning,
frost with an ice-bolt filler, mixed frost/fire, the starting bar, no bombs),
talent order (Kairos then Bone Choir or Blade, or those trees first) and the
best order combined with each spend plan. They
are opt-in and not part of `all`, so the band roster stays at the strategies it
was fitted for. Run `npm run sim:economy -- --strategy kairos-sweep --runs 60`,
or dispatch `sim.yml` with `strategy: kairos-sweep` and `commit_results_to` set
(e.g. `docs/sim-baselines/kairos-sweep.json`) to commit the headline numbers
and the per-night curve with the run.

### Tree-order sweep

`--strategy order-sweep` checks whether "a second tree first, Kairos with what
is left" is specific to Kairos or just what a third tree's points do. Blade
first and Bone Choir first each run followed by every other tree (Kairos, Bone
Choir, Destruction, Wager, Survivor, Defender for Blade; Kairos, Blade,
Destruction, Wager, Survivor, Defender for Bone Choir), with the second tree's
kit: a frost bar and bombs for Kairos, a frost bar for Bone Choir, the fire /
blast bar and bombs for Destruction, no bar otherwise. Each pair runs once on
balanced spending and once on shop levels first, the spend plan the Kairos
sweep found best.

The pairs run with `talentTreeCap`: each tree is filled to the last station
gate (20) and only then does the next tree get a point. Without it the
greedy allocator keeps picking the first tree while it has open nodes, so with
~21 points in a campaign the second tree never gets a point at all and every
"X then Y" variant is just X (the first Kairos sweep's `kairos-after-blade`
rows are exactly that: plain Blade plus Kairos' frost bar and bombs, with no
Kairos points spent). With the cap a campaign puts its first 20 points in the
first tree and starts the second only with what is left. Like
the Kairos sweep it is opt-in and not part of `all`. Run
`npm run sim:economy -- --strategy order-sweep --runs 60`, or dispatch
`sim.yml` with `strategy: order-sweep` and `commit_results_to`
(e.g. `docs/sim-baselines/order-sweep.json`).

### Structures (P11)

Structures are modelled without tiles (`src/sim/economy/structurePower.ts`): a
base is a list of `{ typeId, level }` and each term is a night average from
`structures.json`. Turrets: damage per second × `turretUptime` (0.4) × pierce,
and a catapult × `blastTargets` instead of pierce; spike traps: min(charges,
enemies × `trapHitShare`) × damage; tar pits lift turret and trap damage by
slow% × `tarSlowGain` (capped `tarMaxGain`); kegs: damage × `blastTargets`;
palisades (and half of a turret or keg's HP) add
`palisadeWallShare` of their HP to the wall. A solid gives up half of
`ruinShare` over the night (the average point at which it falls); a trap is
never a breach target, so its damage is unchanged. Structures never kill more
than `maxKillShare` (50%) of a night's enemy HP. The result enters `nightPressure`
through `ConsumableBoost.structureDamage / structureWallHp` (dps = damage ÷
fight time), so defaults of zero leave every other strategy unchanged.

The tar pit needs Yard 3; the ballista and catapult unlock at Yard 2 but their L2 tiers need Yard 3, so a Yard-2 fortifier
buys palisades, spike traps, arrow turrets and powder kegs only. After each night the
fortifier pays `nightRepairGold` (wear on solids, a share of trap charges, the
tar pit's `wonNightChargeWearPct` as a floor under that share, keg re-buys,
and `ruinShare` of the solid base rebuilt at the ruin price) before buying.
Each structure's bill is whole gold, like `repairAllFullCost`. `npm run sim:structures` prints the
fully built power per night and the per-enemy breach table (threshold, hit
damage, seconds to break a palisade of each tier); `--set
structures.breach.structureDmgMul=2` works there too. Endless and Wave Planner
are debug modes and are not simulated. `nights.csv` has `spentStructures`,
`yardLevel`, `structureCount` and `structureKillPct` columns.

Structure prices are the shipped ones (`structures.json` costs, including the
10 Dec 2026 raise to the tar pit, arrow turret and ballista, and the Yard's
15 / 45 / 90). The sim prices repair with the game's own rules
(`structureRepairCost` on a worn copy, `structureRebuildCost` for kegs, i.e.
`rebuyPct` of the gold invested), caps and tiers with `structureCap` /
`maxTier`, so it cannot drift from Fortify. A night also costs `ruinShare`
(0.1) of the solid base's rebuild value, the ruins that "Repair all" would
rebuild; traps are excluded because they never become ruins. That share is an
assumption, not a measurement: refit it from real fights with structure saves.

### Wall defenses (follow-up 10)

Wall defenses are modelled without tiles
(`src/sim/economy/wallDefensePower.ts`). They follow the save's wall level:
`activeWallDefensesAtLevel(wallLevel, cfg, save.wallDefenseChoices)` picks the
tier of each defense in `wall_defenses.json`, and `wallDefensePower` returns a
night average from the same tier values the game uses:

- **Cooldown defenses** (Wall Sentry, Pitch Spouts, Wall Scorpion, Witchfire
  Braziers) fire at their own cadence for `reachShare` (0.8) of the active
  window (`spawn span + firingGraceSec` 8 s — defenses only fire while enemies
  are on the field, not over the model's 45 s post-wave grace). Both emitters
  fire for the two-emitter defenses (`count: 2`). Rallying Cry cuts their
  cooldown by `buffPct` for `min(rallyUptime 0.25, buffMs ÷ active window)` of
  the active window.
- **Targets:** an area band pulse (Pitch Spouts, Witchfire Braziers) hits
  `bandTargets` (2.5) enemies; an area bolt (Scatter / Shatter) hits
  `aoeTargets` (1.8); a piercing bolt adds `pierceHitShare` (0.3) per pierce
  slot past the first. Pitch burn ticks
  (`burnTickDamage × burnMs ÷ burnIntervalMs`) and Witchfire burn
  (`burnDps × burnMs`) add to each pulse. Boiling Pitch's mark bonus lifts
  Wall Sentry and Wall Scorpion damage by `markBonusPct` × the mark uptime
  (`slowMs ÷ cooldownMs`). Damage is capped at `maxKillShare` (45%) of the
  night's enemy HP.
- **Control** is the share of the night's enemy-seconds removed: a slow counts
  its `slowPct × slowMs`, a root or stun its full `ms`, and a knockback
  counts the walk back (`knockbackWu ÷ knockbackSpeedWu` 75; elites use
  `bossKnockbackWu` weighted by `eliteHpShare`). Ward Stones procs count
  `procChancePct × wallHitsPerEnemy` (1) with `rangedHitShare` (0.4) stunned
  and the rest knocked back. Scorched Ground's terrain slow counts
  `slowPct × scorchedShare` (0.6) of the night.
- **Beacon Flare** saves `triggerPct` × `beaconSaveShare` (0.5) of max wall HP
  as effective wall HP once a night, and its stun counts as control.

The result is `ConsumableBoost.wallDefense` (`damage`, `rawDamage`, `wallHp`,
`wallDamageCut`, `control`): `rawDamage` is the uncapped value, kill damage
is added to effective DPS like
`structureDamage` (damage ÷ fight time), `wallHp` joins the wall pool, and
`wallDamageCut` lowers wall damage by `control × controlWallCut` (0.5), capped
at `controlMaxCut` (0.4). `simulate.ts` builds the boost from the save's wall
level for the current and offset nights, and counts a wall purchase's
unlocked defenses in `wallOption`'s gain; `fights.ts` adds it to `savePressure`
and `fightSample`. `resolveNightStages` splits the kill damage across stages by
each stage's HP share and keeps the wall HP and cut for the whole night.
`node scripts/sim-wall-defenses.mjs` prints the per-level, per-night table for
balance work. On small nights the 45% cap binds: wall defenses already clear
the cap from early-mid wall levels, so tier changes there show in control and
wall HP rather than in damage. The mid/late nights are where damage
differences are visible.

**Wall-model fit (24 Dec 2026).** `npm run sim:fights -- wall DIR [DIR...]`
refits the wall knobs with `fitWallDefenseModel` (coordinate descent on
`WALL_DEFENSE_FIT_GRID`, power model held at the shipped defaults;
`--min-night` default 1, `--fix knob=v` pins, `--out` writes JSON + `.md`). On
the 1,000-fight corpus (996 valid; nights 1–25, wall levels 0–10) the shipped
knobs scored log loss 0.2550 and the fit 0.2535. The fit pushed nine of the
fourteen knobs to their grid bounds and a late→early held-out split barely
moved (0.23378 → 0.23374), so the shipped defaults stayed unchanged. A second
fit used 2,618 valid real fights from four compatible runs (11 strategies,
nights 1–25, wall levels 0–10; 2,370 from the pre-wall-retune runs plus 248
fresh report fights on the retuned data) and widened `WALL_DEFENSE_FIT_GRID`:
`reachShare` 0–1, `bandTargets` 0.5–12, `aoeTargets` 0.5–8,
`wallHitsPerEnemy` 0–8, `knockbackSpeedWu` 10–300, `firingGraceSec` 0–200,
with finer steps for the physical 0–1 shares. The full fit moved training log
loss 0.28994 → 0.28743 but put eight knobs on a bound (including the new
`bandTargets`/`aoeTargets` 0.5, `knockbackSpeedWu` 300 and `firingGraceSec`
160). Out-of-fold log loss on many parallel fits was small and mixed: 17
artifact-part folds 0.28994 → 0.28896 (11/17 better; the old grid scored
0.28879), 4 run folds 0.28994 → 0.28820 (4/4 better; the 248 fresh-wall
report fights 0.36376 → 0.35690, driven by spell-caster while melee-dps got
worse), 11 strategy folds 0.28994 → 0.28861 (4/11 better), 25 night folds
0.28994 → 0.28907 (18/25 better), 25 random 5-fold runs (5 seeds) 0.28994 →
0.28794 (22/25 better), and late→early/early→late splits −0.00104 / −0.00199.
Eight shuffled-order restarts found different local optima (training log loss
0.28750–0.28813), so the shipped defaults stay unchanged. Tier choices are
checked with `node scripts/sim-wall-defenses.mjs -- --tiers [--night 20]
[--choose wall_sentry=1]`, which lists Auto and every unlocked tier per
tiered defense with capped damage, raw damage, cap flag, control, wall-cut
and wall HP.

**Wall-model refit on the retuned corpus (24 Dec 2026).** A fresh 1,000-fight
corpus was played on `main` at `9bb12973` with the eight diverse builds, nights
1–25, five power tiers and 150 campaigns per build (8 parallel `sim.yml` report
runs: 51588832313, 51588832390, 51588832451, 51588832454, 51588832466,
51588832473, 51588832484, 51588832560; all 1,000 fights valid). The shipped
wall knobs scored log loss 0.32378. The wide-grid full fit moved training loss
to 0.32076 (old grid 0.32071) and put `reachShare`, `scorchedShare` and
`beaconSaveShare` on 0. The 83-fit parallel held-out check found small, mixed
changes: 8 strategy folds 0.32378 → 0.32201 (4/8 better; old grid 0.32203), 25
night folds 0.32378 → 0.32133 (17/25 better), 25 random 5-fold runs (5 seeds)
0.32378 → 0.32124 (18/25 better), 5 five-night block folds 0.32378 → 0.32277
(3/5 better), and early→late / late→early splits −0.00161 / +0.00258. Eight
shuffled-order restarts ended at training log loss 0.32047–0.32076 with
different models and bounds. The shipped defaults stay unchanged.

**Wall-defense balance pass (23 Dec 2026).** The per-level table on night 25
showed Rallying Cry's L7 tier as dead (184 damage for 400 gold, 0.5 damage per
gold against 1.5–10.8 for the other levels) and Wall Scorpion III at L10 as the
largest jump (2,512 damage for 610 gold, 4.1 per gold). Retuned
`wall_defenses.json`: Rallying Cry `triggerEnemies` 3 → 2, `buffPct` 25 → 40,
`buffMs` 15000 → 20000; Wall Sentry II (Hamstring Bolts) `damage` 7 → 8; Pitch
Spouts I `damage` 4 → 5; Wall Scorpion III (Shatter Bolt) `damage` 28 → 26.
The retuned L7 marginal gain is 312 damage (0.8 per gold) and L10 is 2,306
(3.8 per gold). 30-run paired sims (seed 1): with the model added and the
retune, `balanced` ends with median 3 losses (p90 6) and `walls-first` with
median 9 (p90 13, was 10 / 15 without wall defenses), and both finish 100% of
runs; wall spending is unchanged at 3,020 gold per run. The model knobs and
the 45% kill cap are still assumptions: early and mid nights saturate the cap
from wall L8–L10, so those levels show mainly in control and wall HP there.

The fixed-seed band file (`docs/sim-baselines/economy.json`) includes the
`fortifier` strategy. The full roster was re-recorded on **10 Dec 2026** for
the ascendant gear pass: `npm run sim:economy -- --runs 60 --seed 1 --nights 25
--jobs 4 --write-bands docs/sim-baselines/economy.json` after ilvl **23–25**
bases, loot bands at ilvl **21/25**, and authored waves **21–25**. Headline
shifts vs the old 20-night file include higher `totalEarnedP50`, final average
ilvl in the low **23–25** range, and more masterwork spend in gear-first
profiles. Re-check with `npm run sim:bands` after any further loot or shop
change. The fortifier row from the weaker-fortifications pass (gear spend
5161, banked gold 869 at 20 nights) is subsumed by this 25-night baseline.

Recorded again on **10 Dec 2026**, after the structure re-price and the ruins
term in `nightRepairGold` (same command, `--jobs 2`). Only `fortifier` moved,
because it is the only strategy that buys structures: gear spend 15263 →
13545, banked gold 10604 → 6906, final power ratio p50 30.64 → 26.93, losses 0
either way. Every other strategy's row is unchanged, so the pooled block moves
only in `meanDeficitPct` (14.24 → 14.25).

Recorded again on **11 Dec 2026** for the ruins fix, on the compressed night
6–25 spawns from #749 (same command, `--jobs 2`): `nightRepairGold` no longer
charges ruins on traps and rounds each structure up, and `structureBoost`
gives up the ruined share of the solids. Only `fortifier` moved: gear spend
14306, banked gold 6457, final power ratio p50 22.29, deficit 11.9%, one loss
in the median run.

Recorded again on **11 Dec 2026**, after the 980-fight power-model refit
(#763) changed both the win chance and the power ratio, and after the
talent-candidate fix in #765 changed how the profiles spend points (same
command, `--jobs 2`; no `--band-seeds`, so the file still carries no fitted
tolerances). All 30 rows moved. The ratio scale rises everywhere: the median
final power ratio goes 15.06 → 52.24, gear-led builds gain most (walls-first
17.4 → 82.8) and the old outliers come back to the fleet (wager 3595.7 →
41.3, destruction 130.9 → 52.2). The model also wins less than the old bands
did: mean nights 27.2 → 29.0, mean losses 2.2 → 4.0, mean win rate 0.92 →
0.86, nearer the model's own 0.85. Mean earned gold 24893 → 24254, mean
deficit 14.2% → 21.7%, mean easy nights 24.1 → 23.7 and hard 0.13 → 0.

### Talents

Talent points come in as they do in the game (`public/data/talents.json`).
In each town phase (and at the start of a run), every strategy spends all
its points one rank at a time. Each rank goes to the learnable talent that
raises its gear score the most — for the Survivor profiles that score is the
night's defence ratio, so a node that only adds flat mitigation still beats a
node that adds nothing. melee-dps, tank, sustain and wall-turtle stay
in Blade first, ranged in Defender (which holds the old Marksman nodes),
spell-caster in Bone Choir, and the four Survivor profiles in Survivor. A strategy with no branch of its own spends in the
two core trees (Blade and Defender); the rest are opt-in through a profile's
`talentBranches`. Talent bonuses
feed the same power model as gear, and `cooldownPct` divides into spell DPS.
`--no-talents` turns this off. Each run's final ranks are on
`RunResult.talents`. See [TALENTS.md](./TALENTS.md).

The model prices the talents a stat or a cycle can express: flat stats, flurry
(melee cycle only, 60% of its cap), momentum (50%, either weapon), heavy blows
(expected multiplier), wide arc and Sweeping Strikes (extra bodies per swing),
Hang On (lifesteal rate) and Ironclad (below). Kairos is priced through the
same model: Slowglass and the attunement proc are crowd-control uptime;
Sandglass, Due Time and Borrowed Hour are the cooldown / attack-speed stats;
Stutter replays the auto-cast bar with every cooldown cleared each 12 s;
De-sync multiplies effective HP; Time Well, Stopped Clock, Kairos' Due, Echo
Step and Winds of Change extend control uptime; Still Field scales the flat
mitigation; Second Chance and Rewind add a life (and the ward); Stolen Frame
adds the damage a dodged hit reflects back, priced off spell power and the
arcane element (no bar element or named-spell bonus). Spell-borne control counts too:
a frost bar's slows, roots and stuns are a source for Winds of Change and
Time Well, and a blast's knockback is the time its targets spend walking
back in. Winds widens the blasts that carry control. Move speed is
priced as avoidance (`--move-avoid`): Sands of Time at 60% of its cap, Drift
and Footwork as their flat stat. `--strategy kairos` runs a build that spends
in that tree. **Not priced:** Drift's walk-through, Stolen Frame's stun on the
attacker, and the gear-active / bomb / potion part of Stutter's reset.
Destruction is priced through the combat layer's own crit roll: base + gear
crit chance and damage, Combustion's expected stacks between crits, Deep
Shatter's chance against controlled targets, Ignite's burn, Powder Keg's
blast, Static Charge (spell damage at the model's still share), Kindling's
DoT multiplier, and Detonate (one bomb per 15 s, only on
bombs the build actually carries). Bomb damage and radius take the gear bomb
stats, and a bomb blast takes its own blast multiplier (spell power, blast
bonus and the bomb's own element) and its own radius, not the bar's average
spell multiplier or a fixed 90 wu radius. A thrown
bomb's knockback is control too: a blast pushes each target `knockbackWu ×
bomb-knockback gear` wu, and those wu ÷ `knockbackSpeedWu` (75, the
spawn-weighted enemy walk speed) count as uptime, so Fuse Cutter's +40%
knockback per rank buys control as well as damage — but, like Detonate, only
on bombs the build carries. The bomb builds (destruction, kairos) fill their
bomb stacks before spending on gear and are scored with the bombs they carry,
so a bomb talent competes for points against gear; other profiles' potions
are a resource for the night, not a gear stat. Powder Keg and Detonate are area attacks, so
a crowd makes them worth more. Bloodthirsty's
HP per kill and Crushing Blow's thrown body depend on the shape of a fight
rather than a per-hit number, so a Blade build reads a little weaker here than
it is in play.

Wager is priced the same way: crit chance and damage are the combat layer's own
crit roll, so the model's `critMult` already pays for them; Loaded Dice and
House Odds repeat a failed roll, which raises the expected crit rate
(`c + (1 − c) × reroll × c`); Oddsmaker rolls twice, so the rate becomes
`1 − (1 − c)²`, with its double-crit bonus folded into crit damage; and The
Twenty-First turns one hit in every 21 into a certain crit (the same
expected-rate floor at 1/21, tightening with rank). All In is priced at a
quarter of its cap: half the fight below 50% HP times the half of the cap its
ramp averages in that zone, the same read-model assumption as `lowHpShare`
(0.2) rather than a fit. Sharp Edge adds
its flat weapon damage per 10% crit over the swing cycle, and Lucky 7 is not
priced separately. The coin is priced in `nightPressure` from the talent
runtime's own payout and cut (`coinHeadsPct` / `coinTailsPct`): a crit is a
flip, and **Wildcard** adds a flip on a failed crit at its chance, so the
model's flip rate is `c + (1 − c) × wildcard` per crit-roll event before the
refresh cap. The refresh gate allows at most two a second, one window is up
at a time, and the window's damage is the heads share times its payout (plus
The House Always Wins' attack speed) blended with the tails share times its
cut, weighted by the share of the fight a window is up. Its payout is
`crit chance × crit damage ÷ 50` and the cut is the same, both doubled by
Double or Nothing and uncapped — so the coin reads as damage and cost from the
build's own crit, and a tails cut of 100% or more leaves a hit at 1 damage. `--strategy wager` spends in that tree.

`--strategy wager-survivor` is the pact build. A pact rank needs spend in both
of its trees, and a roster profile spends in one, so this profile keeps Wager
and Survivor level (`talentAlternate`) and turns All In's pact on from about
the pact gates (4 / 8 / 12 vigils in each tree). Like the sweeps it is opt-in,
so `all` and the band roster keep
the strategies they were fitted for.

Tree coverage today: Blade, Destruction, Kairos, Wager, Bone Choir and Survivor
have shipped kits, and the model prices most of their behaviours node by node.
Defender still holds the old Marksman stat and proc nodes, which the model
prices through the same stat path as gear: ranged damage, attack speed and
damage, plus Frost Tips' slow, which is a proc and so counts in crowd-control
uptime with the gear procs. The one stat the model ignores is ranged reach:
Keen Eye (range and nothing else) is worth nothing to it, and the range halves
of Long Draw and Hunter's Mark are dropped, while melee reach does feed the
swing's area. See [TALENT_KITS.md](./TALENT_KITS.md) and the Bone Choir section
below. Wager's coin is priced, but as expected uptime, so a swingy build reads
a little better here than it plays.

Bone Choir's rebuild prices its stat modifiers through the same stat path as
gear: spell power, frost element damage, armour, max HP, cooldown and
`attackSpeedPct` receive their ordinary stat values. Its risen roster is
priced in `sim/economy/power.ts` from the same inheritance `DefenseAllies`
uses: each zombie takes half the player's weapon stats and each wraith takes
them whole; both scale attack speed and crit from the shared player tuning and
their own ally stats, and hit single-target on the player's swing timings.
Ally damage stays in `offenceDps` and in `nightPressure` as flat DPS at the
melee uptime (and is kept when a profile's `noMelee` flag drops the player's
own weapon and procs). Zombie body HP and armour give extra effective HP;
their lifesteal extends it, Bone Wall adds a share of each wall's HP, and the wraith's
Deathless Vow lifesteal is not priced because wraiths are not targetable.
Choir Initiate and Undying add max HP per summon, Chorus Master adds attack
speed per living ally, Chorus speed is also included in the player's swing
cycle, and Cold Hands' on-hit slow and Grave Hour's aura add crowd-control
uptime. Spell vamp (Marrow Gift, Kindred Bones, gear), Requiem's ally-hit
windows, Roll the Bones' coin-heads windows and Undying's low-HP ramp feed
sustain from magic DPS; Deathless Vow's wraith heal feeds it from wraith
damage. Necrotic Bloom adds its shadow rider to frost spells, Deathless's
Shadowform window adds shadow spell damage, its fireball and shadow bolt
(two bolts when a second body is alive), move speed and damage reduction,
and Grave Pact prices its ally-death heal and incoming-damage window.
Gravecall's and Kindred Bones' revive charge is not priced: it is a manual
HUD action, not a bot action, so the second starting zombie is counted and a
mid-fight replacement is not. Shadowform's aggro-radius cut is also not
priced. The four profiles that spend in that tree (`spell-caster`,
`fire-caster`, `frost-caster`, `lightning-caster`) now read closer to their
real fights; the four caster offsets were refitted after these terms land.

### Gear vs talents on one save

Two campaigns, one with talents and one with `--no-talents`, cannot separate the
two sides: the weaker build rolls different gear and replays the nights it
loses. `npm run sim:gear-vs-talents` rates one save instead. It plays
the sim per strategy and keeps each chosen night's starting save once, then
prices that same save three ways with the model: as it is (both), with its
talent ranks removed (gear only), and with nothing equipped (talents only).
Items, rolls, night and bar stay the same; only the side under test changes.
`--strategies`, `--nights`, `--runs` and `--seed` choose the sample (default
`balanced,blade,no-spend`, nights 5/10/15/20, 40 runs, seed 1), and it writes
`summary.json` and `summary.md` to `sim-output/gear-vs-talents/` as medians
over every captured save.

Power is the model's power ratio. `Lose gear` / `Lose talents` is the share of
the full build's ratio that disappears when that side comes out. The two do not
sum to 100%, because most talents multiply gear stats instead of adding to
them.

| Strategy / night | Talent ranks | Gear only | Talents only | Both | Lose gear | Lose talents |
|---|---|---|---|---|---|---|
| balanced / 5 | 10 | 55.92 | 44.18 | 60.36 | 7% | 27% |
| balanced / 10 | 20 | 27.90 | 11.84 | 31.69 | 12% | 63% |
| balanced / 15 | 30 | 27.77 | 5.51 | 38.94 | 29% | 86% |
| balanced / 20 | 40 | 10.68 | 1.08 | 15.49 | 31% | 93% |
| no-spend / 20 | 40 | 1.76 | 0.53 | 2.93 | 40% | 82% |

Taken apart the same way, the night-20 balanced save has 1,177 offence DPS with
gear alone and 480 with talents alone, but 1,491 with both. The two sum to
1,657, so the whole is 10% under its parts: both sides cast from the same bar,
and the bar's casting time does not grow when the gear adds spells. Effective
HP is close to additive (1,086 + 178 against 1,252), so gear carries it: 87% of
the EHP, against 14% from the talents. Read the split as **gear sets the weapon
and the base stats, talents raise spell power and cast speed on the same bar**,
not as two independent halves.

Two caveats. This table was recorded before the 14–15 December 2026 weight
moves, when `defenceWeight` was 0: EHP did not move the win chance then, and
the table's power numbers are raw power only. The current model carries
`defenceWeight` 2.17 and `wallWeight` 0.84, with no wall gate (see "Win
models"), so EHP moves the win chance directly and a defence surplus can cover
a wall deficit. "Talents only" has no weapon, so its base
damage is the unarmed base and its numbers are small by construction. The
script reads the model; it does not play real fights.

#### The real-fight check

`npm run sim:fights -- run --nights 20 --strategies balanced --tiers p05,p20,p35,p50,p65,p80,p95 --arms both,gear,talents`
replays each captured save in the real game as all three builds (same items,
night and bar), and its report gives each arm's real win rate on those saves.
`task: arms` in `sim.yml` runs the same sample in CI. The first run took 19
night-20 balanced saves (40 campaigns, seed 1): 57 fights in headless Chromium,
recorded in
[sim-baselines/gear-vs-talents-replay.md](./sim-baselines/gear-vs-talents-replay.md).

The first run priced the talents-only arm at 17% against 79% real. The model
priced that build's bar as one cooldown-0 filler and gave it a fixed 10% cast
share, so it saw 139 offence DPS where the fights dealt 347. The model now
prices every damaging spell on the bar at its own cycle and lets the bar's own
busy time set its cast shares. The arm replay after that change:

| Arm | Model said | Real fights |
|---|---|---|
| both | 96% | 95% (18 of 19) |
| gear only | 94% | 95% (18 of 19) |
| talents only | 51% | 84% (16 of 19) |

The model gives gear alone 91% and the whole build 94%, and the fights gave the
whole build 95%: on night 20 the gear-only build is enough on its own. The
talents-only arm is where the model still falls short.

The model still under-prices the talents-only arm by 33 points (51% against
84%), though its offence DPS for that arm is now a little high (477 against 351
real). The win chance keeps its own error: `defenceWeight` was 0 in the shipped
model when this replay ran, so a build with 174 effective HP was priced as if it
never took a hit, and the night's pressure terms carried the rest. The current
model carries `defenceWeight` 2.17 and `wallWeight` 0.84 and no wall gate;
this replay has not been rerun on it.

The sample is 19 saves on one night, so it cannot tell gear from gear plus
talents. Real fights read the model's cast shares, so a model change also moves
the real win rates: the first run won 100 / 100 / 79, this one 95 / 95 / 84. The
split table above is from the same model: rerun `npm run sim:gear-vs-talents`
and it gives the night-20 balanced save 91% with gear alone, 52% with talents
alone and 94% with both.

The report also prints real damage per second next to the model's offence DPS,
which is how the bar gap was found:

| Arm | Real damage/s | Model offence DPS | Real ÷ model |
|---|---|---|---|
| both | 1,788 | 1,515 | 1.18 |
| gear only | 1,007 | 1,103 | 0.91 |
| talents only | 351 | 477 | 0.74 |

### Unique-item mechanics and actives

Uniques with a mechanic or an active (`items.json` `mechanics` / `active`,
merged by the game's `applyGearLoadout`) are priced by `gearMechanicPower`
(`power.ts`):

- **Flurry** (melee or ranged) and **momentum** add attack speed like the
  talents (60% / 50% of the cap); each item keeps its own stacks in the game,
  so they add to a talent's.
- **Spell echo** adds its chance (capped at 99, as the game does) and power to
  a talent's echo.
- **Execute** (+`bonusPct` below `belowPct` health): a kill takes
  (1 − b) + b ÷ (1 + k) of the damage, so all damage × 1 ÷ that.
- **Wallbond**: +`damagePct` for `--near-wall` of the fight.
- **Thorns**: `flat` back per hit taken, at the model's hits taken
  (`threatScale` × enemies); **aegis**: `charges` hits ignored per cooldown,
  capped at the hits the night lands.
- **Rally** (Warbanner's active): the fight bot uses it whenever it is ready
  under 70% HP or with 5+ enemies close, so the model counts its attack speed
  for duration ÷ cooldown and its heal (`healPct` of max HP) once per cooldown.

### Win models

- **`power` (default).** Win chance follows player power vs night
  difficulty, so strategies, gear and wall actually matter and the sim can
  tell you *where* players fall behind. The model is crowd-aware and its
  knobs are fitted to real headless fights (next section):
  - **Weapon:** single-target DPS (damage ÷ attack cycle + expected DoT
    procs) × uptime (melee 0.8, ranged 0.88, measured from the 980-fight
    sweep; the 29 November 2026 refit used 0.5 / 0.15, and the earlier
    damage tally measured 0.65 / 0.30). Melee swings count `weaponCrowd` (1)
    of the extra enemies in the arc, so the whole arc lands; the 11 Dec 2026
    refit put it on the top of its grid, so read it as a bound, not a
    measurement.
  - **Damage calibration:** `damageCalibration` (0.91) scales the paper
    outgoing damage (weapon, procs, spells and bonus DPS such as Ignite and
    Powder Keg) to what the fights recorded. Consumable bombs, thorns,
    reflected damage and structures are outside `offenceDps` and stay
    unscaled. The value is measured, not fitted: on the 980-fight corpus
    summed recorded damage ÷ summed uncalibrated `offenceDps` is 0.912,
    rounded to 0.91. That ratio is not a constant share across the campaign:
    it rises from 0.20 on night 6 to 1.05 on night 25 (train nights ≥ 13
    0.98, held out nights 6–12 0.35). The paper figure is single-target,
    has no crit or gear damage multipliers and no crowd bonus, and uses the
    default starting bar's full spell rotation (paper spell share 74% on
    nights 6–12 and 44% on nights ≥ 13), while recorded damage is mostly
    weapon hits (71–78%) and gains crit and gear multipliers late. Read
    0.91 as the pooled figure, dominated by the later, higher-damage
    fights; the train / held-out split cuts the same progression curve.
  - **Spells:** the default bar in the bot's auto-cast order (longest
    cooldown first) is replayed for a minute with the game's own
    `pickAutoCastSpell`, standing (whole bar) and moving (instant spells
    only). Spell DPS = gear multiplier × (`still-share` × standing DPS +
    `moving-share` × moving DPS); AoE spells hit 1 + (alive − 1) × area ÷
    `crowd-area` enemies. The night estimate scales that paper rotation by
    `spellUptime` (0.028, measured from the same 980-fight sweep; median
    0.028, train 0.030, held out 0.026) because the rotation prices every
    ready spell at its own cast rate.
  - **Bombs** use the same crowd rule over a 90 wu radius; potions add EHP.
  - **Crowd:** enemies alive at once = count × kill time ÷ (spawn span +
    kill time), solved as a fixed point with the area hits above. Area attacks
    only sweep the part of the night that is a crowd: `eliteHpShare` (the share
    of HP in enemies at least twice the night's mean enemy HP, measured from
    `waves.json` × `enemies.json` — the mini-boss rows) scales the extra
    bodies, so a night that is really one big duel gives no crowd bonus. That
    is the model's only view of night *composition*; it varies 0.26–0.51 across
    nights 7–20.
  - offence = effective DPS ÷ (wave HP ÷ (spawn span + `grace`)).
  - defence = EHP ÷ (wave damage × `threat` × exposure × crowd control),
    exposure = (kill time ÷ fight time)^`exposure`, crowd control = 1 −
    `crowdControl` × (slow/stun/knockback uptime + bomb knockback uptime).
    Shipped `crowdControl` is 0.3; harness refits pin it at 0 because it is
    **unidentified** (see "The `crowdControl` 0"), which is not a
    measurement of what control is worth. EHP = max HP ÷ (1 − armour reduction) +
    potions + lifesteal healing over the kill time. Flat damage reduction
    (Ironclad) comes off the wave damage after armour, priced as at least one
    hit per enemy; more hits can only make it worth more.
  - wall = (wall HP + structure wall HP + Beacon Flare wall HP) ÷ (wall
    damage × `threat` × exposure × (1 − wall-defense control cut)).
  - ratio = offence^1.3 × defence^2.17 × wall^0.84. Each ratio enters
    with its own exponent, and a surplus in one can cover a deficit in
    another; there is no wall gate. win = ratio^k / (1 + ratio^k),
    k = `steepness` (1). The 27 December 2026 gate-free refit chose these
    weights and refitted the offsets (see "Global survival-weight fit and
    holdout"); the 15 December 2026 refit chose 1.3 / 0.2 / 0.5 and the 0.91
    calibration. The 14 December 2026 model used 0.9 / 1.5 / 0.6; before it
    the 11 December 2026 refit used 1 / 0 / 0.2, the 30 November 2026 refit
    used 1.3 / 0 / 0.4 (from 1.6 / 1 / 0.1), and the 29 November 2026 refit
    used 1.6 / 1 / 0.1 (from 0 / 0.9 / 0.1 with k = 2). See "Refit". `fit`
    does not floor a coefficient; the ratio weights, `defenceWeight`
    included, are fitted inside the grid. Compare *relative* numbers more
    than absolute win rates.
- **`fixed`.** Every attempt wins with `--win-rate`. Use it to isolate pure
  economy (gold flow, affordability) from the difficulty model.

## Checking the model against real fights

`npm run sim:fights` is the real-fight harness (`scripts/sim-fights.mjs`).
`run` plays the sim per strategy, saves each chosen night's starting save at
the p10 / p50 / p90 power ratio (and with `--behind`, a median save from
three nights earlier), then replays every save in the real game through the
manual Playwright spec `e2e/win-model.spec.ts` (`@manual`, not in CI;
headless Chromium, `/?e2e=1&campaignWaves=1`, 8 workers). The bot
auto-attacks with the better weapon mode, auto-casts the whole bar (see
"Spell bars" below), targets the enemy nearest the north wall, kites in
ranged mode, backs off under 35% HP, stands still under 70% HP while a heal
is ready (and never moves during a heal, which needs the player still),
drinks a potion (Q) under 45% HP, throws a bomb (E) when 5+ enemies are
within 160 px and uses every ready gear active (Rally) under 70% HP or with
5+ enemies within 160 px. A night is won if `save.night`
advanced. `report` and `fit` rate every save with `playerPower` on its gear,
talent stats and talent abilities — the same call the economy sim makes — so a
behaviour-only talent (Ignite, Powder Keg, Wide Arc) moves the prediction too;
the save's bar is the model's default one, not the `--bars` variant.

`report` also prints what ended every lost fight — the wall or the player,
from the fight's last frame (`endWallHp` / `endPlayerHp`) — and splits the
strategies at the pair of nights where the wall's share of losses moves most
(`regimeShift`, `byRegime`). That is the "which build is good when" table
the per-night win rate cannot give: a smooth difficulty ramp keeps the share
flat, so a night that starts knocking walls down changes what the night tests
(survivability to clear speed), and the two regimes' strategies are not
comparable in win rate alone.

Each fight also records the game's damage tally by damage type
(`impact` = weapon; elements = spells, procs, bombs), the same damage by
source (`bySource`: a spell id, its DoTs included; `melee` / `ranged`
weapon hits; `proc` for gear DoTs; bombs under their own id), the casts
started per spell, the HP the player regained, the hits that landed on the
player (`taken`: damage after mitigation, hits, and hits an aegis blocked)
and the bar it used.

### Spell bars

Auto-cast takes the first ready slot from the left. A filler, a damage
spell that is ready again as soon as it finishes (`fire_bolt` and `ice_bolt`
at 150 ms or under, and `blizzard`, whose 1.5 s cooldown runs out during
its own 4 s channel), starves every slot after it, so a bar has exactly one
filler, last. `src/sim/economy/spellBars.ts` builds the bars the sim and the
harness use:

- **cooldown** (default): the save's own spells, every cooldown spell
  (damage, control and heals) longest cooldown first, then the save's
  highest-DPS filler; other fillers are dropped.
- **fire** (`--schools fire`): `cone_of_fire`, `flamestrike`,
  `combustion`, `arc_bomb`, `fire_nova` (fire's five best cooldown spells
  by damage per cooldown second), heals, then `fire_bolt`.
- **frost**, **frost-bolt**, **lightning** (`--bars`): an element-focused bar
  for the same save: the element's spells first (frost: `deep_freeze`,
  `frost_nova`, `cone_of_cold`; lightning: `chain_lightning`,
  `lightning_bolt`), then `heal`, `flash_heal` and the save's other cooldown
  spells in cooldown order, then one filler: `blizzard` (frost), `ice_bolt`
  (frost-bolt) or the save's own (lightning). `ice_wall` is left off every
  sim bar. Every other spell up to implementation phase 5, including
  `shadowform` on the Kairos bar, can be put on the bar from night 1.

Heals in the game auto-cast whenever they are ready, at any HP.

```bash
# real fights on the shipped data (builds dist with build:e2e if missing; --build forces it)
npm run sim:fights -- --nights 7,10,12,14,16,18,20 --strategies balanced,ranged,spell-caster,no-spend
# candidate data without a rebuild: overrides are served to the game in place of /data/*.json
npm run sim:fights -- --nights 13,16,20 --overrides candidate-waves.json --out sim-output/fights/cand
npm run sim:fights -- report sim-output/fights/cand [--model fitted.json]   # predicted vs real
npm run sim:fights -- tally sim-output/fights/*                             # damage tally vs model DPS
npm run sim:fights -- fit sim-output/fights/* --fix steepness=2 --out fitted.json
npm run sim:fights -- sweep sim-output/fights/* --knob crowdControl --values 0,0.1,0.3,1
# one input at a time: the same saves with wall HP / armour scaled, or control swapped
npm run sim:fights -- perturb sim-output/fights/2026-12-05T12-00-00 --wall 1.25,0.8 --armour 1.25,0.8
npm run sim:fights -- perturb sim-output/fights/2026-12-05T12-00-00 --wall 1 --armour 1 --no-control --enemy grunt@10=0.5,grunt@10=2
npm run sim:fights -- nights sim-output/fights/2026-12-05T12-00-00   # measured night + per-base power
```

### Enemy power from fights

`npm run sim:fights -- nights DIR` reads a run's fights and measures what each
night is worth. It fits one free log-odds shift per night on top of the win
model's own chance. The baseline sample gives a night about 40 fights (eight
builds, five tiers), so the shift is well determined. The interval treats those fights as independent;
strategies on one night share the wave, so read it as a lower bound. The report prints the night's factor (measured
difficulty ÷ the model's, with a 95% interval), the authored CR budget, and
that budget scaled by the factor. A night that won or lost every fight stays
in the table with its authored budget and no factor; the base fit leaves it
out, because there is no shift to read. It also prints a per-base correction: a
weighted ridge of each night's counts on the authored `challengeRating`,
shrunk to the authored values, with λ chosen by leave-one-night-out.

The fit needs at least as many readable nights as bases; below that it prints
no correction, because the ridge is underdetermined and a small
leave-one-night-out error can then beat the prior by chance. Read the base
table only when its leave-one-night-out error is below the authored-rating
baseline. It usually is not: the waves move every class
together, so the counts do not separate one body from another. On the shipped
`waves.json`, 25 nights carry 84 enemy ids in 18 bases, and each base's count
is 99.9–100% predicted by the other bases. The night table is still
measurable; the per-body split is not, unless the sample has variation.

`--enemy id@night=scale` adds that variation. It replays the run's saves with
one body's count on one night scaled, and the report gives the implied
correction `c` from the paired change in win log-odds:

```
m = exp(−Δ / coupling)
c = (m − 1) × budget ÷ ((scale − 1) × count × CR)
```

`coupling` is `steepness × (offenceWeight + defenceWeight + wallWeight)`, and
`budget` is the night's authored CR. The estimate is local to the night; use
`--repeats` for a usable interval. A variant that changes no pair prints no
correction: the bootstrap's interval would be zero-width at 0, which would
read as "this body is worth nothing" instead of "this sample did not price
it".

`--grid singles` automates the strength read over one run's saves: each enemy
body is scaled on its most expensive selected night and replayed only on that
night's saves. The report sorts the bodies by measured power ÷ authored CR.
`--grid pairs --roster id,id,...` also scales every roster pair together on
up to `--pair-nights` shared nights (the default 4) and scales each roster
body alone on the same nights. Its synergy column is the two single-body win
log-odds changes minus the pair change: positive means the pair hurts more
together than separately, negative means their effects overlap, and `–` means
no save flipped so the sample cannot price it. In `sim.yml`, use mode
`fight-model`, task `enemy-grid`, and `fight_corpus` set to an earlier run id
to replay its saves; `enemy_grid` is `singles`, `pairs`, or
`pairs=<comma-separated ids>` (counts scale ×2 and pairs use up to four shared
nights). Each form takes an optional repeat suffix `*N` (for example
`singles*8` or `pairs=grunt_t4,bruiser_t4*5`), passed to `--repeats`: every
save is replayed N times with fixed-step seeds 1..N and paired by save and
repeat, so repeats widen the pair count instead of overwriting earlier rows.
The paired intervals resample whole source saves (all their repeats together),
because repeats of one save are not independent samples. Results stay in the
run's `fight-model-enemy-grid-results` artifact.

### Per-enemy telemetry

Every replayed fight records, per enemy id, the wave bodies spawned (a
splitter's child is not one), the hits that landed on the player, player and
wall damage, and seconds alive. `report`
prints them per body and per alive second. This is the direct read: `hp × dps`
is a mechanical price, but reach, auras, dash and body-blocking show up here as
damage and time. Runs recorded before the tally is written have no `enemies`
field and print no table.

Two replay options change the bot, not the game: `--full-cast` makes it
finish every cast (it holds still through windups and channels, and stops
when a windup spell is ready and an enemy is in reach, so auto-cast can start
it), and `--bars cooldown,frost,frost-bolt,lightning` replays each save once
per bar above (gear and talents stay the save's own, labelled
`strategy/frost` etc.). `--saves DIR/snapshots.json` replays an earlier
run's saves instead of playing the sim again, so a rerun uses the very same
saves. `--resume` keeps the out folder's results and plays only the
fights still missing one (use it with `--saves` so the snapshots match).

Every finished fight also prints one log line `FIGHT_RESULT ` followed by
its JSON result row without the per-second `trace`. The script flushes new
rows when it receives `SIGINT` or `SIGTERM`, so a cancellation keeps the
fights completed since its last poll. If a run is canceled or stopped before
its results artifact uploads, download the job log and rebuild
`results.jsonl` with:

```bash
npm run sim:fights -- recover path/to/job.log --out path/to/results.jsonl
```

`recover` accepts one or more log files, finds the `FIGHT_RESULT` lines even
with timestamps or Playwright dots on the same line, keeps the last row for a
repeated `id` and `rep`, and writes one JSON row per fight. The recovered
rows have no `trace` field, so the fight report's mean `alive` value is not
available. Put the file next to the run's `snapshots.json` to run `report` or
`perturb` again; `--out` defaults to `results.jsonl` in the current folder.

`perturb` replays one run's saves with exactly one input changed: wall HP
(`--wall 1.25,0.8`), every item's armour (`--armour`, served to the game as
an `items.json` data override) or the bar's control spells swapped for the
closest-cooldown non-control damage spell (`--no-control` turns that off).
The unperturbed save is replayed next to every variant with the same
night/tier/repeat seed, so the report's paired change is that one input's
effect; its slope by night is the read the fit cannot give `defenceWeight`
or `crowdControl` — an input that matters more on the harder nights moves
the slope, while one that only shifts the level does not. `--strategies
balanced` and `--tiers p50` are the CLI defaults, because a full run's
strategies would multiply every variant's fight count. The workflow passes
`fight_strategies` and `fight_tiers` to the sample and the replay alike, so
a dispatch picks its own width; balanced + p50 is a single save a night,
three fights on nights 18-20, all of them usually won, so no variant can
flip a pair and the replay carries no pair at all. The paired change
is only reported when the unperturbed replay wins/loses every one of the
source run's saves the same way (the report's `reproduced` line): a save
that replays as a different fight makes a paired slope a comparison of two
fights, so the report withholds the pairs and keeps the per-variant
slopes. Campaign-wave spawn positions now draw from the seeded gameplay stream
(`gameplayRandom` through `randInt`; see the fixed-step note below), so a
campaign-wave save replays as the same fight when the save and roll seed
match.

Fights run in fixed steps: once Town has loaded the harness stops the
browser's frame loop and drives the game itself, 1/60 s of game time per
frame, headless and as fast as the CPU allows (`src/e2e/fixedStep.ts`,
e2e API `startFixedStep` / `stepGame` / `stopFixedStep`). A fight stops after
five minutes of game time (`--max-game-ms`, `WIN_MODEL_MAX_GAME_MS`) and a
night still running then counts as not won, which is a loss like any other; the
harness gives Playwright fifteen minutes per fight (`--fight-timeout`) so that
cap, not the wall clock, decides the outcome. At Playwright's 90 s default the
long fights were killed and dropped instead, and since those are the stalemates
the surviving sample was the wins. The bot acts every
9 frames (150 ms of game time), the trace is sampled every game second, and
Math.random is seeded from the night, tier and repeat (`--seed N` changes
the base seed), so every variant of a save meets the same rolls and the bot
and trace follow a fixed schedule. With `campaignWaves=1` the wave still takes `pickWaveSpawnPoint`'s
random branch, but that branch now draws from the seeded gameplay stream
(`gameplayRandom` through `randInt`) rather than Phaser's global `RND`, so a
replayed save meets the same layout when the save and roll seed match.
Spawn times, the bot's 150 ms cadence and the trace cadence stay
deterministic, so the 12 fights (4 saves × 3 copies) at 8, 2 and 1 workers
measured that schedule, not the spawn layout.
Result rows carry `stepping: "fixed"`, `seed`, `gameSeconds`, and
`endWallHp` / `endPlayerHp` (HP on the night's last frame, which shows
whether the wall or the player fell). A night still running after 20
minutes of game time (e.g. one enemy the bot cannot reach) is written with
`timedOut: true` and counts as not won.

`--realtime` runs the old real-time loop (bot on a wall-clock timer, game at
whatever frame rate the machine manages; rows record `fps` instead). Those
results change with machine load: at about 10 rendered frames per second
(8 fight workers plus other heavy jobs on an 8-core box) the same saves
that won 12 of 12 lost 9 of 12, and one save won at 19 fps and lost at 9.
The game itself plays differently at low frame rates: replaying one save in
fixed steps of 8.3, 16.7 and 25 ms ended at about the same game second
(21–22 s), while 33 and 50 ms steps lasted 34 and 39 s. Rendering does not
change a fight (`WIN_MODEL_RENDER_EVERY=1` renders every frame and gave the
same result), and neither does a faster bot (every 50 or 75 ms instead of
150 ms: 1 win in 6 saves either way). `WIN_MODEL_STEP_MS` and
`WIN_MODEL_BOT_MS` set the step and the bot interval for such checks. Variants
of one save (`--bars`, `--schools`) are queued next to each other.

`--no-auto-attack` turns the HUD auto attack off for the night (the bot
never taps attack either), so the player makes no weapon attacks; the
result rows carry `autoAttack`.

`--schools generic,fire,frost,lightning` replays each save once per school
build (`src/sim/economy/schoolBuilds.ts`), labelled `strategy/fire` etc.;
`generic` is the save as it is. A school build keeps the save's items
(base, rarity, item level, affix count) and its talent points:

- **Gear**: Sturdy, Vital, of Speed, the crit affixes (Precise, of Ruin; a
  crit lands on spells too), uniques and affixes already in the
  school's pool (Mastery re-keyed to its spells, Quickening to the
  school) stay. Every
  other affix on an equipped item becomes the school's first legal pick for its position
  and item type: prefixes the element (Fiery / Icy / Shocking), then
  Arcane; suffixes of Mastery (one of the school's spells) and of
  Quickening (the school itself; frost takes it first), then the school's weapon proc (of
  Embers / of Frost / of Thunder). The new roll sits at the same point of
  its tier for the item level as the old one. With no legal unused pick
  (e.g. Sharp on gloves) the old affix stays, so no item has an affix twice.
- **Talents**: every school build spends the same vigils as the save (rank
  sum or `earned`, whichever is larger). All presets open Bone Choir the
  same way (Grave Touch 2, Ossuary 2, Choir Initiate 1, Cold Hands 2, The
  Choir, then Dirge or Requiem). `--school-talents` picks the rest
  (`src/sim/economy/schoolTalentPresets.ts`, default `dirge-choir`): deep
  choir, blade, survivor, requiem choir, or `save-then-choir` (re-place the
  save's non–Bone Choir ranks, then choir). Labels are
  `strategy/fire/dirge-choir` etc.; `generic` ignores presets.
- **Bar**: the school's bar above (generic: cooldown).

Superseded first full-cast check (spell-caster saves, nights 7–20 ×
p10/p50/p90, one fight each; the default bot lost one fight's result at
night 20 p90). Its bars were flawed: every slot sorted by cooldown with all
three fillers kept, so `water_bolt` starved the slots after it and the heals
never fired, and "frost first" put the no-cooldown `ice_bolt` in front,
which then was the only spell cast:

| Bar order | Default bot won | Full-cast bot won | Frost / lightning share of damage (full-cast) |
|---|---|---|---|
| cooldown | 30/41 | 31/42 | 0% / 1.9% |
| frost first | 35/42 | 1/42 | 42.0% / 0% |
| lightning first | 37/42 | 31/42 | 0% / 2.3% |

Rerun with the fixed bars (the same 42 spell-caster saves, nights 7–20 ×
p10/p50/p90, one fight each; a few fights wrote no result):

| Bar | Current bot won | Full-cast bot won | Frost / lightning / fire share (full-cast) |
|---|---|---|---|
| cooldown | 25/42 | 24/40 | 0% / 0% / 18.7% |
| frost (blizzard filler) | 31/42 | 33/42 | 12.7% / 0% / 17.0% |
| frost-bolt (ice_bolt filler) | 29/41 | 30/42 | 14.3% / 0% / 16.5% |
| lightning | 29/42 | 27/41 | 0% / 4.2% / 18.3% |

The rest was physical (weapon) damage. Heals now fire about 4–5 times a
fight. The same saves for balanced, ranged and no-spend (from the final
batch) won 21/32, 21/33 and 9/31 with the fixed bar, against 26/32, 26/33
and 12/31 with the old one (which spammed the instant `water_bolt`, castable
while moving).

`fit` does coordinate descent on the model knobs by log loss over nights ≥
`--min-night` (13); earlier nights are held out and only scored. Its result
carries `atBound`: the knobs it left on the edge of their search grid, whose
best value may lie outside the range searched — read those as "at least this"
rather than as estimates (several landed there in the 29 Nov 2026 refit).
A knob left on the *minimum* can also be a tie with the starting value rather
than an estimate at all, so where a coefficient matters, `sweep` checks it
alone (see "The `crowdControl` 0"). The three
ratio exponents are fitted as **independent coefficients**, not as a simplex
that sums to 1, and nothing is pinned except `--fix` pins (harness refits pin
`crowdControl` at 0): the win chance is
`sigmoid(steepness × (o·ln offence + d·ln defence + w·ln wall))`, so `fit`
reports those log-odds coefficients and may legitimately drop a ratio to zero
(the previous fit floored the wall weight at 0.1 by hand; the fit no longer
does, and if the data wants wall help it moves the coefficient up instead).
The weight grid stops at 0 again: the widened 5 Dec run that searched
negative weights did not improve held-out log loss over the grid that stops at
0 (from one start it fit defence at −0.1), so a coefficient at 0 is the edge
of the search (`atBound` names it). The grid runs 0–1.6 in 0.1 steps; the
15 Dec 2026 refit chose 1.3 / 0.2 / 0.5 inside it. `spellUptime`,
`rangedUptime` and `damageCalibration` are measured from the fight records
and kept out of `FIT_GRID`. `steepness` is not searched at all: it
multiplies all three weights and `winChance` reads only the products, so it is
a scale on the coefficients rather than a direction the data can pull in —
halving it and doubling every weight leaves every prediction (log loss and
Brier) unchanged, and the two free-steepness refits on the same 1,173 fights
landed on 0.5 and 1, so the fitted value read the search path, not the
fights. `fit` keeps the start model's steepness (1 by default), and the three
weights it searches are the log-odds coefficients.

After the ratio knobs, `fit` adds a **per-night and per-strategy log-odds
calibration layer** (`nightOffsets` and `strategyOffsets`): one additive
constant per night and one per strategy on top of the power ratios, fitted by
coordinate descent on the same fights with an L2 ridge penalty. A night offset
carries what the whole night's fights shared (for example early nights the
power ratios under-read); a strategy offset carries what one build shared
across nights. Both are shrunk toward zero so a noisy group does not get an
extreme offset: `--night-lambda` (default 4) and `--strategy-lambda` (default
1) set the penalties, and `--calibrate-only` skips the knob search and fits
only the calibration on the start model. Interior nights between observed
nights are linearly interpolated; nights with no fights and strategies not in
the fit use 0. A bar or school suffix (`balanced/frost`) reads its base
strategy's offset unless the full label was fitted itself. `fit` reports the
base log loss, the calibrated train log loss and the held-out score; held-out
nights that were not in the fit get no night offset, while strategy offsets
carry over. The `model` field written to `--out` includes both maps.

`fit --night-cv` runs the leave-one-night-out ridge check inside the fit path.
It holds each night out in turn, fits the offsets on the other nights and
scores the held-out night, adding a strategy-only row with no night offsets.
The default grid is `0.5,1,2,4,10,25,50,100` (`--night-lambdas` changes it).
The check prints a table of held-out log loss and change against the
uncalibrated base; the JSON output also keeps the per-night scores.
`--night-lambda auto` uses the lowest held-out log loss from that check, with
ties within 1e-4 log loss picking the heavier ridge (more shrinkage). A fixed
`--night-lambda` still fits and prints the check when `--night-cv` is present.

`fit --per-regime` splits the fights at that regime shift instead: it fits
one model on the nights before it and one from the shift on, so the early
nights get coefficients for surviving the wall and the late nights for
clearing fast, rather than one model averaging the two. Each side is trained
on that side's nights only, so with the default `--min-night 13` the early
model is fitted on the nights the plain fit holds out — read the two sides'
coefficients, not their log losses, as the comparison, and use the `shift`
the result names to see where it split.

### Refit (29 November 2026)

After the talent rework, crits, 98 uniques and the enemy changes, the
previous defaults no longer matched real fights. 1134 fixed-step fights (all
27 strategies on the roster then — it now carries 30, the three Survivor tank
profiles included — nights 7–20, p10/p50/p90 saves, normal bot, auto attack on)
were won 525 times (46%); the old defaults predicted 90% (log loss 1.551,
Brier 0.425, worse than always guessing the base rate, 0.690). The knobs
were refitted on nights 13–20 (648 fights) and scored on nights 7–12 (486):

| | Old defaults | Refit | Base rate |
|---|---|---|---|
| Log loss, nights 13–20 (fit) | 1.882 | 0.513 | 0.613 |
| Log loss, nights 7–12 (held out) | 1.109 | 0.631 | 0.629 |
| Log loss, all 1134 | 1.551 | 0.564 | 0.690 |
| Mean predicted vs real, all | 90% vs 46% | 42% vs 46% | – |

What changed: offence now counts directly (offence weight 0 → 1.6, defence
0.9 → 1, wall 0.1), the curve is flatter (steepness 2 → 1), incoming damage
is the full one-hit-per-enemy total (threat 0.35 → 1) with no fast-kill
discount (exposure 0.5 → 0) and no control discount (crowd control 0.3 → 0),
spells count for much less (still share 0.1 → 0.05, moving share 0.5 → 0.1),
weapons too (melee uptime 0.65 → 0.5, ranged 0.3 → 0.15), crowd area 640000
→ 320000. Several knobs sit at the edge of the search grid, and on the
held-out nights the refit is no better than the base rate, so read
per-night chances loosely; the order of strategies is what it gets right.
The refit left `crowdControl` at 0, so control talents and knockback (Kairos,
Fuse Cutter) currently score nothing in the power model. That is an
**unidentified** coefficient, not a finding that control is worthless: the fit
started at 0 and only had a tie to break, and the isolation sweep over the
same 1,134 fights does not separate 0 from ~0.3 either (see "The
`crowdControl` 0" below).
Fixing crowd control and the spell shares at their old values fits the
training nights as well (0.514) but the held-out nights worse (0.662); the
spell shares carry most of that change.

### Refit (30 November 2026)

After that refit the content moved again (tiered enemies, rebuilt waves), so
the power model was refitted on a fresh replay of the same sample through the
sim workflow (`task: refit`, every knob free except `crowdControl`, pinned at
0). Real wins on this replay:
37% on nights 13–20, 89% on 7–12, 59% overall.

| | 29 Nov model | 30 Nov refit | Base rate |
|---|---|---|---|
| Log loss, nights 13–20 (fit) | 0.935 | 0.579 | 0.659 |
| Log loss, nights 7–12 (held out) | 0.557 | 0.629 | 0.343 |
| Log loss, all 1,134 | 0.773 | 0.601 | 0.676 |
| Mean predicted vs real, all 1,134 | – | 45% vs 59% | – |

What changed: offence 1.6 → 1.3, defence 1 → 0, wall 0.1 → 0.4, spell still
share 0.05 → 0.1, moving share 0.1 → 0.25, crowd area 320000 → 640000; the
other knobs stood still. The refit halves the error on the nights it was
fitted on (0.935 → 0.579, now better than the 0.659 base rate) and on the
whole 1,134 (0.773 → 0.601, better than 0.676), but it is worse than the model
it replaced on the held-out early nights (0.557 → 0.629) and still far worse
than the 0.343 base rate there, because nights 7–12 are won about 89% of the
time and the model smooths them. Nine knobs ended on the edge of their grids,
`defenceWeight` and `crowdControl` among them. So this is a calibration fix
for the late nights, not a settled model: the early nights are still
under-predicted and the defence coefficient is unidentified.

The `atBound` list also names `steepness`, `crowdAreaWu2`, `rangedUptime`,
`weaponCrowd`, `exposure`, `threatScale`, `lifestealUptime` and `graceSec`.
Each of those was already on its bound before the search, so the refit only
confirms the sample does not pull it away; it is not evidence for the value.

A later fit (4 December 2026, 1,260 fights) landed `offenceWeight` on 0 — the
bottom of its grid — and was never applied. With no offence term a strike, a
spell and a bomb all price at zero, so that model reads every fight as pure
attrition. Its coefficients are kept unedited as history in
`docs/sim-baselines/power-model-refit-2026-12-04-rejected.json`, with its
report next to it: re-scored on the current data that model predicts 37%
against 97% real, worse than a constant, which is the case for keeping it out
of the shipped model. The shipped model is not mirrored in a file:
it is `DEFAULT_POWER_MODEL` in `src/sim/economy/power.ts`, and that is what a
report scores when `model` is left blank. `fit` fails its step when
`offenceWeight` lands on 0, so such a fit is never committed, and a
`task: refit` result is a proposal until it is applied to
`DEFAULT_POWER_MODEL`.

### Refit (15 December 2026)

The first refit on the 980-fight replay corpus after the wall gate and the
damage calibration. The sample has 10 builds (balanced, destruction,
frost-caster, gear-first, kairos, no-spend, ranged, survivor, tank and
walls-first) on nights 6, 7, 8, 10, 12, 14, 16, 18 and 20–25, 70 fights a
night: **980 fights**, split at night 13 into train (630 fights) and held out
(350 fights). The 4-night replay sample (13 fights: balanced 5, no-spend 8 on
nights 10/12/14/16) is **validation only** and was not used to fit anything.

Only the three ratio weights moved: offence 1.3, defence 0.2, wall 0.5, all
inside the grid. `crowdControl` was pinned at 0 for the fit; the shipped
model keeps 0.3. The calibration was measured on the same 980 fights
(`damageCalibration` 0.91, replacing the 0.49 measured on the 13-fight
sample). The table scores the shipped model (weights above, `crowdControl`
0.3); with `crowdControl` 0 the fit scores train 0.236, held out 0.450, all
980 fights 0.312 and validation 0.553.

| | Result |
|---|---|
| Weights (offence / defence / wall) | 1.3 / 0.2 / 0.5 |
| `damageCalibration` | 0.91 |
| Log loss, train nights ≥ 13 (630 fights) | 0.236 |
| Log loss, held out nights 6–12 (350 fights) | 0.449 |
| Log loss, all 980 fights (84% predicted, 90% real) | 0.312 |
| Brier, all 980 fights | 0.091 |
| Validation, 13 fights (88% predicted, 77% real) | log loss 0.552, Brier 0.186 |

### Night and strategy calibration (16 December 2026)

The second layer of the model adds one log-odds offset per night and one per
strategy (`nightOffsets`, `strategyOffsets`) to the same three ratio weights.
It was refitted on 16 December 2026 on the current content
(`waves@8638d7b0 enemies@e990c7b1 items@0bb891ad`) after the 15 percent enemy
HP raise, siege fatigue and late-night balance changes. The earlier refit (15
December, night ridge 4 on the pre-balance 980 fights) no longer matched the
new fights: the run 130 report overpredicted 85% against 78% real, log loss
0.430. The new sample is run 130's 560 fights: 8 diverse builds (destruction,
gear-first, kairos, no-spend, ranged, survivor, tank, walls-first) on nights
7–20, five power tiers a night, 600 campaigns, seed 1. It was fitted with
`fit --calibrate-only` (night ridge 1, strategy ridge 1) and the shipped
`crowdControl` 0.3. The night ridge was chosen by leave-one-night-out: holding
each of the 14 nights out, fitting on the other 13 and predicting the held-out
night through the interpolated night offset plus strategy offsets gives log
loss 0.360 with strategy offsets only, 0.349 at night ridge 0.5 or 1, 0.350 at
2, 0.351 at 4, and 0.359 at 100. Ridge 1 is the pick. Reproduce the check and
the fit with:

```bash
node scripts/sim-fights.mjs fit sim-output/fights/sweep \
  --min-night 6 --calibrate-only --night-lambda auto --night-cv \
  --strategy-lambda 1 --out /tmp/calibrated-model.json
```

`--night-cv` prints the ridge table; `--night-lambda auto` selects 1 from it.
On all 560 fights the fitted model lowers log loss from 0.473 to 0.316 (95% CI
of the change −0.192 to −0.121), predicts 78% against 78% real, scores Brier
0.096, and has mean absolute residuals of 1 point per night and 2 points per
strategy (largest night residual: night 7 at −3 points; largest strategy
residual: kairos and survivor at −3 points). The shipped table holds the
fitted values for nights 7–20 and the eight corpus builds; nights outside 7–20
and strategies without a fit offset stay at 0. All 14 nights 7–20 had fights,
so no interior night gaps are interpolated. The 13-fight validation sample is
still validation only and was not used for the offsets.

The calibration split is a progression curve, not a train / test difference.
Pooled by night, the ratio of recorded damage to the uncalibrated paper
`offenceDps` is 0.20 (night 6), 0.28 (7), 0.23 (8), 0.39 (10), 0.48 (12),
0.47 (14), 0.57 (16), 0.66 (18), 0.94 (20), 1.08 (21), 1.14 (22), 1.17 (23),
1.05 (24) and 1.05 (25). The night-13 split simply puts the low nights in the
held-out set and the high nights in train; the pooled 0.91 is weighted by
model damage and fight time, so the later fights dominate it. The rise comes
from the denominator: paper `offenceDps` uses the default starting bar's full
spell rotation (paper spell share 74% on nights 6–12, 44% on nights ≥ 13;
79% on night 6, 34% on night 25), is single-target, and leaves out the crit
multiplier (mean 1.17 early, 1.88 late) and gear damage multiplier (1.09
average early, 1.47 late). Recorded damage is 71–78% weapon hits and gains
those multipliers and cleave late, so recorded weapon damage/s grows from
0.84× paper weapon DPS on night 6 to 1.40× on night 25. The night estimate
also applies uptimes, `spellUptime` and crowd targets, so no single constant
makes every night equal; 0.91 is a pooled scale, not a constant share. On the
same fights the shipped 14 December 2026 model (0.9 / 1.5 / 0.6, with no wall
gate and no damage calibration) scores log loss 0.384 overall, 0.377 on train
and 0.397 held out, and 1.067 on the 13-fight validation sample (96%
predicted, 77% real). This refit lowers the overall, train and validation log
loss, but raises the held-out log loss slightly (0.397 → 0.449).

### Refit (December 2026, tuned sweep 51352990644)

After the wave tuning, the by-build miss stayed: destruction 71% predicted
against 56% real (+15 pts) and no-spend 37% against 52% (−15 pts), with the
errors cancelling in the overall total (74% vs 79%). The cause was the stale
16 December strategy offsets plus two pricing bugs: `savePressure` and
`fightSample` priced the default starting bar instead of the save's own bar,
and Powder Keg / Ignite bonus DPS was priced from the paper cast rate without
the measured `spellUptime`.

Fix applied in `DEFAULT_POWER_MODEL`: `savePressure` and `fightSample` now
price the save's own bar (`save.spellBar.slots`); bonus DPS is multiplied by
`spellUptime` in `nightPressure`; and the eight strategy offsets were refitted
level-only on the same 1,000-fight sweep, jointly with night offsets at ridge
1 each and with the night factor kept as a separate additive term. The fit
stays additive log-odds per build: a per-build steepness was considered and
rejected, since it is not reproducible by `fitCalibrationOffsets`, overfits on
roughly 25 fights per (build, tier) cell, and was applied inconsistently (the
stage resolver used the global steepness). On that sweep the shipped model
scores log loss 0.366 (was 0.415), predicts 77% overall against 79% real, and
every build is within 2 points (destruction 54/56, no-spend 51/52); these are
in-sample scores for the offsets. Night residuals remain and are tracked by
the separate night factor.

### Night offsets refit (December 2026, nights 1–25)

The night factor was still the 16 December fit from run 130 (nights 7–20), and
on the fresh 1,000-fight corpus of run 51476234240 it was the largest error
left. That run replayed the eight diverse builds on nights 1–25, five power
tiers a night (p05, p25, p50, p75, p95), 150 campaigns, seed 1, on the current
content (`waves@e8395eea enemies@a85b58a2 player@8c6c0688 spells@017283d8
items@fce2036b`). The report scores 996 fights after dropping four time-capped
fights.

Before the refit the shipped model predicts 77% against 82% real, with log
loss 0.325. Nights 1–5 have no fights in the old night corpus and use 0, so
they read 15–38 points too hard (night 1 −15, night 2 −17, night 3 −35,
night 4 −38, night 5 −19); the nights the old table covers range from −11 to
+11 points (night 10 −11, night 13 +11, night 17 +11, night 19 −10).

Only the night offsets were refitted, with the eight strategy offsets held
fixed and night ridge 1, using the same additive shrinkage as
`fitCalibrationOffsets`. The leave-one-night-out check on this corpus gives
held-out log loss 0.299 at ridge 0.5 and ridge 1, 0.301 at 2, 0.305 at 4,
0.313 at 10 and 0.322 at 25; ridge 1 matches the strategy-offset fit. All 25
nights had 40 fights, so the table covers nights 1–25 with no gap. On the same
1,000 fights the fitted model lowers log loss from 0.328 to 0.258; the report
on the 996 scored fights predicts 81% against 82% real, log loss 0.255 (95% CI
0.228–0.280), Brier 0.078. Every night is within 6 points: nights 1–5 read −4,
−4, −6, −6 and −5 points, and nights 6–25 range from −4 to +2 points (mean
absolute night residual 2 points). The strategy offsets are unchanged; on this
corpus `ranged` is the only build residual above 4 points (+7 predicted
against real, with the other seven builds within 4 points).

A later holdout on builds not used for the fit (balanced, melee-dps,
spell-caster; run 51572771774/51572771340/51572771500, 372 fights) showed
spell-caster overpredicting by +9 pts overall (86% predicted vs 20% real on
night 7, all losses player deaths), so `spell-caster` gained a strategy
offset of −0.5 in `DEFAULT_POWER_MODEL`. balanced and melee-dps generalise
(0 and −2 pts). That holdout was taken before the report path applied the
profile's `noMelee` flag and before Bone Choir's allies, summon HP, attack
speed and spell vamp were priced, so the old offset is superseded.

The report path now applies `noMelee` in `savePressure`, `saveBarPower` and
`fightSample` (and `Run.power`), dropping only the player's own weapon and
proc damage while keeping `allyDps`. All four caster offsets were refitted on
their 125 fights each in sweep 51941053650 (26 Dec 2026, nights 1–25, five
tiers each) with the night offsets held fixed and ridge 1:

| Strategy | Offset | Predicted | Real | Log loss |
|---|---:|---:|---:|---:|
| spell-caster | −0.823 | 36.7% | 36.0% | 0.4939 (from 0.5061 at −0.5) |
| fire-caster | −1.342 | 64.3% | 63.2% | 0.5694 (from 0.7386 at 0) |
| frost-caster | −1.402 | 63.5% | 62.4% | 0.5908 (from 0.7766 at 0) |
| lightning-caster | −1.876 | 53.6% | 58.4% | 0.5328 (from 0.5277 at −1.583) |

A fresh holdout sweep (51996270134, 26 Dec 2026: nights 1–25, five tiers each,
new campaigns and fight seed 2; 499 of 500 fights scored after one timeout)
checked the three element casters on new saves and new fight rolls.
fire-caster (63.2% predicted vs 63.2% real, −1.342) and frost-caster (66.7% vs
67.2%, −1.402) generalize, and spell-caster matches closely (56.0% vs 53.2%,
−0.823; paired log-loss change −0.020, 95% CI −0.044 to +0.004).
lightning-caster still overpredicted by 12.1 points (63.3% vs 51.2%, log loss
0.6374, paired change −0.401), so its offset was refitted on the fit and
holdout sweeps combined (250 fights, night offsets held fixed, ridge 1) to
−1.876. On the holdout it now predicts 57.5% vs 51.2% real, log loss 0.6105
(paired change vs −1.583: −0.027, 95% CI −0.052 to −0.004); on the fit sweep
it predicts 53.6% vs 58.4% real, log loss 0.5328 (from 0.5277 at −1.583;
paired change +0.005, 95% CI −0.016 to +0.026).

Across both sweeps the fight damage tallies show these casters dealing most
damage through the `weapon` source (54–74% of total), which includes the Bone
Choir allies' melee hits: those two sweeps predate the split of ally hits
into their own `allies` row, so they cannot separate allies from the player's
own weapon. `shadow_bolt` is the main spell (22–27% of damage). The elemental
bar spells together deal 1.9% on lightning-caster, 5.5% on frost-caster and
11.5% on fire-caster; spell-caster's `fire_nova` plus `lightning_bolt` deal
11.5%. In the model for the three element casters allies are 55–62% of
`offenceDps` and spells 22–31%; `spell-caster`'s `noMelee` drops the player's
own weapon, leaving spells 40% and allies 60%.

The caster sweeps agree on the night pattern (night win rate correlation
r = 0.89 between the two, which use different campaigns and fight seeds). The model is too harsh on nights 1–6 and 8–9 (residual −13 to −42 points; night 6
is 33% predicted vs 75% real, night 8 46% vs 68%) and too kind on nights
11–13 (real 23%, 10% and 18% vs predicted 43%, 35% and 31%) and on nights
16–21 and 24–25; it is close on nights 7, 10, 14–15 and 22–23. Almost every
loss is a player death (406 of 431 losses; 3 wall losses). Nights 11–13 are a
survival cliff: damage taken per fight rises from about 200–240 on nights 9–10
to 290–350 on nights 11–13 and the real win rate halves while the model
predicts a smooth drop. By strategy, spell-caster wins 10/10 on each of
nights 1–4, then 0/10 on each of nights 11–13; lightning-caster falls to 3/10
and 2/10 on nights 8–9 and 0/10 on night 13.

The spell-caster frames still carry no reflected damage or bombs, and its bar
has no De-sync or Stolen Frame, so its offset absorbs only the remaining
spell-caster residual.

Refitting the caster night offsets shows that nights 6 and 11–13 are a
night-calibration miss, not a per-build one. Fitting the shared 25 caster
night offsets on one sweep (base logit, strategy ridge 1, night ridge 0.5) and
scoring the other cuts held-out log loss from 0.5583 to 0.4873 (paired −0.071,
95% CI −0.028) and night error from 17.7 to 10.6 points; the reverse direction
goes 0.5468 to 0.4951 and 16.4 to 9.7. The night 6 residual moves from −36 to
+9 (reverse −47 to −13) and nights 11–13 from +19/+32/+23 to +2/+17/+23
(reverse +21/+18/+4 to +6/−5/−12). Per-strategy×night offsets do not earn their
100 cells: fitted alone they score 0.5388 / 0.5155 held out, and as deviations
from the shared fit they add only 0.006–0.007 log loss (95% CI ±0.006) with
unchanged night residuals; their centred deviations replicate across sweeps at
r = 0.31, while the shared night offsets replicate at r = 0.93. Night win
rates also correlate 0.60–0.89 across the four strategies. Shared caster night
offsets are the right shape; per-strategy night offsets are not.

The survival side has a separate real gap, but it is not the cause of those
nights. The model prices no bar heal spell (`heal` 50 HP, `flash_heal` 19 HP),
while recorded healing averages 301 HP a fight against 455 base EHP and 446
damage taken (0.67 of damage taken); even so, a pre-fight heal-share term
changes held-out log loss by less than 0.002 and realised healing makes it
worse (0.5753 vs 0.5583). The survival elasticities are too flat: adding ln
defenceRatio and ln wallRatio on top of the shared caster night offsets
(coefficients 1.4–2.1 and 1.2–1.3) improves held-out log loss by 0.045–0.05 in
one direction and 0.014–0.02 in the other (95% CI includes zero in the reverse
direction), and the real tier win rate runs 36.5% (p05) to 78.0% (p95) while
the model's defence and wall ratios move little. Those terms leave the night 6
and 11–13 residuals almost where the night offsets left them; fitted without
night offsets, a six-term survival set still has 14.9-point night error and
+28 to +34 points on nights 11–13. The model's wall damage is also 20–1463 a
fight against 0–25 recorded, and the wall falls in 3 of 431 losses, even
though wallRatio drops below 1 from night 12.

Global survival-weight fit and holdout (27 December 2026). Fitting the global
`defenceWeight` and `wallWeight` on all strategies (the 996 valid fights of
the 8-build fit corpus 51476234240 plus the 500 fights of the caster fit sweep
51941053650) picks `defenceWeight` 1.86 and `wallWeight` 0.66, against the
previous 0.20 and 0.50. Those values then shipped in `DEFAULT_POWER_MODEL`, and
the night and strategy offsets were refitted together on the same 1,496 fights
at ridge 1 each (25 nights, 12 strategies). The training surface is flat:
defence 1.6–2.0 with wall 0.5–0.9 scores 0.3156–0.3159 log loss against 0.3289
with the previous weights and fresh offsets, and a reverse fit pushes to the
edge values 2.60 / 0.22, so the two weights trade off. The fitted model scores
0.3156 on the fit corpus; the previous model as shipped scores 0.3524.

On the 1,000-fight 8-build holdout (runs 51588832xxx), log loss falls from
0.3237 to 0.2982 (paired −0.0256, 95% CI [−0.0376, −0.0119]), Brier from
0.1022 to 0.0911, and predicted wins from 81.8% to 81.0% against 79.0% real.
Six builds improve in point estimate (ranged 0.5611 → 0.4220, walls-first
0.2803 → 0.2414, no-spend 0.5306 → 0.4957, destruction 0.6032 → 0.5783,
gear-first 0.2673 → 0.2462, survivor 0.0731 → 0.0664); kairos gets worse
(0.0553 → 0.0695, predicted 97.7% vs 99.2% real, 95% CI of the change
[0.0050, 0.0298]) and tank gets worse (0.2190 → 0.2658, predicted 97.3% vs
92.8% real, 95% CI [0.0063, 0.0985]). The tier spread (p95−p05 within nights)
rises from 9.0 to 12.1 points against 14.5 real; night mean absolute error
falls from 5.9 to 4.7 points.

On the 499-fight caster holdout (51996270134), log loss falls from 0.5583 to
0.4713 (paired −0.0870, 95% CI [−0.1123, −0.0623]), Brier from 0.1912 to
0.1597, and predicted wins from 61.9% to 63.8% against 58.7% real. All four
casters improve: fire 0.5618 → 0.4528, frost 0.5376 → 0.4250, lightning
0.6104 → 0.5473, spell 0.5230 → 0.4599. Tier win rates (real / old model / new
model) are p05 41.0 / 53.0 / 52.1, p25 49.0 / 58.1 / 57.7, p50 61.6 / 61.6 /
62.1, p75 63.0 / 65.5 / 68.6, p95 79.0 / 71.0 / 78.5. The within-night tier
spread rises from 18.0 to 26.4 points against 38.0 real: p95 now matches, but
p05 is still too kind, so the slope is only partly fixed. Night mean absolute
error falls from 17.7 to 10.9 points; night 6 moves from −36 to −3 points,
while nights 11–13, 16–17, 21 and 25 still overpredict by 18 to 31 points.
Fitted on the 8 non-caster builds alone and scored on casters, these weights
make casters worse (log loss 0.7455 → 0.7962, p95 predicted 93.1% vs 79.0%
real), so the caster fights must stay in the fit.

Wall gate removed and refit (27 December 2026). The wall gate was removed from
`combinedPressureRatio`: a defence surplus now covers a wall deficit instead of
being capped at parity. The weights and offsets were refitted on the same
1,496-fight all-strategy corpus, with the night and strategy offsets refitted
together at ridge 1 each for every weight pair. The grid picks `offenceWeight`
1.3 (unchanged; a free fit also stays at 1.3), `defenceWeight` 2.17 and
`wallWeight` 0.84; the surface is flat around defence 2.0–2.3 and wall 0.8–0.9.
Training log loss falls from 0.3156 with the gate and 1.86 / 0.66 to 0.3036;
without the gate at the old weights it is 0.3042. The refitted weights and all
25 night and 12 strategy offsets now ship in `DEFAULT_POWER_MODEL`.

On the 499-fight caster holdout, log loss falls from 0.4713 to 0.4413 (paired
−0.0300, 95% CI [−0.0479, −0.0119]), Brier from 0.1597 to 0.1465, and
predicted wins from 63.8% to 61.6% against 58.7% real. All four casters
improve: fire 0.4528 → 0.4159, frost 0.4250 → 0.3880, lightning 0.5473 →
0.5204, spell 0.4599 → 0.4409. Tier win rates (real / previous model / new
model) are p05 41.0 / 52.1 / 48.0, p25 49.0 / 57.7 / 53.0, p50 61.6 / 62.1 /
61.6, p75 63.0 / 68.6 / 67.4, p95 79.0 / 78.5 / 77.7. The tier spread rises
from 26.4 to 29.7 points against 38.0 real: p05 is still too kind by 7.0
points (was 11.1), so removing the gate helps the bottom tier but does not
fully fix it. Night mean absolute error falls from 10.9 to 10.2 points.

On the 1,000-fight 8-build holdout (runs 51588832xxx), log loss falls from
0.2982 to 0.2907 (paired −0.0074, 95% CI [−0.0183, +0.0064], which includes
zero), Brier from 0.0911 to 0.0888, and predicted wins stay 81.0% against
79.0% real. Tier win rates (real / previous model / new model) are p05 72.0 /
74.8 / 75.1, p25 72.5 / 78.5 / 78.4, p50 82.0 / 81.2 / 81.2, p75 82.0 / 83.7 /
83.8, p95 86.5 / 86.9 / 86.8; the tier spread is 11.7 points against 14.5
real (was 12.1). Night mean absolute error falls from 4.7 to 4.6 points. Most
builds improve in point estimate (ranged 0.4220 → 0.3778, no-spend 0.4957 →
0.4877, walls-first 0.2414 → 0.2341, tank 0.2658 → 0.2486, gear-first
0.2462 → 0.2367, destruction 0.5783 → 0.5735); kairos (0.0695 → 0.0703) and
survivor (0.0664 → 0.0972) get worse.

### Tuned bar budget, caster offsets and tank/survivor offsets (December 2026)

Three model changes land before the diverse strategy offset refit below and
all ship in `DEFAULT_POWER_MODEL`.

Bar budget and sustain cap. A bar with the zero-cooldown move-cast filler
(shadow bolt) now carries its own cast and spell budget. The filler cast time
takes weapon uptime because the player cannot swing during a cast:

- `moveFillerCastShare` 0.56. In the seed-2 diverse sweep no-spend cast shadow
  bolt 56.2 times a fight in 33.4 s at 0.38 s a cast = 0.64 of fight time (all
  builds 82.6 × 0.38 / 43.7 = 0.72), not the paper 1 / castMs = 1.0. Tuned to
  0.56 on the seed-2 corpora so ranged stays calibrated. Bars without the
  filler keep full weapon uptime.
- `moveFillerSpellUptime` 0.25. Recorded spell DPS ÷ (paper spell DPS × crit ×
  gear) is 0.19–0.33 across the eight builds (median about 0.25) on bars with
  the filler. Bars without the filler keep `spellUptime` 0.028.
- `sustainCapShare` 0.8. Lifesteal and spell-vamp sustain for builds with
  Undying's low-health ramp (`hangOn`) is capped at 0.8 of the night's damage
  taken. Recorded healing averages 0.67 of damage taken (301 HP a fight
  against 446); 0.8 leaves the capped builds calibrated.

Caster offsets. All four caster offsets were refitted level-only at ridge 1 on
the three caster corpora combined (1,499 fights: `casterfit` 500, `casterhold`
499, `seed2-caster` 500), with the night offsets held fixed and `frost-caster`
keeping its steepness 1.35. They replace the 26 December values:

| Strategy | Old offset | New offset | Predicted | Real | Log loss |
|---|---:|---:|---:|---:|---:|
| fire-caster | −1.342 | −1.675 | 63% | 63% | 0.395 |
| frost-caster | −1.402 | −2.11 | 65% | 62% | 0.388 |
| lightning-caster | −1.876 | −2.165 | 55% | 58% | 0.464 |
| spell-caster | −0.823 | −2.074 | 48% | 36% | 0.455 |

The predicted / real / log loss columns are for `casterfit`. Across all three
caster corpora the model scores 57.7% predicted vs 55.0% real on `casterfit`
(log loss 0.4252), 59.2% vs 58.7% on `casterhold` (0.4386), and 77.5% vs
79.2% on `seed2-caster` (0.4013). The refit check is in
`sim-output/fit-casters-out.txt` and the rescore in
`sim-output/score-tuned-guardrail.txt`.

Caster offsets from #1042 (31 December 2026). Later replaced by the
halfway joint refit below; the model at that point used the
caster offsets from that PR instead of the refit above, whose table and scores
are kept as a record of that run: `fire-caster` −1.707, `frost-caster` −2.622,
`lightning-caster` −2.102 and `spell-caster` −1.003. `frost-caster` keeps its
steepness of 1.35; the other strategies use 1. `nightPressure` and
`resolveNightStages` both apply the strategy steepness to the whole log-odds,
and `fitCalibrationOffsets` scales its gradient by the same steepness. The
fixed-seed bands below were re-recorded on those offsets in #1092 (see
"Fixed-seed bands").

Tank and survivor offsets. Both offsets were refitted level-only at ridge 1 on
the fresh `tank-survivor-fresh` corpus (246 fights: tank 125, survivor 121) on
new campaigns and a new seed, with the night offsets held fixed:

| Strategy | Old offset | New offset | Predicted | Real | Log loss |
|---|---:|---:|---:|---:|---:|
| tank | 0.862 | −0.738 | 84.6% | 84.0% | 0.340 |
| survivor | 1.476 | −1.291 | 82.9% | 81.8% | 0.833 |

On the 246 fresh fights log loss falls from 0.7186 to 0.5821 (paired −0.1365,
95% CI [−0.2348, −0.0380]) and predicted wins from 96.7% to 83.8% against
82.9% real (was 95.5% predicted for tank and 97.8% for survivor). The same
offsets also improve held-out `fit8` (log loss 0.4637 → 0.4576), `hold8`
(0.4553 → 0.4455) and `seed3-diverse` (0.5879 → 0.5400, paired −0.0479,
95% CI [−0.1000, −0.0019]). `seed2-diverse` gets worse (0.3741 → 0.3951)
because its tank and survivor rows win 92% and 92.5% of fights, much easier
than the fresh corpus; adding `seed2-diverse` pulled both offsets toward zero
(fresh + seed3 + seed2: tank −0.409, survivor −0.842) and worsened
`tank-survivor-fresh` (0.5821 → 0.5836) and `seed3-diverse` (0.5400 →
0.5443), so the fresh-only fit was kept. Full table in
`sim-output/refit-tank-survivor-tuned-guardrail.txt`.

Diverse strategy offsets (December 2026). On the tuned model (the move-cast
bar budget and the refitted caster and tank/survivor offsets), the six diverse
strategy offsets were refitted level-only at ridge 1 on the tuned `fit8` and
`hold8` corpora combined (1,985 scored fights: 992 and 993), with the 25 night
offsets held fixed. Destruction, gear-first and walls-first moved and were
applied to `DEFAULT_POWER_MODEL`; no-spend, ranged and kairos keep their
earlier offsets:

| Strategy | Old offset | New offset |
|---|---:|---:|
| destruction | 0.5 | −0.49 |
| gear-first | −0.149 | −0.557 |
| walls-first | −0.196 | −1.532 |
| no-spend | 0.2 | 0.2 |
| ranged | −1.172 | −1.172 |
| kairos | 2.606 | 2.606 |

Rescored with the applied offsets, the three corpora agree. `diverse-fresh`
(1,000 fights on a new seed, campaigns 601–750, replay seed 3) is held out
from the fit:

| Corpus | Fights | Log loss | Predicted | Real |
|---|---:|---:|---:|---:|
| fit8 | 992 | 0.4381 | 76.8% | 75.9% |
| hold8 | 993 | 0.4230 | 77.0% | 77.5% |
| diverse-fresh | 996 | 0.4207 | 77.9% | 78.2% |

On the six strategies alone:

| Corpus | Fights | Log loss | Predicted | Real |
|---|---:|---:|---:|---:|
| fit8 | 747 | 0.4317 | 74.7% | 72.0% |
| hold8 | 745 | 0.4038 | 74.8% | 74.2% |
| diverse-fresh | 747 | 0.3938 | 75.1% | 74.7% |

Per changed strategy (predicted / real, fit8, hold8, diverse-fresh):

| Strategy | fit8 | hold8 | diverse-fresh |
|---|---:|---:|---:|
| destruction | 78.5% / 77.6% | 78.7% / 79.2% | 78.6% / 79.2% |
| gear-first | 86.3% / 85.2% | 86.6% / 87.2% | 86.9% / 84.7% |
| walls-first | 73.9% / 75.2% | 73.9% / 71.3% | 74.3% / 76.6% |

The full refit output is in `sim-output/refit-six-diverse-applied.txt` (the
script `sim-output/refit-six-diverse.mjs` fits the six offsets and scores
`fit8`, `hold8`, `diverse-fresh`, `tank-survivor-fresh`, `seed3-diverse` and
`seed2-diverse`).

### Halfway joint refit (31 December 2026)

All 12 strategy offsets and all 25 night offsets now ship as one set: the
midpoint between the previous shipped values and a joint fit with
`fitCalibrationOffsets` (night ridge 4, strategy ridge 1, minimum night 1,
calibration only), rounded to three decimals. The earlier paragraphs record
the calibration history. The steepnesses are unchanged: global 1,
`frost-caster` 1.35, every other strategy 1. In-sample, frost's best steepness
was about 1.35–1.40 (fire 0.9, lightning 1.15, spell 0.5, the edge of the
grid). Fitting caster steepness together with caster offsets gave
cross-validated log loss 0.4031, against 0.4024 for caster offsets alone.

Data. The fit used two real-fight corpora from 28 December 2026:
`seed2-caster` (run 52237468188, 500 fights) and `seed2-diverse` (run
52237485314, 1,000 fights). Eight timed-out fights were removed, leaving 1,492
valid fights over nights 1–25, 120–125 per strategy. The economy sim draws its
wins from the model itself, so its new recording was used to measure campaign
impact rather than to fit the model. The repo's leave-one-night-out check
selected night ridge 4 (0.4223), almost tied with ridge 2 (0.4224) and ridge 1
(0.4232).

| Strategy | Before | Joint fit, ridge 4 | Shipped halfway |
|---|---:|---:|---:|
| fire-caster | −1.707 | −1.865 | −1.786 |
| frost-caster | −2.622 | −2.232 | −2.427 |
| lightning-caster | −2.102 | −2.348 | −2.225 |
| spell-caster | −1.003 | −1.884 | −1.444 |
| destruction | −0.490 | 0.056 | −0.217 |
| gear-first | −0.557 | −0.427 | −0.492 |
| kairos | 2.606 | 1.637 | 2.122 |
| no-spend | 0.200 | −0.451 | −0.125 |
| ranged | −1.172 | −1.235 | −1.203 |
| survivor | −1.291 | −0.222 | −0.756 |
| tank | −0.738 | 0.161 | −0.288 |
| walls-first | −1.532 | −1.035 | −1.284 |

| Night | Before | Joint fit, ridge 4 | Shipped halfway |
|---|---:|---:|---:|
| 1 | 1.081 | 0.009 | 0.545 |
| 2 | 0.853 | 0.058 | 0.455 |
| 3 | 2.595 | 0.951 | 1.773 |
| 4 | 2.862 | 0.954 | 1.908 |
| 5 | 2.179 | 0.545 | 1.362 |
| 6 | 0.111 | 0.118 | 0.114 |
| 7 | 1.884 | 1.539 | 1.712 |
| 8 | −0.308 | −0.185 | −0.247 |
| 9 | −1.419 | −1.079 | −1.249 |
| 10 | −0.383 | 0.074 | −0.155 |
| 11 | −0.715 | −0.728 | −0.722 |
| 12 | −0.655 | −0.422 | −0.539 |
| 13 | −1.072 | −0.678 | −0.875 |
| 14 | −1.447 | −0.683 | −1.065 |
| 15 | −0.408 | 0.039 | −0.185 |
| 16 | −0.684 | 0.235 | −0.224 |
| 17 | −1.718 | −0.693 | −1.206 |
| 18 | −1.450 | −0.191 | −0.820 |
| 19 | −0.037 | −0.031 | −0.034 |
| 20 | −0.347 | 0.246 | −0.050 |
| 21 | −0.008 | −0.133 | −0.070 |
| 22 | −0.753 | −0.298 | −0.526 |
| 23 | −1.292 | −0.386 | −0.839 |
| 24 | −0.829 | −1.021 | −0.925 |
| 25 | −1.216 | −0.700 | −0.958 |

Held-out log loss. Five-fold cross-validation fitted each fold on the other
four. The fresh check played 96 fights on the 31 December game with fight seed
3: all 12 strategies, nights 5, 9, 11, 12, 13, 16, 20 and 24, at p25.

| Model | 5-fold CV (1,492) | Fresh fights (96) | Fresh Brier |
|---|---:|---:|---:|
| Previous shipped model | 0.4042 | 0.4673 | 0.1504 |
| Pre-#1042 caster offsets, frost steepness 1.35 | 0.4007 | 0.4511 | 0.1429 |
| Level-only, four casters | 0.4024 | 0.4465 | 0.1411 |
| Level-only, all strategies | 0.3848 | 0.4397 | 0.1355 |
| Full joint fit, night ridge 1 | 0.3810 | 0.3773 | 0.1137 |
| Full joint fit, night ridge 4 | 0.3857 | 0.3861 | 0.1185 |
| Halfway to joint fit, night ridge 4 | 0.3818 | 0.4094 | 0.1269 |

The halfway change lowers cross-validated log loss by 0.0225 (paired 95% CI
0.0132–0.0295) and fresh-fight log loss by 0.0579 (95% CI 0.0233–0.0929). On
the fitting corpus the overall predicted win rate moves from 75.3% to 77.5%
against 78.0% real; on the fresh fights from 59.1% to 61.4% against 62.5%
real. The full joint fit at night ridge 1 scored better on the small fresh
set, but the halfway set was better in cross-validation and moves tank and
survivor less.

Remaining misses. The previous model captured the average of nights 11–13
(50.4% predicted, 51.4% real; fresh fights 40.3% against 41.7%), but not each
strategy: fire-caster 51.3% predicted against 20% real, lightning-caster 42.0%
against 26.7%, walls-first 40.1% against 13.3%, destruction 27.7% against
73.3% and survivor 58.7% against 100%. 82 of the 87 losses on those nights
were player deaths. The halfway set predicts 53.1% there and does not fix the
strategy-specific errors. It improves night 5 (91.5% → 84.7%, real 78.3%) and
nights 16–18 (63.7% → 72.7%, real 78.7%); night 24 remains too optimistic
(83.6% → 82.3%, real 74.1%).

Caveats:

- Each strategy has only about 120–125 fights, and the 28 December corpora
  overlap with data used by earlier refits. The later `fit8`, `hold8` and
  `tank-survivor-fresh` corpora were not available for this fit.
- `seed2-diverse` is easier for tank and survivor than `tank-survivor-fresh`,
  which set their previous offsets (see above). Those two offsets move back up
  here and should be confirmed on new campaigns.
- The fresh 96 fights reused saved builds from the fitting corpus with another
  fight seed, are all p25, and have only 8 fights per strategy. Destruction
  and walls-first each won only 37.5% of them, while the level-only fit raises
  both.
- The other 19 economy strategies have no strategy offset of their own, but
  the changed night offsets affect them too.

### The `crowdControl` 0

The shipped model carries `crowdControl` 0.3; harness refits pin it at 0
because the sweep below cannot separate it from 0. The refit left
`crowdControl` at the bottom of its search grid, and that is a boundary, not a
measurement of how much control is worth. `fit` tries
`[0, 0.3, 0.6, 1]` starting from the previous model, whose `crowdControl` was
also 0, so staying there needs only a tie: in the refit's own search the
training log loss was 0.513 at 0 and 0.514 at 0.3, well inside sampling noise
on 648 fights. `atBound` flags it, but for a non-negative multiplier "at least
0" says nothing.

The held-out comparison usually quoted for the 0 (0.662) is not an isolation
test: it pinned crowd control **and** the old spell shares together, and the
spell shares dominate. On a frost build the old shares (0.1 still / 0.5 moving)
raise the offence ratio about 1.65× over the refit's (0.05 / 0.10) — about
+0.8 log odds — against about +0.2 for `crowdControl` 0.3 on the same build.

The coefficient is also hard to identify structurally. Under the refit's cast
shares a fire or lightning bar sits at 1–3% control uptime, a frost bar at
20–38% and a full Kairos kit near 50%, so uptime is close to a build dummy
(only the frost strategies carry much of it). It is priced only against damage
to the **player** — the wall term has no control factor, though control keeps
enemies off the wall in the game — and the covariate pools slow, root, stun and
knockback, which do different things.

The isolation sweep (`docs/sim-baselines/crowd-control-sweep.json`, 420
fights: 240 on nights 13–20, 180 on 7–12) pins every other knob at the shipped
model (its stamp reads `model@shipped`) and moves only control:

| `crowdControl` | 0 | 0.1 | 0.3 | 0.5 | 1 |
|---|---|---|---|---|---|
| Log loss, nights 13–20 | 0.504 | 0.504 | 0.504 | 0.505 | 0.505 |
| Log loss, nights 7–12 | 0.502 | 0.502 | 0.502 | 0.502 | 0.502 |
| Mean predicted, nights 13–20 | 77% | 77% | 77% | 77% | 77% |

Sweeping it alone moves the training log loss by less than 0.001 from 0 to
0.3 and by 0.001 at 1; held out, every value is flat to three decimals. That is
a tie, not a resolution: the whole range is a fraction of the log loss, the
curve has no peak, and the covariate is near zero for most builds (pricing
control in full leaves the mean predicted chance unchanged at the table's
one-point precision). So `crowdControl` stays **unidentified** — the sample
cannot separate 0 from about 0.3, and it is not evidence that control is worth
nothing.

On this content the pinned model is close on the nights the sweep trains on
(77% predicted, 82% won) and under-reads the held-out early nights (81%
predicted, 86% won), so read the sweep as a shape check, not as absolute win
chances. These numbers are the 7 Dec 2026 replay on the current waves,
enemies, player, spells and items, after the fight watchdog stopped dropping
the long fights: 10 `diverse` builds at p10/p50/p90, 600 campaigns each. Re-run it with
`npm run sim:fights -- sweep DIR [DIR...]` or Actions → **Simulation sweeps**,
mode `fight-model`; that step writes the JSON and its `.md` table.

The refit rides the same replay: the same run with `task: refit` fits every
knob on nights 13–20 (`crowdControl` pinned at 0, since the sweep cannot
identify it), scores the refitted model on the same fights and commits both to
`docs/sim-baselines/power-model-refit.json` and `.md` — the path a future refit
lands at, not a file the shipped model is read from. The step fails instead of committing a fit that prices no damage
(see "Refit (30 November 2026)"), and a committed refit is a proposal until
`DEFAULT_POWER_MODEL` carries it.

### Calibration (November 2026)

422 real fights: shipped waves (129, nights 3–20, plus `--behind` saves),
three candidate wave sets for nights 13–20 (213) and the final waves (131,
nights 7–20). Weapon uptimes and spell shares were pinned from the damage
tally (`tally`: melee dealt 0.65× its single-target DPS over a fight with no
trend in crowd size, ranged 0.30×; element damage ≈ 0.49 × moving bar DPS +
0.11 × standing bar DPS). The other knobs were fitted on nights 13–20 with
steepness pinned at 2 (steeper fits overfit: held-out log loss went up).

| | Old model (0.2/0.6/0.2, k 4, spell 12 DPS) | Crowd model (fitted) | Base rate |
|---|---|---|---|
| Log loss, all 422 fights | 1.006 | 0.425 | 0.635 |
| Log loss, held-out nights 3–12 (77 fights) | 0.425 | 0.413 | 0.433 |
| Final waves (131 fights, out of sample) | 1.198 | 0.437 | 0.609 |
| Final waves: mean predicted vs real | 27% vs 70% | 65% vs 70% | – |

Each fight is scored on the waves it was played on. (The first version of
this table scored some fights on the wrong wave set; these are the
corrected numbers.)

Final waves, per night (predicted → real):

| Night | 7 | 10 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| Old model | 75% | 54% | 70% | 33% | 20% | 16% | 10% | 9% | 5% | 5% | 4% |
| Crowd model | 90% | 85% | 90% | 73% | 68% | 64% | 56% | 54% | 47% | 46% | 41% |
| Real | 67% | 92% | 100% | 67% | 83% | 58% | 73% | 67% | 58% | 58% | 50% |

Per strategy on the final waves (predicted → real): balanced 78% → 81%,
ranged 66% → 79%, spell-caster 72% → 85%, no-spend 44% → 36% (old model:
36 / 31 / 31 / 12%). The crowd model still under-rates late nights a little
and over-rates night 7 (no-spend lost all three there).

What the tally showed:

- **Melee arcs barely multi-hit in practice.** Weapon damage per second
  does not grow with enemies alive; knockback (250) scatters packs.
- **Cast-windup spells almost never land.** In every batch frost and
  lightning damage were 0 and fire was 3–12% (mostly nova, bombs and
  burns): the bot keeps moving, auto-cast skips windup spells while moving,
  and movement interrupts them. Water bolt (instant, 150 ms) does 22–46% of
  all damage.
- Spell-caster still wins as often as balanced in real fights; the old model
  rated it weakest because it valued element boosts on spells that never
  cast.

### Retune of nights 13–20

Nights 13–20 keep their groups; `hpMul` ramps ×1.42 → ×3.78 and `damageMul`
×1.69 → ×4.2 on top of the previous values (nights 1–12 unchanged; the ramps
now carry the 29 Nov 2026 evening factor from the section below, so the chaff
rows read ×1.59 → ×2.95). Real fights on the final waves, nights 13–20 (one
fight per save, so most cells are 2–3 fights):

| Build | Won |
|---|---|
| Spenders (balanced, ranged, spell-caster), p50 | 20/23 (87%) |
| Spenders, all tiers | 55/71 (77%) |
| Spenders, p10 | 12/24 (50%) |
| Spenders, p90 | 23/24 (night 20: 2/3) |
| No-spend p10 / p50 | 0/16 |
| No-spend p90 (lucky drops) | 6/8 |

Pooled with the two earlier runs of the same waves, median spenders won
40/53 (75%) of nights 13–20. Night 20: p50 spenders 3/3, p90 2/3, p10 0/3.

### Difficulty curve (29 November 2026, evening)

Real fights put nights 7–13 at 62–75% won and nights 14–20 at 19–31%, with no
further trend: both ends are saturated, so the night number decided the fight
and the save barely did (p10 37%, p50 41%, p90 62% — a 3× power ratio bought
4 points between the bottom two tiers). `waves.json` `hpMul` / `damageMul` were
scaled by one per-night factor, applied to both stats so each night keeps its
shape:

| nights | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| factor | 1.03 | 1.05 | 1.07 | 1.08 | 1.09 | 1.10 | 1.11 | 1.12 | 1.12 | 0.94 | 0.89 | 0.85 | 0.82 | 0.80 | 0.79 | 0.78 |

Nights 1–4 are untouched, rewards are unchanged, and the 13→14 step drops
from +32% HP to +11% (night 20 is 22% lighter). The intent is to move both
ends off their saturation point and into the part of the win curve where gear
decides the night — see `.github/workflows/sim.yml` for measuring it. Re-record
the fixed-seed bands (`--write-bands`) once a curve is accepted: a deliberate
rebalance is supposed to show up as drift.

Measured on the Economy sim workflow (60 runs per strategy, seed 1,
4 jobs, 182 s), the model's own win chance, p50 over the 27 strategies on the
roster at the time:

| night | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| before | 70 | 67 | 67 | 62 | 62 | 61 | 65 | 77 | 56 | 51 | 44 | 48 | 44 | 32 | 31 | 24 |
| after | 68 | 63 | 61 | 53 | 56 | 53 | 57 | 69 | 50 | 53 | 47 | 57 | 55 | 47 | 47 | 34 |

Mean finish 80.2% → 88.2%, mean losses p50 29.3 → 24.1, median final power
ratio 0.317 → 0.514, mean nights played 49 → 44. Night 20 used to sit below
the 1.0 threshold at every tier (power ratio p90 0.67); now its tiers straddle
it (p10 0.29, p90 1.09), so the top save can win it and the bottom still
cannot — that is the wealth sensitivity the flat ends were hiding. Nights 8
and 10 are the low point of the early ramp (53% each) and night 12 is still
soft (69%). These are model numbers: it over-predicts nights 14–20 by ~10–15
points, so re-check with `mode=fights` before shipping the curve.

### Composition re-author (30 November 2026, early hours)

Nights 13–20 no longer carry `hpMul` / `damageMul` at all. The same priced
budget is reached with tiered bodies folded into `enemies.json`
(`grunt_t2` … `reaver_t3`), spawned on the old times and intervals:

- **Quality ladder.** Tier 2 for the light line through night 15, the heavy
  bodies tier up first at 16, and every group is tier 3 from 17. The 9000 ms+
  spawns that used to be "elite" (a large `hpMul`) are tier-3 from 13 — that
  is what those slots were for.
- **Quantity.** Every group keeps its share of the night's challenge, so the
  mix (ranged %, siege %) stayed put, and so did `/gold` at the rewards then
  in force; the count absorbs whatever the tier swap leaves, and the interval
  shrinks with it so the group's spawn window is held rather than stretched.

| night | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---|---|---|---|---|---|---|---|
| bodies | 77 | 83 | 98 | 110 | 114 | 147 | 174 | 223 |
| challenge | 1157 | 1284 | 1545 | 1852 | 2180 | 2868 | 3410 | 4539 |
| /gold, 30 Nov rewards | 3.36 | 3.36 | 3.49 | 3.72 | 3.99 | 4.32 | 4.42 | 4.62 |
| /gold, shipped | 1.81 | 1.54 | 1.42 | 1.38 | 1.4 | 1.3 | 0.94 | 0.83 |

No later change touched these counts or the challenge; `#487` only re-priced
the nights (13: 215 → 400, 20: 360 → 2000). `/gold` is `priced ÷ reward`, so
the reward is the whole difference between the two rows.

The factored version priced 1157 / 1279 / 1524 / 1867 / 2170 / 2833 / 3403 /
4566 at 63 / 69 / 74 / 83 / 85 / 97 / 100 / 113 bodies. Counts rise because a
tier-3 body is worth ~1.9× its base while the old ramps paid ~1.7–3.1×: the
budget is held, but each unit is weaker than a scaled one and there are more
of them.

Measured on the Economy sim workflow (60 runs per strategy, seed 1,
4 jobs, 122 s), the model's win chance per night, factored waves → tiered
composition:

| night | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 |
|---|---|---|---|---|---|---|---|---|
| factored | 50 | 53 | 47 | 57 | 55 | 47 | 47 | 34 |
| tiered | 53 | 56 | 50 | 61 | 55 | 46 | 42 | 37 |

The swap left nights 1–12 alone, so they read the same. The ladder lands within
~5 points everywhere, so the budget did hold while the body count nearly
doubled:
night 20 fields 223 bodies, but each is ~60% of the hp of the ×2.95 scaled
grunt it replaces. Night 19 is now the spike (42%, flagged too hard, p50 power
ratio 0.74) while 20 holds 37%: shave 19 or add to 20 before reading the top
of the curve. `mode=fights` is still the arbiter for the late nights, and
`docs/sim-baselines/economy.json` is stale until the bands are re-recorded.
The live nights 13–20 were retimed after this pass, and compressed again on 11 December 2026: the same groups and counts, with `atMs` and `intervalMs` spread so the last spawn now falls at 42–65 s (see [WAVES.md](./WAVES.md)). The windows described above are the ones this re-author measured.

### Composition re-author, nights 5–12 (30 November 2026)

Nights 5–12 carried the last campaign `hpMul` / `damageMul`: one per-night
factor on both stats (×1.03 at night 5 rising to ×1.12 at 12). They now field
the tier-2 body of every line instead — `grunt` → `grunt_t2` is ×1.36 HP and
×1.75 damage — with the spawn schedule held:

- **Groups.** Every group keeps its slot, `atMs`, role and `intervalMs` shape.
  A one-body group cannot be re-tiered without moving its budget by ≥10% (a
  tier-2 body is worth 1.1–1.6× the base at the same count), so the single
  bodies — the night-5 javelineer, siege and reaver, night 7's charger, lobber
  and ward, and so on — keep the base row. That is the only place a base body
  survives after night 4.
- **Counts.** `count` absorbs the swap at each group's share of the old
  challenge, so the tiered wave fields ~24% fewer, individually heavier bodies
  (5: 34 → 26 bodies, 12: 54 → 43). The shipped counts are newer: `#487` nudged
  5–8, and Config Studio exports since have re-authored 7–12.
- **Windows.** `intervalMs` shrinks with the count to hold the group's spawn
  span; the pass left `atMs` alone, so the night's shape is unchanged. Those
  later exports retimed 5–12 along with the counts.
- **Budget.** Rounding to whole bodies leaves the night off its old total, so
  one body is nudged on the chaff line. Every night lands within 1.1% of its
  factored twin's summed challenge and within 0.04 of its challenge ÷ reward.

| night | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|
| challenge, factored | 332 | 293 | 300 | 388 | 441 | 554 | 596 | 609 |
| challenge, tiered (30 Nov) | 330 | 291 | 303 | 387 | 441 | 550 | 600 | 610 |
| challenge, shipped | 316 | 334 | 386 | 405 | 497 | 675 | 909 | 930 |
| bodies, factored | 34 | 29 | 29 | 35 | 41 | 51 | 54 | 54 |
| bodies, tiered (30 Nov) | 26 | 21 | 22 | 26 | 31 | 38 | 42 | 43 |
| bodies, shipped | 27 | 25 | 30 | 32 | 38 | 49 | 63 | 82 |
| /gold, factored (30 Nov rewards) | 4.46 | 3.50 | 3.05 | 3.12 | 2.90 | 2.50 | 2.54 | 2.27 |
| /gold, tiered (30 Nov rewards) | 5.06 | 4.10 | 3.54 | 3.62 | 3.33 | 2.88 | 2.90 | 2.55 |
| /gold, shipped | 1.66 | 1.67 | 1.61 | 1.63 | 1.47 | 1.65 | 1.84 | 1.52 |

`/gold` is `priced ÷ reward` throughout: the `(30 Nov rewards)` rows use the
rewards then in force, and the `shipped` rows are the live curve (`waves.json`)
at today's rewards. [ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md) carries the same
curve.

At that pass ranged share moved ≤1.3 points and siege ≤1.2, keeping both
inside 8–14%, and raw HP fell 0.6–10% (night 8: 2,854 → 2,823; night 5:
1,731 → 1,554) because the price trades HP against damage: the
budget is what is held, not the HP line. Nights 1–4 never had a multiplier and
read the same. The shipped mix and pools have moved since (table above,
[WAVES.md](./WAVES.md)).
This is an authoring change, not a measured one — the next `mode=fights` run
is the arbiter, and `docs/sim-baselines/economy.json` is stale until the bands
are re-recorded.

### The tier-2 price: split dropped, concentration priced (30 November 2026)

The real-fight replay of nights 5–12 (648 fixed-step fights on the 30 Nov counts; the
baseline file now records the shipped-count replay, see
[sim-baselines/fights-nights-5-12.md](./sim-baselines/fights-nights-5-12.md))
settled where the price is wrong. Nights 7–10 win 63 / 59 / 69 / 68% where the
factored waves won 93 / 93 / 94 / 94% — at the same challenge, on the same
spawn schedule, for the same reward. The two runs differ in one thing:

| night | bodies | total HP | total damage | challenge | real win |
|---|---|---|---|---|---|
| 7 | 29 → 22 | 2,142 → 2,065 | 270 → 263 | 300 → 303 | 93 → 63% |
| 8 | 35 → 26 | 2,854 → 2,823 | 341 → 323 | 388 → 387 | 93 → 59% |
| 9 | 41 → 31 | 3,182 → 3,111 | 391 → 370 | 441 → 441 | 94 → 69% |
| 10 | 51 → 38 | 3,860 → 3,704 | 495 → 472 | 554 → 550 | 94 → 68% |
| 11 | 54 → 42 | 4,315 → 4,290 | 542 → 515 | 596 → 600 | 83 → 70% |
| 12 | 54 → 43 | 4,655 → 4,600 | 561 → 519 | 609 → 610 | 78 → 79% |

That table is the 30 Nov pair's; the shipped counts have moved since (the
table above and [WAVES.md](./WAVES.md) are live). Replayed on the shipped counts, nights 5–12
win 97 / 90 / 97 / 93 / 97 / 93 / 97 / 90% (240 fights, ten `diverse` builds): the pass that
raised the counts also roughly doubled the rewards, and what that gold buys outweighs the
heavier waves.

Fewer, individually heavier bodies at a *lower* HP and damage total was the
harder night, by 25–34 points at nights 7–10.

**The axis split is dropped.** `cost^0.4 · pressure^0.6` was in the tree for a
day and the measurements do not support it. It was written against "a tier-2
body carries 1.36× the HP but 1.75× the damage"; on the authored rows only
`grunt_t2` reaches 1.75×, and the line is HP-heavy — HP ×1.18–1.49 across all
twelve tier-2 rows, damage ×1.0–1.50 on eleven of them. Weighting damage harder
therefore lowers the price of exactly the bodies that got heavier:

| body | cost | press | even | 0.4 / 0.6 | Δ |
|---|---|---|---|---|---|
| grunt_t2 | 13.64 | 18.88 | 16.05 | 16.58 | +3.3% |
| skirmisher_t2 | 7.27 | 20.43 | 12.19 | 13.51 | +10.9% |
| reaver_t2 | 16.00 | 26.46 | 20.58 | 21.64 | +5.1% |
| javelineer_t2 | 5.82 | 9.54 | 7.45 | 7.83 | +5.1% |
| slow_siege_t2 | 24.55 | 11.20 | 16.58 | 15.33 | −7.5% |
| ward_t2 | 25.45 | 11.10 | 16.81 | 15.47 | −8.0% |
| bruiser_t2 | 69.09 | 11.43 | 28.10 | 23.47 | −16.5% |

At night level it moves the four nights that got *harder* the wrong way — 5–12:
330 → 343, then 291 → 285, 303 → 297, 387 → 374, 441 → 428, 550 → 539, 600 →
582, 610 → 586, which is −2 to −4% on nights 7–12. There is also nothing to
calibrate it against: the counts were authored at 0.5 / 0.5, so both runs sit at
equal price by construction and the pair carries no axis information at all.
`challenge` is `sqrt(cost · pressure)` again; the finding below is what the day
bought.

**The concentration is priced.** The sum is linear in the body count and the
measured difficulty is not: the swap cut bodies 20–28% on every night and cost
25–34 points where it was felt. A night's price is now its summed body price
times `(30 / bodies)^0.5` — the quadratic-mean ratio rather than the sum,
anchored at a mid-campaign body count (`BODIES_REF`, `CONCENTRATION_EXP`) — so
the same budget in fewer, heavier bodies costs more.
[ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md) shows it per night as `conc`,
`priced` and `/gold`:

| night | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 |
|---|---|---|---|---|---|---|---|---|
| bodies | 27 | 25 | 30 | 32 | 38 | 49 | 63 | 82 |
| challenge | 316 | 334 | 386 | 405 | 497 | 675 | 909 | 930 |
| conc | ×1.05 | ×1.10 | ×1.00 | ×0.97 | ×0.89 | ×0.78 | ×0.69 | ×0.60 |
| priced | 333 | 366 | 386 | 392 | 442 | 528 | 627 | 563 |
| /gold | 1.66 | 1.67 | 1.61 | 1.63 | 1.47 | 1.65 | 1.84 | 1.52 |

On the 30 Nov pair's own counts the tiered nights priced +16 / +16 / +15 /
+15 / +14 / +12% over their factored twins on nights 7–12: the swap's average
cost, paid on every night. The table above is the shipped curve.

What it does not do is reproduce *which* nights paid it, and that is worth
stating rather than hiding. The measured cost was not uniform — 25–34 points at
7–10, 0–13 at 11–12 — while the count cut was 20–28% everywhere, so the
exponent is a shape, not a fit: the two runs moved price and count together,
which leaves one degree of freedom and no way to separate the level from the
slope. The counter-example is that pass's night 6 — 21 bodies, the fewest of the
run, and a 90% win rate — which `conc` called the second-hardest night of the
campaign. The measured curve is non-monotone (75 / 90 / 63 / 59 / 69 / 68 / 70 /
79%), and no smooth term in count, HP or damage follows it, so the price carries
the level of the swap and the next `mode=fights` run has to settle the shape.
The `/gold` line is the part that improved at the rewards then in force: the
straight sum (`challenge ÷ reward`) read 3.0–4.7 across nights 5–12 and its
bottom two were nights 7 and 12 (3.03, 3.05) against a measured 63% and 79%;
charged for concentration it read 2.55–5.06 and its bottom three were 10–12
(2.88, 2.90, 2.55), the end of the ladder that measures easiest (70% and 79%
at nights 11–12). Night 7 still read mid (3.54) at 63%. `#487` has since raised
every reward, which lowers the whole column; the table above is the shipped
reading.

The pass changed no `challengeRating` in `enemies.json`, nor any night's
counts or reward. The Δ column still answers "which tier-2 rows are
under-authored against their own class" (grunt_t2 −0.4, sentry_archer_t2 −5.4,
reaver_t2 −35.0); re-pricing those is still open, and the counts re-authored
since on 7–12 need a fresh `mode=fights` run to show where they land.
`docs/sim-baselines/economy.json` is stale until the bands are re-recorded.

### Composition in the power model

Two nights with the same HP and damage totals are not the same fight when one
is all melee chaff and the other shoots over the wall. `waveDifficulties` now
records a `NightComposition` per night — today just `rangedDamageShare`, the
share of the night's player damage spawned by bodies with a ranged kit or the
`rangedHybrid` behaviour — and `nightPressure` prices it. Only the share the
model prices is recorded: a field nothing charges for would be a claim the win
chance never sees.

```
threat = totalDamage × (1 + rangedThreat × rangedDamageShare)
```

`NightPressure.threatDamage` is that number, and it is what the defence ratio
divides by, so composition reaches the win chance. `rangedThreat` is signed
and searched by `fit` (−1 … 2): positive means reach makes a night harder than
its bare total (ranged bodies cannot be body-blocked), negative means the
ranged line is cheaper to answer than the melee it replaces. The default is
0 — unidentified, not measured: no scored fight has run with the knob off
zero. It sits in the interior of its grid, so a fitted 0 means "the sample
cannot see it" rather than "the search started at the floor".

The `rangedThreat` isolation sweep
([sim-baselines/sweeps/rangedThreat-15-20.md](./sim-baselines/sweeps/rangedThreat-15-20.md))
reads identically at 1, 1.5, 2 and 2.5, and that is a property of the model it
was pinned at, not of the sample. The nights it played do carry a ranged mix —
`rangedDamageShare` is 0.135 / 0.147 / 0.148 on nights 20 / 19 / 18 and 0.11–0.25
across 8–20 — and the knob is read: 19% more threat (1 → 2.5 on night 18) moves
that night's `threatDamage`. But `threatDamage` reaches the win chance through
the defence ratio (`incoming`, `refuseHp`, the survivor heals) and, on a build
carrying Stolen Frame, the reflected DPS added to the offence side. The sweep
pinned `DEFAULT_POWER_MODEL`, whose `defenceWeight` is 0, so the defence ratio
entered as `defenceRatio ** 0` and the whole defence channel was multiplied
away: predictions across all 180 fights moved 0.7 points end to end and log loss
by 0.00004 — identical at three decimals. Log loss cannot see a shift that small
on a sample whose prediction is already level with its real rate (76.6% vs
76.7%), so a flat curve is "this model cannot identify the knob", not "the knob
does nothing". Sweep a defence-side knob (`rangedThreat`, `threatScale`,
`crowdControl`, `exposure`, the survivor terms) on a model with
`defenceWeight` > 0, and read the prediction spread: `sweep` now names the model
it pinned and prints a **Flat curve** note when no value moves the prediction by a
full win point.

Both sweeps were re-run that way — a `sim.yml` dispatch's `model` input now
reaches `sweep` as `--model` — on the rejected refit
(`sim-baselines/power-model-refit-2026-12-04-rejected.json`: `defenceWeight` 0.3, `rangedThreat` 2,
`offenceWeight` 0), over the same nights 15-20 sample (train on nights >= 18,
held out on 15-17; 90 fights each). The curves move:

- `rangedThreat`
  ([sim-baselines/sweeps/rangedThreat-defence0.3-15-20.md](./sim-baselines/sweeps/rangedThreat-defence0.3-15-20.md))
  takes the predicted win chance from 29% at 0 down to 24% at 3 (train; 37% to
  32% held out), log loss 1.333 to 1.451, so 0 is the best value tried.
- `threatScale`
  ([sim-baselines/sweeps/threatScale-defence0.3-15-20.md](./sim-baselines/sweeps/threatScale-defence0.3-15-20.md))
  takes it from 39% at 0.6 down to 18% at 1.4 (47% to 25% held out), log loss
  1.017 to 1.709, so 0.6 is the best value tried.

So on a `defenceWeight` above 0 the knobs are identified: 5 and 21 prediction
points end to end, not the 0.7 a `defenceWeight` of 0 allowed. Two caveats read
with them. That fit has `offenceWeight` 0, which erases offence the way 0
erases defence, so it scores this sample (which really wins 91% of nights 18-20)
at 25-39% and therefore wants the least threat it can get: both optima are the
bottom of the range swept (0 and 0.6), a boundary read rather than a settled
value. A model with offence live, or a `threatScale` sweep below 0.6, would say
where the interior optimum is. The older `-15-20` sweeps on the shipped model
stay as the record of what that model could not see.

That is what the wide sweeps do. Both pin
[`power-model-all-weights-15-20.json`](./sim-baselines/power-model-all-weights-15-20.json),
the rejected refit with `offenceWeight` moved to 1.3 — the held-out best of the
`offenceWeight` sweep above (0.484, against 0.492 at 1.0) and the shipped
model's fitted offence weight — so offence 1.3, defence 0.3 and wall 0.8 all
enter the power ratio and no channel is raised to the zeroth power. The file is
not a joint refit, and says so: the 720-fight search left offence at 0, so the
offence level, which sets the prediction level, comes from the sweep on these
same nights. Same nights 15-20 sample, train on nights >= 18.

- `threatScale` 0.05–1.5
  ([sim-baselines/sweeps/threatScale-all-weights-15-20.md](./sim-baselines/sweeps/threatScale-all-weights-15-20.md))
  has an interior minimum: train log loss 0.268 at 0.05, 0.235 at 0.2, 0.237 at
  0.3, 0.290 at 1 and 0.324 at 1.5, with the predicted win chance 99% at 0.05
  falling to 84% at 1.5 against a real 92%. Held out the minimum sits higher, at
  0.5–0.6 (0.181 and 0.180, against 0.196 at 0.3 and 0.194 at 1), so the two
  sides bracket 0.2–0.6 and neither optimum is on the edge of the range.
- `rangedThreat` -2–2
  ([sim-baselines/sweeps/rangedThreat-all-weights-15-20.md](./sim-baselines/sweeps/rangedThreat-all-weights-15-20.md))
  is nearly flat even with every weight live: prediction 90% at -2 to 88% at 2,
  log loss 0.279 to 0.290, the train minimum at -2 (0.279) with a small interior
  bump at -0.25 (0.318), and held out -2 and 0 tie at 0.184. Negative values do
  not run away, so the knob is read but the fights barely separate its values: a
  13–25% ranged share moves only part of the threat term.

So the boundary read was the `offenceWeight` 0 fit's level, not the knobs: once
offence enters, `threatScale` has a minimum inside the range on both sides of
the split, and `rangedThreat` is a knob this 180-fight sample cannot resolve in
either direction — two win points and 0.011 log loss end to end.

The joint refit explains the hybrid. `sim.yml`'s `refit` on the same 180 fights
(train nights >= 18, held out 15-17), with every knob free except `crowdControl`
pinned at 0, leaves `offenceWeight` free and records
[`power-model-joint-refit-15-20.json`](./sim-baselines/power-model-joint-refit-15-20.json)
(`.md` is that model scored on the same fights). Offence stays live and lands on
the top of its grid — `offenceWeight` 1.6, `defenceWeight` 0, `wallWeight` 0.2 —
with train log loss 0.154 against the start model's 0.404 and held out 0.266
against 0.303. So this sample does not want offence at 0; the 720-fight fit's 0
is that sample's collinearity, not this one's. It does not keep the ratio either:
offence takes the whole of it, defence falls to the bottom of its grid, and
`threatScale` follows to its floor (0.02) — where a defence-side knob goes once
the defence ratio is raised to the zeroth power, because the fit cannot tell
"more threat" from "less offence weight" on gear-heavy nights. Held out, the
joint fit is worse than the pin on the same fights (0.266 against 0.194 at
`threatScale` 1), so it buys its better train loss on the harder nights by
fitting the level it sees there, and the pin's live defence is what keeps the
earlier nights priced.

The two sweeps re-run on that fit say how much of the ratio is left for them.
`rangedThreat` -2–2
([sim-baselines/sweeps/rangedThreat-joint-refit-15-20.md](./sim-baselines/sweeps/rangedThreat-joint-refit-15-20.md))
is exactly flat: 93% predicted on train and 94% held out at every value, log
loss 0.154 and 0.266 to three decimals, and `sweep` prints its **Flat curve**
note — `rangedThreat` enters the win chance only through the defence ratio, and
`defenceWeight` 0 raises that ratio to the zeroth power. `threatScale` 0.05–1.5
([sim-baselines/sweeps/threatScale-joint-refit-15-20.md](./sim-baselines/sweeps/threatScale-joint-refit-15-20.md))
still moves a little, because it also scales the wall term the fit keeps at 0.2:
prediction 93% to 90% on train and 93% to 91% held out, log loss 0.159 to 0.162
with a 0.184 bump at 0.3, held out 0.266 at 0.05 against 0.251 at 1. That is 3
prediction points on train and 2 held out, where the pin moved 15 and 8;
`rangedThreat` moves 0 here against 2 on the pin. The same 180 fights resolve
the knob when defence is priced and barely see it when offence is. The joint
fit's own `threatScale` 0.02 sits below the sweep's first value, which is where an unidentifiable knob
ends up, not a measured optimum.

`sim:fights report` (and so the refit Markdown) now prints a **residual**
column next to predicted and real, per night, per strategy and per cell, plus
the overall bias and the mean absolute residual: the sign of the miss is what
says whether the model is mis-levelled or mis-shaped.

### Night trim (16 December 2026)

The 560-fight real-fight report on the pre-trim data (nights 7–20, 40 fights a
night, eight builds) put nights 9, 10, 11 and 14 furthest below the model
(night 8 was next at +11 points, on a 73% real win rate, so it was left alone):

| night | predicted | real | residual | night factor | bodies | summed CR | est. real after |
|---:|---:|---:|---:|---:|---:|---:|---:|
| 9 | 79% | 57% | +21 pts | ×1.68 | 52 → 39 | 1,056 → 784 (−26%) | ~71% |
| 10 | 75% | 45% | +30 pts | ×1.91 | 72 → 44 | 1,393 → 833 (−40%) | ~70% |
| 11 | 81% | 68% | +14 pts | ×1.42 | 89 → 76 | 1,786 → 1,521 (−15%) | ~75% |
| 14 | 89% | 78% | +12 pts | ×1.51 | 98 → 86 | 2,299 → 2,009 (−13%) | ~82% |

The cuts use the night fit: scaling a night's totals by `r` moves its log-odds
by `coupling × ln(1/r)`, with coupling 2.0. The four cuts aim the real rates at
the 70–82% band of the nights either side (night 8 is 73%, night 12 is 75%,
night 15 is 83%). The new rates are estimates: they hold each measured night
factor fixed and assume body counts scale the night's totals. Rewards and group
start times are unchanged; each trimmed multi-body group's spawn interval is
stretched so its last spawn stays at the old time. The cuts make both real and
model fights easier but do not remove the model's night factor, so the next
`mode: fight-model` replay is needed to measure the new win rates. The committed
`sim-baselines/` reports were not rewritten. In a 20-run-per-strategy, seed-1
economy-sim check (all 30 strategies), the median model win chance at nights 9
and 10 rises from 86% and 85% to 90% and 89%, while nights 11 and 14 stay near
92% and 95%.

That trim was never merged before the 22 December 2026 rebuild replaced nights 5–25,
so it was re-applied on top of the rebuilt waves: each spawn group on nights 9, 10, 11
and 14 is cut by the same share the trim cut the original group it came from, and a
group split across two tiers shares the cut. Bodies go from 46, 62, 74 and 75 to 36,
41, 63 and 64, and each night's `challenge` in `docs/ENEMY_CHALLENGE.md` falls by 24%,
34%, 15% and 13%. The cuts land short of the original 26% and 40% on nights 9 and 10
because the rebuild had already brought several of their groups down to one or two
bodies. Trimmed multi-body groups again stretch `intervalMs` so their last spawn stays
put. A new `mode: fight-model` replay is needed to measure the resulting win rates.

## What the December runs say

Four earlier runs answer most of the balance questions without another
sim: the 420-fight `crowdControl` sweep, the Kairos sweep
(`docs/sim-baselines/kairos-sweep.json`, 60 runs × 38 variants), the tree-order
sweep (`order-sweep.json`, 60 runs × 27) and the 18–20 perturbation
(`perturb-wall-18-20.md`, 54 fights). Both sweeps use the `power` win model, so
their `win %` and `power` columns are **model output**, not observed fights;
the loss counts and gold columns are the sim's own results.

**Tree order is the biggest lever, larger than any spend choice.** The
tree-order sweep pairs the same second tree with a different first tree, which
is the clean comparison:

| First tree | Second tree | Losses / run (p50) | Final power ratio (p50) |
|---|---|---|---|
| Blade | Kairos | 4 | 4.02 |
| Bone Choir | Kairos | 12 | 1.26 |
| Blade | Bone Choir | 3 | 5.76 |
| Bone Choir | Blade | 4 | 5.09 |
| Blade | Destruction | 1 | 20.8 |
| Bone Choir | Destruction | 2 | 17.0 |

Same nights, same prices: Blade ahead of Kairos loses 4 runs where Bone Choir
ahead of it loses 12, and `order-blade-destruction` loses one run in sixty.
Every night of that sweep is flagged too easy, i.e. those builds are stronger
than the nights; the Kairos sweep, from weaker profiles, shows the same shape
without the flag: `kairos-blade-*` lines lose 2–4 runs where Kairos-first lines
lose 6–16. (Its `kairos-after-blade` / `-after-bone` rows are plain Blade or
Bone Choir plus Kairos' bar and bombs, not a capped second tree — read order
from the order sweep.)

**Spending is mandatory; after the wall, where it goes is nearly free.**
`kairos-frugal` never buys, earns the most of any line (21,098), ends holding
22,230 and loses 40 runs, finishing only 83% of campaigns. Every one of the
other 64 lines pays exactly 3,020 for walls (p50), so the wall is a flat entry
fee, not a dial. Gear spend ranges 5,148–10,106 and does not sort the losses on
its own (`kairos-fort` spends 5,148 and loses 6; `kairos-saver` spends 5,281 and
loses 16); what the cheapest-loss lines share is that they bank early
(`order-blade-destruction-investor` is short of the best upgrade on 17% of town
visits, `kairos-blade-investor` 21%) against 49% for `kairos-saver`: income is
the constraint, not choice.

**Spell bars and gear focus are noise.** Losses by bar: fire 9, lightning 11,
frost 11, mixed 9, no bar 10, no bombs 7 — all inside the range the gear- and
tank-leaning Kairos lines span (12–16). No bar choice buys a night.

**Losses are wall falls, and armour does not answer them.** 200 of the 209
losses in the refit replay fell the wall (the player died 9 times), and 75–96%
of each line's losses come in a night's last spawn group: lines lose to the
final push, not to being overrun early. The paired nights 18–20 replay (54
saves, all 54 reproduced) wins 93% and no covariate moves it: armour ×0.8 wins
89% and ×1.25 93%, wall ×1.2/1.4/1.6 all 93%, every paired Δ slope +0.0. On a
geared build those three nights are simply not lost.

**`crowdControl` is unidentified** — the sweep above cannot separate 0 from
0.3, and the paired control-swap replay points the other way (25% uptime wins
96% against the 93% baseline; paired Δ +2.8 ± 3.2 win points, z 0.9, 2 pairs
won and 0 lost). A null result, not evidence control is worthless.

**The model does not discriminate on this content.** The rejected refit
predicts 37% against a real 97% (1,260 fights), log loss 1.021 against the 0.13
a constant at the real rate would score; the shipped model on the refreshed
nights 5–12 replay predicts 79% against 98% won (720 fights), log loss 0.269
against 0.10. Both are worse than a constant, so read the model's win chance as
a level, not a ranking.
Read `finalPowerRatioP50` as the state at the moment a run ended, not as a
comparison across lines: a coin window or a live bomb multiplies it (the wager
lines read 254–458, `order-blade-destruction` 17–28).

### Nights 18–20

Both night curves flag 18–20. The Kairos one — the weaker build family, so the
honest reading — sits at ratio 1.21–1.69 through 13–17, then jumps to 2.24 at
18, 2.53 at 19 and 2.14 at 20, with the model's win chance rising from 55–63%
to 68–72%. The waves themselves do not get easier:

| Night | Groups | Enemies | Total HP | Total damage | Spawn span | Required DPS | Gold | Elite HP share | Required DPS per gold |
|---|---|---|---|---|---|---|---|---|---|
| 13 | 18 | 99 | 10,723 | 1,217 | 42 s | 123 | 400 | 0.38 | 0.307 |
| 14 | 18 | 107 | 11,624 | 1,337 | 46 s | 128 | 500 | 0.38 | 0.256 |
| 15 | 20 | 128 | 15,483 | 1,693 | 49 s | 165 | 600 | 0.41 | 0.275 |
| 16 | 20 | 146 | 20,190 | 1,972 | 53 s | 206 | 700 | 0.47 | 0.294 |
| 17 | 21 | 140 | 21,422 | 2,228 | 55 s | 214 | 800 | 0.41 | 0.268 |
| 18 | 24 | 184 | 30,644 | 3,032 | 59 s | 295 | 1,000 | 0.45 | 0.295 |
| 19 | 23 | 211 | 36,436 | 3,454 | 62 s | 341 | 1,500 | 0.46 | 0.227 |
| 20 | 27 | 275 | 51,729 | 4,769 | 65 s | 470 | 2,000 | 0.50 | 0.235 |

(Total HP, damage and required DPS are `NightDifficulty`'s own sums: HP over
the spawn span plus `graceSec` 45. Required DPS rises every night, ×1.38, ×1.16
and ×1.38 at 18/19/20.)

The reward curve is what moves out of step: 17 pays 800, 18 pays 1,000, 19
pays 1,500 and 20 pays 2,000, so the last three nights pay 44% of the whole
campaign's 10,210 night gold while required DPS per gold falls from 0.26–0.30
(14–18) to 0.23 and 0.24. Night 19 is the outlier: +50% gold for +16%
required DPS and +14% damage. That is a 15–18% price cut on the two nights where
gear power compounds hardest.

What does *not* escalate is the roster. All eleven tier-3 bodies are already
in play by night 13 and 18–20 only add count and tighten intervals (the spawn
span grows 55 → 65 s while HP grows ×2.4); there is no boss stage and no new
enemy. The tier-3 sentry archer exists in `enemies.json` and is in no wave at
all, so there is an unused late-night body to spend that extra HP on.

How much of the flag is real? More than the model alone. The paired 18–20
replay wins 93% of 54 saves (94%, 89%, 94% by night) and neither armour, wall
HP nor the control swap moves it, so a geared build clears those nights; the
wide 4 December sample was harsher (84%, 76%, 79% over 90 fights a night), but
both agree the last three nights are the cheapest required DPS per gold in the
late campaign — every night from 10 to 18 sits at 0.25–0.31. The ratio jump is
therefore a spend curve, not a wave curve, and it is testable in one dispatch:
run the Kairos sweep with `sets: waves.19.rewardGold=1000,waves.20.rewardGold=1200`
and see whether the ratio at 19–20 falls back into the 13–17 band. If it does,
the lever is the reward table (19 especially, 1,500 → ~1,300 puts required DPS
per gold back at 0.26) rather than more HP; if it does not, the waves need the
thing they currently lack — sentry archers, elites or a boss stage at 18–20.

## Reading the output

- **Economy-only metrics** (most useful with `--win-model fixed`, where the
  win chance no longer depends on gear, so gold flow is isolated):
  - **purchasing power** – gold on hand entering town ÷ the median shop
    price. 1 means the income can buy a typical item, 2 means two of them.
  - **deficit %** – town phases where the best available upgrade cost more
    than the gold on hand: how often income, not choice, is the constraint.
    `deficitGold` is the size of that shortfall on deficit nights.
  - **forgone score** – the score the best unaffordable upgrade would have
    bought: the counterfactual purchase left on the table.
  - **late losses %** – share of losses that fell in the night's last spawn
    group (see the staged fight above); high values mean players are dying to
    the final push rather than being overrun early.
- **Strategy table** – medians (p10–p90): nights played incl. repeats,
  losses, gold earned from nights, gold from sales, spend on wall / gear /
  potions / shop levels / rerolls, final trader and blacksmith level, nights
  flagged too easy / too hard, gold banked at the end, final average equipped
  ilvl, final power ratio vs the last night, and where final equipped gear
  came from (drops / trader / blacksmith %), and gold from trader buy
  requests (`requestGold`, `requestsFilled`).
- **Per-night table** – per night: reward, enemy HP, % of runs reaching it,
  mean losses there, gold banked/spent, wall level, avg ilvl, DPS, EHP, power
  ratio p10/50/90, win %, % of shop items affordable on entering town, and the
  flag (median ratio ≥ `--easy` ⇒ too easy, < `--hard` ⇒ too hard).
- **Charts** – gold banked over nights, power vs difficulty (ratio 1 line),
  rarity mix of equipped gear, shop affordability.
- **Blacksmith prices** – each blacksmith item's price in "nights of pay" at
  its unlock night.

## Comparing against the old balance

`docs/sim-presets/pre-shop-upgrades.json` puts back the numbers from before
the shop-upgrade rebalance (sell-back 50%, lost nights pay 25% and drop up to
1 item, night 10 reward 150, old potion / bomb / late blacksmith prices) and
turns shop upgrades off. Run both with the same seed to compare:

```bash
npm run sim:economy -- --overrides docs/sim-presets/pre-shop-upgrades.json --out sim-output/before
npm run sim:economy -- --out sim-output/after
```

## Fixed-seed bands

`docs/sim-baselines/economy.json` stores the headline numbers of a known seed
(60 runs, seed 1): finish %, nights played, losses, gold earned / sold, spend
on gear and walls, banked gold, item level, power, deficit %, purchasing power,
late-loss % and the nights flagged too easy / too hard. Because the sim is
seeded, a move outside a band means the balance or the sim changed, not luck.

```bash
npm run sim:bands                                    # advisory check
npm run sim:economy -- --runs 60 --seed 1 --quiet --write-bands docs/sim-baselines/economy.json   # without --band-seeds this drops the fitted tolerances (see Tolerances)
```

**The sim never gates a change.** Its Vitest suite (`src/sim/**/*.test.ts`,
`npm run test:sim`, config `vitest.sim.config.ts`) is outside `npm test` and
`npm run verify`, so a balance move — a new affix, extra affixes per rarity, a
price tweak — cannot break the build. A red sim suite means the sim noticed
the balance changed: read the failure, decide whether that is the change you
meant, and move on. Tests of game behaviour that must not drift belong in the
normal suite instead.

`npm run sim:bands` exits 1 when a metric leaves its tolerance and prints
every drift. **No workflow runs
it (or any other sim script):** the sim is opt-in and only runs when someone
explicitly asks for a balance check. Run it locally, then inspect the report
and the drift list rather than treating it as a gate. Bands are per strategy,
so a change that only touches one strategy still shows up with its own name.

**Tolerances.** Each strategy's metric carries its own allowed drift in the
band file's `tolerances`, fitted from seed noise: the same 60-run sim on seeds
2–20 (`tolerancesFrom.reseeds`), and the tolerance is the largest
|seed k − seed 1| seen, rounded up to three significant digits. With 19
reseeds, about 1 seed in 20 would land further out, so a drift past the
tolerance is bigger than reseeding moves that number roughly 95% of the time.
A metric no reseed moved (for example finish % for a strategy that always
finishes, or wall spend for most strategies) gets 0, so any move is flagged.
19 reseeds is a thin sample for a 95% bound: one unusual seed sets a
strategy's tolerance. The per-metric `abs` / `rel` rules in `bands.ts` apply
only to a metric with no fitted tolerance. Refit after a deliberate change:

```bash
for s in $(seq 1 20); do npm run sim:economy -- --runs 60 --seed $s --quiet --jobs 8 --out sim-output/seeds/s$s; done
npm run sim:economy -- --runs 60 --seed 1 --quiet --jobs 8 --out sim-output/bands \
  --write-bands docs/sim-baselines/economy.json \
  --band-seeds $(seq -s, -f sim-output/seeds/s%g 2 20)
```

Re-recorded on **31 December 2026** after the halfway joint refit (see
"Halfway joint refit (31 December 2026)"), with the same 31 strategies, seed
**1**, 60 runs, 25 nights and reseeds **2–20** for the tolerances. Against the
#1092 bands, seed-1 values changed for all 31 strategies, and 126 metrics were
outside the previous bands. Median nights played: frost-caster 31 → 29,
spell-caster 31 → 32, lightning-caster 31 → 32, fire-caster unchanged at 29,
and no-spend 69 → 83. No-spend's finished share fell 76.7% → 70%. Across all
strategies the mean nights played fell 30.71 → 30.65, mean losses 5.71 → 5.65,
mean earned gold 25,026 → 24,847 and mean deficit 20.67% → 19.96%.

Re-recorded on **31 December 2026** after #1042 set the caster offsets to
frost −2.622, fire −1.707, lightning −2.102 and spell −1.003, with the same
31 strategies, seed **1**, 60 runs, 25 nights and reseeds **2–20** for the
tolerances. Against the earlier 31 December bands below, only the four casters'
seed-1 values changed: spell-caster's median nights played fell 36 → 31 and
losses 11 → 6, frost-caster's rose 28 → 31 and 3 → 6, and lightning-caster's
fell 32 → 31 and 7 → 6; fire-caster stayed at 29 nights and 4 losses. Across
all strategies the mean nights played fell 30.81 → 30.71, mean losses
5.81 → 5.71, mean earned gold 25,073 → 25,026 and mean deficit 20.88% → 20.67%.

Last fitted on **31 December 2026** on the shipped tuned power model
(move-cast bar budget, refitted caster and tank/survivor offsets, destruction /
gear-first / walls-first offsets, frost-caster steepness 1.35, weights
1.3 / 2.17 / 0.84, no wall gate), with the commands above (seed **1**, 60 runs,
25 nights, reseeds 2–20); tolerances were refit from reseeds **2–20** on the
same command. The roster now has 31 strategies: `adventurer` joined since the
16 December bands. Headline shifts against the 16 December bands (31 rows now,
30 then; the median final power ratio over the same 30 is 333): the median
final power ratio rises 65 → 359, mean nights played falls 32.5 → 30.8, mean
losses 7.47 → 5.81, mean deficit 22.1% → 20.9%, mean earned gold
24,848 → 25,073, mean easy nights 22.1 → 23.6 and mean hard nights
0.4 → 0.65. Mean finished pct is 99.2%: no-spend finishes 77% of runs (median
69 nights, 44 losses; 14 hard nights) while every other strategy finishes
100%, including the new adventurer row (100%, 26 nights, 1 loss). The higher
defence and wall weights lift the power-ratio scale on most rows (balanced
162 → 704, walls-first 157 → 840, frost-caster 21 → 231; destruction rises
only 41 → 51). The earlier 16 December fit had matched the 10 December stamp
with trader **L4**, structure re-price, and talent-candidate fixes. Older
paragraphs below describe the 9–10 December fits before this tolerance pass.

Tolerances are sized from the 9 December 2026 refit data, not picked by hand:
adding runs to the same seed moves a strategy's median by up to 4 nights and
~20% of its final power ratio, so a band tighter than that fires on reshuffles
instead of on balance. **Pooled** checks sit on top of the per-strategy ones:
the mean over every strategy (and the median power ratio) at a much tighter
tolerance, because twenty-seven medians average out. That is what catches a
shift that moves everyone a little — a 2-night global slowdown spreads to
~0.5 night on the mean while every per-strategy band still passes. Pooled
numbers are recorded in the same file; a band file without them is compared
per strategy only.

Two limits to keep in mind when reading a drift list:

- **Censored strategies.** `nightsPlayed` and `losses` stop at the attempt cap
  (`nights × 4` = 80). In the refit five strategies (frost-caster,
  lightning-caster, kairos, survivor, wager) sit at the cap, so a change that
  makes them worse cannot move those numbers; only the finished % and the
  power ratio show it.
- **Neutral refactors still drift once.** The sim is process-independent but
  not change-independent: a refactor that reorders a roll or a tie-break
  reshuffles choices and moves medians by the amounts above. Check the report
  before calling it a balance regression.

## Tuning workflow

1. Run the baseline (`npm run sim:economy -- --out sim-output/base`).
2. Try a change with `--set`/`--overrides` into another folder.
3. Compare the strategy tables and flags. When happy, make the change in
   `public/data/*.json` and re-run.
