# Items: rarity and item level

How gear is generated, read straight from `src/gear/` (`itemGen.ts`, `loot.ts`,
`shops.ts`, `itemStats.ts`) and the data in `public/data/items.json`, `loot.json`
and `shops.json`. The economy sim's HTML report embeds the same summary
(`src/sim/economy/itemSystem.ts`); update both if the rules change.

## 1. Item level (ilvl): where it comes from

| Source | Item level | Rarity weights | Price paid |
|---|---|---|---|
| Night won | night − 1..0 (`nightWon.min/maxItemLevelOffset`, min 1), 2–3 items at night 1 rising to 3–5 by night 20 (`rollsByLevel`) | `nightWon.rarityByLevel`, first item boosted by `firstRollRarityMul` | – |
| Night lost | night − 1..0 (min 1), **0 items** (`nightLost.maxRolls` 0) | `nightLost.rarityByLevel` | – |
| Trader | night − 1..+2 (L4: up to +3), 4 gear slots per restock (L4: 10 slots) | `shops.trader.rarityWeights` (30/40/25/5/0 at L0; better per level). Each gear slot picks a category from `typeWeights` (25% weapons / 60% armour / 15% jewellery), then a subtype (70/30 melee/ranged, 70/30 ring/trinket, equal armour slots); tier 4+ forces one jewellery slot. Jewellery bases span ilvl 1–28 with one authored base per ilvl 15–28. | 125% (L2 115%, L4 100%) |
| Blacksmith | the base's own `minItemLevel` (always common, no affixes), unlocked by `unlockNight` | – | 100% (L1 90%, L2 85%, L3 80%) |
| Blacksmith masterworks (upgrades only) | night + `stockItemLevelOffset` (L1 +0, L2 +1, L3 +2), 1–3 items per day | `shops.blacksmith.stockRarityWeights` | same as the blacksmith |

Item level controls three things: which bases can roll, which rarities are
allowed, and how strong affix values are. It also raises the price.

## 2. Rarity

1. **Weights.** Drops look up the `rarityByLevel` band with the highest
   `fromLevel` ≤ ilvl (bands are keyed by *item* level, not night). A rarity
   missing from the band has weight 0. A drop's **first item** multiplies the
   band by `firstRollRarityMul` (common ×0.5, magic ×1.5, rare ×2.5, epic and
   legendary ×3), so every drop leads with the better odds; the rest of the
   drop uses the band unchanged. The trader and blacksmith masterworks
   use their `shops.json` weights for the shop level (missing rarities are 0
   there too). Only when no weights are given at all is the `items.json`
   rarity `weight` used (60/28/9/2.5/0.5).
2. **Minimum item level.** Rarities above the ilvl are removed: rare needs 3,
   epic 6, legendary 8.
3. **Unique chance.** `uniqueChanceByRarity` gives each rarity a percent chance
   to be an authored unique *of that rarity* instead of a base plus affixes:
   magic 20, rare 25, epic 35, legendary 100. Common never rolls a unique.
   A unique fits when its `itemLevel` ≤ the ilvl and its base matches the rolled
   type; its item level is the rolled one (never below the unique's own level),
   and it keeps its authored stats and price. When the roll hits but no unique
   fits, the item stays a normal item of that rarity — the rarity is never
   traded down to keep it unique-only. A chance of **100** therefore means every
   roll of that rarity tries for a unique, and a guaranteed-unique rarity with
   nothing that fits still rolls a plain item of itself.
   **Roll source moves those odds.** `uniqueChanceBySource` is a
   multiplicative percent modifier applied to the rarity's chance after the
   roll is drawn: night drops are unchanged (0), trader stock rolls at +30% (a
   20% magic roll becomes 26%) and blacksmith masterworks at −50% (20% becomes
   10%, rare 25% becomes 12.5%, epic 35% becomes 17.5%). The result is clamped to
   0–100, and the trader's plain catalogue rows are commons, so the bonus only
   shows on its rolled stock and rerolls. The modifier changes only how often a
   rarity turns into a unique, never which rarity the item ends up as: the
   blacksmith's −50% can make a legendary unique roll miss, and that miss is a
   plain legendary, not a lower tier.

| Unique tier | Uniques | From ilvl | Price |
|---|---|---|---|
| Magic | 24 | 1–18 | 65–105g |
| Rare | 21 | 3–28 | 155–290g |
| Epic | 21 | 7–30 | 300–510g |
| Legendary | 24 | 8–30 | 390–660g |

Every row is in `public/data/items.json`; the tiers are deliberately bottom-heavy
because magic and rare uniques are what most nights actually roll. A unique
shows its own `itemLevel` in the tooltip for life, even though the item keeps
whatever level it rolled at (that level only gates which rolls can pick it).

A unique only rolls at its own rarity: a legendary roll can only pick a
legendary unique, an epic roll an epic one, and so on.

**A unique you already own never shows up again.** Ownership is the uniques the
save carries, worn or in the bag. Neither shop grid lists a unique you own, and
a night drop never rolls one. Both shop stocks are claimed against one set
before they refill (owned first, then the trader's rows, then the blacksmith's),
and a night's drops are claimed as they land, so one night cannot hand out two
copies either. A claimed unique is simply left out of the pool a roll picks
from: the roll keeps its rarity, base and affixes and comes back as a plain
item, so the stock row or the drop never disappears and a duplicate is never
handed out. Buying an offer is checked against the same set, so a stale
selection cannot hand out a second copy either, and buying a unique takes its
row out of the shop. Selling or salvaging an item frees its unique id again. A paid trader reroll rolls against the uniques the save owns and the
forge is showing, and heals only its own rows, so it can neither duplicate one
nor hide or reroll the forge's copy.

**The codex keeps the first find.** `save.discoveredUniques` maps a unique id to
the night it entered the save. `recordUniqueDiscovery` writes it at the one
point a unique is acquired: a night drop or a purchase. An id already in the
map keeps its first night, so a second copy never rewrites it, and selling the
item keeps the row found. The codex also counts uniques still in the bag, so an
older save still shows them. The Gear panel's **Uniques** tab lists every
authored unique: found first, then the higher rarity, then name. Its chip row
groups that list — All, one chip per rarity, and Missing — and each chip carries
its own count, so a player can see which tier is short and jump straight to what
is left. A locked row keeps its rarity, slot and night band: it names the nights
where the unique starts and stops rolling (`Nights 4–9`) and, while the current
night is in that band, says it can roll now, but never its name. Missing is a
target list ordered by the earliest gate. A found row and a found set piece say
where the unique is now (`Worn`, `In bag`, `Not owned`), a find from the
current night or the night just won carries a `NEW` badge, and a found set piece
opens its info card. A new codex entry shows a short toast on purchase and on
the night-end card. The Inventory Gear tab has its own filter chips above the
bag, and the hero stat sheet pages every row eight at a time.

**Sets pay once per run.** A codex set is a list of unique ids, and one unique
can sit in more than one set: Emberwake and Primal Reactions share two members.
A found card carries a line per set it belongs to (`Emberwake 3/5`), and the
line turns gold with `· paid` once that set's gold has been claimed. The reward
is paid at the acquire point that completes the set (a drop or a purchase), and
`save.claimedUniqueSets` keeps the ids that have paid, so a set pays once in a
run and the next run can pay it again. A save that finished a set before this
rule shipped is paid on its next unique find. The set lists live in
`src/gear/uniqueSets.ts`; they grant no stats and are never stored on an item.

Bramble Gloves (proc from a non-weapon slot) and Quickdraw Charm (all-spell
cooldown) were promoted from magic to rare by **moving rarity only**: their
stats and procs are unchanged, so they are still magic-sized stat lines and
sit at the bottom of the rare price band (155g and 225g under the §6 budget
rule). They also roll less often in practice, because rare rolls are a much
smaller slice of the drop bands than magic rolls. Quickdraw Charm's own gate of
ilvl 2 is below rare's minimum, so it still first appears on ilvl 3 rolls. Most magic uniques are plain-stat
items at two tier-1 affixes' worth each, so every slot has a magic unique
(rings and trinkets use one of their two slots) without adding procs to the
tier that shows up most; Emberglass Lens and Static Cuff are the deliberate
exceptions, statless reaction pieces at the top of the price band.

Signature mechanics the authored uniques cover (stats and procs resolve through
`itemStats.ts` / `gearProcs.ts`; the mechanic hooks are `gearMechanics.ts` /
`gearRuntime.ts`):

- **Slotted on-hit procs.** Procs come from every equipped item, not just
  weapons: bramble gloves bleed, the thunderhead hood stuns.
- **Two procs on one item.** Riftcleaver burns and stuns on the same hit.
- **All-spell cooldown.** `cooldownPct` on quickdraw charm and kingsguard
  plate shortens every spell, stacking with per-spell rolls under the 99% cap.
- **Named-spell damage.** Meteorheart's `spellDamagePct` for `meteor` only.
- **Weapon shape.** Widowmaker widens the swing arc (`meleeArcPct`); Longsight
  lengthens ranged reach (`rangedRangePct`).
- **Crit stats.** `critChancePct` / `critDamagePct` are plain modifiers on
  uniques too: Raptor's Hood, Hawkseye Visor, Duelist's Rapier, Crow's Bane
  and Assassin's Seal are built around them, and Glass Cannon, Long Watch,
  Widowmaker, Stormfingers and Headsman carry a crit row alongside their old
  stats. They add to the player's `player.json` base and cap through
  `statCaps` like any other flat stat (§5).
- **Gear mechanics** (see §9): thorns, aegis, spell echo, execute, momentum,
  wallbond and flurry are authored in a unique's `mechanics` list, and the
  Warbanner legendary grants the game's first tap-to-use active ability.
- **Element reactions.** Emberglass Lens (magic), Cinderweave Grips (epic) and
  Hoarfrost Idol (rare) read the states the spells already apply: a fire hit on
  a chilled or rooted enemy, or a frost hit on a burning one, deals bonus
  damage and stuns. The fire rows hold that bonus as a short damage window
  instead of boosting the reacting hit, because that hit is almost always a
  1.5-damage DoT tick. The reaction has its own per-enemy cooldown, so a fire
  DoT cannot stun-lock a slowed target.
- **Weapon meters and arcs.** Stormcaller's Loop (epic) counts weapon hits and
  arcs lightning to nearby enemies every fourth one. It is the first gear
  trigger that is neither a chance roll nor a kill.
- **Defence into offence.** Counterweight Charm (rare) and Graven Answer
  (legendary) bank counters when the player is hit (blocked hits count) and
  spend them for bonus damage on the next weapon hit, within a short window.
- **Kill detonation and passive auras.** Pyrekeeper (legendary) detonates a
  killed enemy for a share of its max HP, and Stormward Plate (legendary) plus
  Static Cuff (magic) pulse elemental damage around the player on a timer.
- **Ascendant tier (ilvl 23–25).** Eclipse Covenant (rare, `eclipse_band`) blends
  crit, spell power and shadow damage. Tempest Sovereign (epic,
  `wind_sovereign_jerkin`) is a lightning skirmisher piece. Archon Mantle (epic,
  `archon_robes`) is pure caster throughput with arcane cooldown relief.
  Nether Shroud (legendary, `planeweaver_robes`) is the shadow-cloth capstone with
  spell echo. Crown of Hollows (legendary, `crown_sigil`) is a damage ring with
  shadow DoT on hit. Wall of the North set legendaries (`heart_of_the_wall`,
  `bulwark_plate`) and siege pieces (`worldsplitter`, `siegebreaker`) were
  rebased onto ilvl 23–25 weapon and plate bases so they still drop in the
  endgame band.

**Ascendant unique index** (authored for ilvl **23+**; `items.json` `uniques`):

| id | baseId | Rarity | From ilvl | Price |
|---|---|---|---|---|
| `eclipse_covenant` | `eclipse_band` | rare | 23 | 275g |
| `nether_shroud` | `planeweaver_robes` | legendary | 24 | 650g |
| `archon_mantle` | `archon_robes` | epic | 25 | 510g |
| `tempest_sovereign_cloak` | `wind_sovereign_jerkin` | epic | 25 | 485g |
| `crown_of_hollows` | `crown_sigil` | legendary | 25 | 630g |
| `stonebound_plate` | `cataclysm_cuirass` | epic | 20 | 420g |
| `bulwark_plate` | `last_bastion_plate` | legendary | 18 | 520g |
| `heart_of_the_wall` | `last_bastion_plate` | legendary | 20 | 580g |
| `worldsplitter` | `cataclysm_war_axe` | legendary | 18 | 620g |
| `siegebreaker` | `cataclysm_maul` | legendary | 20 | 560g |

Rebased Wall / siege rows keep lower `itemLevel` gates so the set still rolls
through nights **20–25**.

- **Statless uniques.** Those nine rows carry no `modifiers` and no `procs`:
  they are a base item plus one ability, priced near the top of their tier so
  the power outlier is paid for, not smuggled in as stats.

Current drop bands (`loot.json`, won night, common/magic/rare/epic/legendary):

| From ilvl | Now | Before the nights 13–20 pass |
|---|---|---|
| 1 | 80/20 | 70/30 |
| 3 | 65/28/7 | 50/38/12 |
| 6 | 50/35/12/3 | 35/40/20/5 |
| 9 | 42/38/15/4/1 | 25/40/25/8/2 |
| 14 | 36/39/18/5.5/1.5 | – |
| 21 | 32/40/20/6.5/1.5 | – |
| 25 | 28/38/22/9/3 | – |

A won night rolls 2–3 items at night 1, 2–4 from night 6, 3–4 from night 13,
3–5 from night 20 and 4–5 from ilvl 25 (`rollsByLevel`; the bands step, they do
not interpolate). Nights 21–25 have their own wave tables in `waves.json`.
Every drop's first item
rolls the boosted weights above. Lost nights (unchanged): ilvl 1+ 80/20, 4+
60/32/8, but they drop nothing (`maxRolls` 0).

## 3. Base item

Uniform among bases with `minItemLevel` ≤ ilvl (weapons and armour bases both
run through ilvl 25 — plate, mail, leather and cloth ladders across helm,
chest, hands, legs and boots). Staleness is `ilvl − base.minItemLevel`, and the pick
weight tapers:

| Levels stale | 0–3 | 4 | 5 | 6 | 7 | 8+ |
|---|---|---|---|---|---|---|
| Weight | 1 | 0.5 | 0.375 | 0.25 | 0.125 | 0 (never rolls) |

The taper is linear between `outdatedBaseStartLevels` (4, weight
`outdatedBaseStartWeight` 0.5) and `outdatedBaseEndLevels` (8, weight 0).

### Subtypes

Every weapon and armour base names a **subtype** — its rules identity, separate
from the `style` that drives its animation (a dagger animates as a sword and is
still a dagger). The fourteen subtypes live in `items.json` `subtypes` with a
label, an equip slot and playstyle tags; the subtype is always authored on the
base's own row, never inferred from `style`, and jewellery has none. The slot
is validated against the base type, so a `plate` base can never be a weapon.

Subtypes are the join key the later phases need: an affix can carry
`requires.subtypes` and then only rolls on those bases (Reach on spears,
Cleaving on axes and greatswords, Deadeye on bows and crossbows), and the item
card prints the subtype instead of the generic type ("Rare Spear · item level
7"). Two new bases ship with the pass, a fast dagger and a heavy greatsword,
both animating as `sword` while carrying their own subtype. Two-handed weapons
(`hands: 2`) are still an open decision (§8.2 of the plan) and are not part of
this pass.

## 4. Affixes

| Rarity | Affixes | Price × |
|---|---|---|
| Common | 0 | 1 |
| Magic | 1–3 | 1.5 |
| Rare | 2–4 | 2.2 |
| Epic | 3–5 | 3.2 |
| Unique (any of the four tiers) | fixed authored stats | fixed authored price |

The `Price ×` column is `rarity.priceMul`; random affixes also scale the final
price with the count, type and roll quality factors in §6.

- At most 3 prefixes and 3 suffixes, no duplicate affix, chosen by affix
  `weight` among affixes allowed on the slot.
- **Pools.** Every affix belongs to a roll pool (`stat` by default, or
  `mechanic`); `generation.pools.<pool>` scales that pool's weight per rarity
  (`weightMulByRarity`) and caps how many of its affixes one item may carry
  (`maxPerItemByRarity`). The shipped mechanic pool rolls at ×0.5 on magic,
  ×1 on rare and ×1.3 on epic, and is capped at one per item, so a mechanic
  affix competes with stats without ever displacing a whole item's rolls. A
  pool with no row keeps weight 1 and no cap.
- **Mechanic affixes.** An affix's effect can be `{ mechanic }` instead of a
  stat or a proc: the tier value fills that mechanic's magnitude, so thorns,
  execute, wallbond, flurry and momentum roll on random gear exactly like a
  stat (and merge with the same rows from uniques, see §9).
- **Triggers.** `trigger` says what fires an effect: `hit` (default, weapon
  hits) or `kill`. Kill-triggered affixes currently roll the kill heal
  ("of Harvest": heal % max HP) and the kill refund ("of Reprisal": ms off
  every active cooldown); boot rejects a `kill` trigger without a kill mechanic
  and a kill mechanic without `trigger: "kill"`.
- **Value:** each affix has tiers with a `minItemLevel`. The item uses the
  **highest tier unlocked at its ilvl** and rolls a value in that tier's range,
  kept to 2 decimal places (6.37, not 6). An effect's own band params (a
  proc's `chancePct`, an execute's `belowPct`, a ramp's per-stack bonus, a
  rider's value) keep those 2 decimals too, and their bands may carry
  fractional ends (`perStack` 2.5–3.5); counts and millisecond windows (stack
  caps, `ms`, `durationMs`, a ramp's `decayMs`) need whole ends and roll whole
  numbers. Most affixes unlock tiers at ilvl 1/4/7/10/13/16/19/22/25;
  elemental and on-hit proc affixes at 2/5/8/11/15/19 or similar. So *rarity decides how many affixes, item
  level decides how big they are.*
- **Roll quality.** Every rolled value is graded by where it sits inside its
  tier's range, using the item rarity colours: bottom 20% common grey, 20–40
  magic blue, 40–60 rare yellow, 60–80 epic purple and the top 20% legendary
  orange. The rolled number takes that colour (item stat lines, proc lines,
  shop card stats and the night-end drop rows) while the affix name stays in
  the row's tag. Cards list every stat an item has, and a weapon leads with its
  damage (its swing timing is in the subline) so its rolls show next to the
  armour's. Stat text is always the body colour, so only the roll is coloured;
  element stats and procs keep their element colour on the line's icon. Affix
  stats are bold and base stats are plain, so the two read differently at a
  glance. Cards and the night-end rows grow their stat line to fit the item
  (nothing is dropped by a fixed number of slots) and use the short proc
  wording ("Burn 4/s") so the rolled number survives the line; a stat that
  still does not fit keeps the head of itself that reads (its value and a whole
  word, "+10 Max…") and the line ends in "…", so a card never looks like it
  holds the whole item. The detail box spells procs out in full
  ("10% on hit: Burn 4/s for 3s").
- **Top 5% rounding.** A roll in the top 5% (the perfect band) is rounded up to
  the tier's maximum, so a perfect roll always reads as its best value. Every
  other roll keeps its drawn value at 2 decimal places.
- **Saved rolls.** Each rolled affix stores its under-the-hood record on the
  item (`roll: { raw, min, max, tier }`): the drawn value, the tier range it
  came from and that tier's `minItemLevel`. Roll quality, the perfect-roll glow
  and the expanded info card read that record, so a later `items.json`
  rebalance never recolours or re-ranges a roll that already happened. Items
  rolled before the record existed fall back to the tier unlocked at their item
  level.
- **Expanded info.** Every item card, every bag cell and equipment slot, and
  the detail box carry an `i` button that opens the full under-the-hood card:
  uid, base id and name, type and
  subtype, the live rarity row (colour, affix range, price multiplier, weight,
  unique chance), derived groups / tags / elements, the base row and weapon
  profile, one section per affix with its tier range and raw → stored roll
  (plus percentile band and effect), and the unrounded gameplay value of every
  stat, proc, mechanic and active. Gear percentages show up to 2 decimal
  places everywhere (labels, compare rows and totals).
- **Top-roll glow.** An item whose rolls put at least two affixes in the
  perfect top-5% band gets a halo in its own rarity colour (common grey, magic
  blue, rare yellow, epic purple, legendary orange) around its icon (bag,
  equipment slots, shop cards, detail boxes and the night-end loot list) and
  behind its name in the shop, trader and win screen.
- If a magic+ item can't roll any affix it is downgraded to common.
- Spell affixes (e.g. "+% damage to a spell") pick a random spell from
  their list.
- Crit affixes: "Precise" (+% crit chance) and "of Ruin" (+% crit damage). They
  raise the same stats `player.json` carries and cap with them (see §5).

### Implicits

A subtype may carry an `implicit` (`{ stat, min, max }`). Every randomly rolled
item of that subtype then gets one value in that range, at 2 decimal places
like an affix value, never removable, and it reads the same everywhere: in the
iconless, dimmed built-in stats row at the top of the detail box in the shop,
the bag and the inventory (summed with any base or unique row of the same
stat), and under an `Implicit` heading of its own in the item info card (stat,
roll, range). It is not an affix: it does not count toward the rarity's affix
count or the prefix/suffix caps, and it is stored as its own `implicit` number
on the item, so a save without one simply has no implicit. Authored uniques and
blacksmith base stock carry none. The range lives in `subtypes`, so a weapon
class can be retuned in one edit.

### Traits

A trait is a rolled *rule*, not a number (`items.json` `traits`, rolled once per
item at `generation.traitChanceByRarity`). Traits stack unless they name an
`exclusiveGroup`; `stackable` says whether a second copy may be added. Some
effects only matter at generation — `affixCountBonus` asks for more affixes
(still capped per position), `banStats` removes those affix rows from the pool,
`affixValueMulPct` scales every rolled value. A banned stat is also dropped
at resolve time from the item's own base rows, so a Hollow piece gives no
armour at all. A roll of a banned stat saved before the ban (or before a
Traitwright imprint) is rerolled to a legal affix of the same position instead;
with no legal affix left, the roll is lost. The reroll is seeded from the item,
so it never changes. The ban also reaches the item's own set: a family, authored
set or subtype set never gives back a stat a piece's trait bans, and the set row
it would have earned is not shown. A unique never takes a trait that bans one of
its own rows, so an authored effect is never stripped. The rest (`modifiers`,
`mechanics`) apply while equipped, sourced `trait:<id>`. `onDeath` acts when the
hero falls: on a campaign night lost by the player's death, a worn piece
whose trait says `destroy` (Fragile) is torn out of the save and its slot is
emptied, and the lost-night card names it in a Tip. Endless and custom-wave
exits are training runs and keep the piece. **`cannotUnequip` (Bound, Cursed)**
blocks unequip and swap in the bag panel while the piece is worn; status text
names the trait. Salvage refuses equipped items (and bag items the player
locked). A campaign death removes only pieces with `onDeath: destroy` (Fragile);
slot-locked gear stays unless it is also Fragile. Shipped: Ancient, Bound (+30%
affix values and cannot be unequipped while worn), Keen, Swift, Wallforged,
Nimble, Hollow, Overgrown, Hungry (curse group: vampiric trade, shown in red),
Cursed (+1 affix, slot lock, shown with a lock icon), Twin, Runed and Fragile.
`learnable` marks the ones the Traitwright may teach and imprint;
only a trait with a runtime effect (`modifiers`, `mechanics`, or
`cannotUnequip`) can be learnable; roll-time-only traits such as Ancient are not.
Known-trait chips and the footnote show `traitEffectSummary` so slot locks and
roll rules read before imprint. `learnedTraits` lives on the save (v3).

### The Traitwright

The Traitwright's Hall (`town_buildings.json` `opensTraitwright`) is the only
place traits move between items. Both actions keep the item authoritative: a
learned trait lives in `save.learnedTraits`, an imprinted one is appended to the
item's `traits` and resolves through the normal trait path.

- **Salvage** destroys a bag item and teaches its first learnable trait with a
  runtime effect that the player does not know yet. Equipped gear is never
  listed (and is refused by the rules too), so a mis-tap cannot disarm the hero.
- **Imprint** copies a learned trait onto the selected bag item for
  `pricePoints × (4 + itemLevel)` gold, rounded to the nearest 5. It is refused
  when the trait is unlearned, is roll-time only (no runtime effect), the item
  already carries it, the item has no free slot (common 0 / magic 1 / rare 2 /
  epic 3), its rarity is below the trait's `minRarity`, an `exclusiveGroup` clash
  exists, the item is equipped, or the gold is short — the panel's footnote says
  which.
- Rules are `src/gear/traitSmith.ts` (pure), the view
  `ui/gearPanel/traitwrightPanelView.ts`, the panel `ui/panels/TraitwrightPanel.ts`.
  Salvaging and imprinting change gold, the bag and `learnedTraits` only, so the
  save shape does not change.

### Families and authored sets

Three threshold systems, all derived from the equipped gear every time stats are
summed — nothing about a set is stored in the save.

- **Families (pseudo-sets).** An affix may carry `family`. Each equipped affix
  with that family counts one piece (two frost affixes on one item count two),
  and `items.json` `families.<id>.bonuses` lists what `pieces` 2 and 3 grant.
  Shipped: `frost` (Frostbound — +8% frost damage at 2, a hit ignored every 6s
  at 3), `embers` (Emberwake — +8% fire damage at 2, attackers take 5 damage
  at 3), `lightning` (Stormbound — +8% lightning damage at 2, every 4 hits
  lightning arcs to 2 enemies within 150wu for 8 at 3) and `shadow`
  (Nightshroud — +8% shadow damage at 2, a kill bursts in shadow for 20% of its
  max HP within 100wu at 3). The lightning family is fed by Shocking,
  Thunderous and Voltaic; the shadow family by Umbral, Wraithbound, Nether and
  of Wither.
- **Authored sets.** A unique may carry `setId`; `items.json` `sets.<id>` names
  the members and the bonuses. Pieces count once per equipped item, because each
  member is a specific unique. Shipped: `wall_of_the_north` (Stonebound Plate,
  Bulwark Plate, Heart of the Wall — +6 armour at 2, wallbond reaching 100wu
  further at 3). Boot validates both directions, so a member that does not carry
  the `setId` (or an affix naming a family with no row) fails to load.
- **Subtype sets.** A row in `items.json` `subtypeSets` counts equipped **items**
  by their base's subtype instead of an affix or a unique id, so a build can be
  assembled from drops rather than waiting for named uniques. `match` names
  `subtypes` (a list), a subtype `family` (`blade`, `polearm`, `thrown`, `light`,
  `medium`, `heavy`) or subtype `tags` (`reach`, `heavy`, `fast`, …), and a
  subtype counts when it satisfies any of them; an unknown subtype, family or
  tag fails to load. Shipped: `light` (family `light` — +4% move speed at 2,
  spells echo at 30% power 10% of the time at 3), `mail` (subtype tag `medium` —
  +10 max HP at 2, attackers take 4 at 3) and `plate` (subtype `plate` — +8
  armour at 2, a hit ignored every 12s at 3), one row per selector. Because a
  character wears one melee and one ranged weapon, a two-piece weapon-family
  set (`2 polearms`) is unreachable today; armour is where these sets pay off. An id may belong to only one
  family, authored set or subtype set, since their mechanics share the
  `set:<id>` source.
- **Application.** Threshold modifiers are added before `statCaps`, so a set can
  never bypass a cap, and its mechanics merge with the same `mergeMechanics`
  path as item rows. Stacking rows are sourced `set:<id>`, so a set stacks once
  rather than once per piece.
- **Text.** The item detail lists the families, authored sets and subtype sets
  the focused item itself belongs to — its own affix families, its `setId` and
  its base's subtype set — as a `Light 3/3` headline plus one row per threshold
  (`2 pieces · +4% move speed`). A finished set's headline is gold, an
  incomplete one's is dim; earned rows are gold and pending rows dim. The count
  stops at the top threshold, so four Light pieces still read `Light 3/3`, and
  an item outside a set never shows that set's line.

## 5. Stat caps

Caps are applied to the summed gear stats before `player.json`'s own base
(a talent or a base value is never clipped): spell cooldown is capped at 99%
(`statCaps.spellCooldownPct`, so a spell never drops below a 1% cooldown),
crit chance at 100% (`statCaps.critChancePct`; the base + gear total is also
clamped at 100%, so a crit is never a certainty past that point), and the
weapon-feel reductions at 40% each (`statCaps.windupPct`, `statCaps.recoveryPct`),
so no stack of rolls can zero out a swing. Crit damage
has no cap. Attack speed, move speed, lifesteal and every other flat stat are
uncapped: they add up without a `statCaps` ceiling. `armourPct` multiplies the
summed armour before the caps; `windupPct` / `recoveryPct` divide the weapon
timings after attack speed, and `knockbackPct` / `projectileSpeedPct` scale
those weapon numbers. Attack timings are divided
by the raw attack-speed multiplier (`1 + attackSpeedPct/100`) and move speed is
`moveSpeedWu × (1 + moveSpeedPct/100)`; neither is floored. Armour gives
`armour / (armour + halfReductionAt(night))` damage reduction, capped at
`maxReductionPct(night)`. Shipped tuning uses `halfReductionAt` **80** and a **65%**
cap on night 1; each later campaign night adds **3** to that knee
(`siegeFatiguePerNight`). Field reference: [`DATA_FIELDS.md`](./DATA_FIELDS.md)
(`items.armour`).

**Siege fatigue (what players see).** Item cards still read `Armour N · X% DR`
and compare panels still say **Damage reduction**; only the **X%** moves with
your **save night**. Town, shop compare and night loot use the night on the save;
when you start a campaign defense, that night is **pinned for the run** so DR
does not change mid-fight. **Flat damage reduction** does not fatigue. **Endless**
and **wave planner** runs always use night **1** (no siege fatigue).

Design intent: nights 13–25 stay threatening even for a build that “solved”
armour early. The **armour stat on a piece is unchanged**—only how much % DR
that total armour buys softens unless you keep upgrading or stacking armour.
Example with shipped knees: **80** armour is about **50% DR** on night 1
(`80 / (80 + 80)`), about **43%** on night 10 (`80 / (80 + 107)`), and about
**37%** on night 20 (`80 / (80 + 137)`). The **65% cap** is fixed today
(`siegeCapShrinkPerNight` is 0).

Crit chance and crit damage add to the player's authored base (`player.json`
10% / +50% today). Everything the player deals to an enemy rolls, including
on-hit procs and damage-over-time ticks (each tick rolls on its own); thorns and
untagged damage never crit, and nothing the enemies do to the player crits.

## 6. Price

```
basePrice = round(base.price × (1 + itemLevelPriceStepPct/100 × (ilvl − base.minItemLevel)))
price = round(basePrice × rarity.priceMul × countFactor × typeFactor × qualityFactor)   (min 1)
unique price = round5(((rarityBase + points) × goldPerPoint[rarity] + extras) × jitter)   (min 1)
  round5 = nearest multiple of 5, jitter = fixed 0.93–1.07 per unique
shop price = round(price × shop.priceMulPct / 100)   (min 1)
sell value = floor(price × loot.sellBackPct / 100)     (30%)
```

`itemLevelPriceStepPct` is 8, so each level above the base's minimum adds 8%
of the base price.

**Random affixes change the price.** A magic, rare or epic item is worth more
when it has more affixes, stronger affix types, or higher rolls. Common items
(no affixes) keep `basePrice × rarity.priceMul`, and a plain legendary with no
affixes uses the same flat price. Uniques keep their authored price.

| Factor | Value |
|--------|-------|
| `countFactor` | Rolled affix count ÷ the rarity's average count `(minAffixes + maxAffixes) / 2` (magic 2, rare 3, epic 4). Trait bonus affixes count, so a Hollow rare with 6 affixes has `countFactor` 2. A rarity with average 0 (legendary) keeps `countFactor` 1. |
| `typeFactor` | Mean `priceWeight` of the rolled affixes ÷ the roll-weight-weighted mean `priceWeight` of every affix the base can roll at its item level and rarity (same type, subtype `requires` and `affixRollableAt` gates as generation, with `generation.pools.*.weightMulByRarity`). Affixes with zero roll weight are left out; pool caps, position limits and trait bans do not change the average. When the pool average is 0, `typeFactor` is 1. |
| `qualityFactor` | Mean roll-band multiplier from each saved `roll.raw` percentile inside its tier range: below 20% ×0.85, 20–40% ×0.92, 40–60% ×1.00, 60–80% ×1.08, 80–95% ×1.15, 95% and up ×1.25. A roll with no saved record, or a zero-width tier (min = max), counts as ×1. |

`priceWeight` per affix (data in `items.json`, default 1, must be 0 or more):

| Weight | Affixes |
|--------|---------|
| 1.4 | crit chance (`Precise`, `Deadeye`), lifesteal (`of Leeching`) |
| 1.3 | armour (`Sturdy`), max HP (`Vital`), melee damage (`Sharp`), ranged damage (`Keen`), damage % (`Brutal`), spell power (`Arcane`), armour % (`Plated`) |
| 1.0 | all other affixes: attack speed, element damage and splits, named spell damage / cooldown, crit damage, windup, recovery, move speed, procs, mechanics |
| 0.6 | melee reach (`Reach`), melee arc (`Cleaving`), knockback (`of Impact`), projectile speed (`of Loosing`), conditional damage (`Desperate`, `of the Last Gate`, `Opportunist`), scaling damage (`of Reprisal`, `of Requital`, `of the Avenger`) |

The factors are multiplied unrounded and the result rounds once at the end.
A banned affix rerolled at resolve counts as the rerolled affix. Unknown affix
ids are ignored; an item with no known affix uses `basePrice × rarity.priceMul`.

Uniques ignore that step and price from their **stat budget** instead, so a
legendary with three weak lines does not cost more than an epic with four
strong ones. **points** is each modifier's value ÷ the mid-point of the affix
tier unlocked at the unique's own `itemLevel` (a proc counts as the matching
`of Embers` / `of Frost` / `of Thunder` tier, and negative modifiers count
against the item). **rarityBase** is a floor of affix-equivalents that rarity
always pays for (1 / 2 / 3 / 4) and **goldPerPoint** is 27 / 45 / 69 / 78, for
magic / rare / epic / legendary. **extras** pays for power no affix describes:
20g per `meleeArcPct` or `rangedRangePct` line, 60g per `mechanics` entry and
90g for an `active` ability. Prices round to 5g and take a fixed ±7% per-item
jitter (seeded from the unique id, so it is stable), which is why equal budgets
do not share a price. The per-tier means stay where they were before the
rework (85 / 212 / 390 / 504g), so this redistributes within a tier instead of
inflating the economy. The nine statless reaction uniques (§2) are priced above
the budget a zero-stat row would produce: their authored price adds a deliberate
outlier premium for the ability, which is why they sit at the top of their tier
rather than at the floor.

## 7. Shop upgrades

The trader upgrades to **four** levels and the blacksmith to **three**; costs
are in `buildings.json` and behaviour in `shops.json`. Buying a level restocks
that shop at the new level straight away. The shop panel title shows `Lx/y`
against each building's `maxLevel`.

Upgrade costs were cut in the nights 13–20 pass (trader 90/160/260 →
60/120/200, blacksmith 100/180/280 → 80/140/220; rerolls 30/25/20 →
20/18/15). The wall now has 8 levels (50/80/120/180/250/320/400/480g).
Selling still pays 30%.

| Trader level | Cost | Items | Item level | Price | Rarity weights (common/magic/rare/epic/legendary) | Reroll |
|---|---|---|---|---|---|---|
| L0 | – | 4 | night + 0..2 | 125% | 30/40/25/5/0 | – |
| L1 | 60g | 6 | night + 0..2 | 125% | 20/45/27/8/0 | 20g |
| L2 | 120g | 8 | night + 0..2 | 115% | 15/47/28/9/1 | 18g |
| L3 | 180g | 9 | night −1..+3 | 105% | 5/40/40/13.5/1.5 | 15g |
| L4 | 240g | 10 | night −1..+3 | 100% | 0/35/45/17/3 | 12g |

| Blacksmith level | Cost | Price | Masterworks per day | Masterwork item level | Masterwork rarity (magic/rare/epic/legendary) | Catalogue unlocks |
|---|---|---|---|---|---|---|
| L0 | – | 100% | 0 | – | – | on `unlockNight` |
| L1 | 80g | 90% | 1 | night + 0 | 80/20/0/0 | on `unlockNight` |
| L2 | 140g | 85% | 2 | night + 1 | 60/40/0/0 | 1 night early |
| L3 | 220g | 80% | 3 | night + 3 | 35/45/18/2 | 2 nights early |

**Endgame split (night 23+, both shops upgraded).** The trader rolls **ten**
random items at night −1..+3 with full pool `typeWeights` (armour-heavy) and
can reroll for 12g; legendaries are **1.5%** on L3 and **3%** on L4 (when ilvl
allows). The blacksmith sells **three** masterworks at
night **+3** (80% prices, same 2% legendary cap) plus **catalogue** commissions
for ascendant bases unlocked from night 21–25 (two nights early at L3). Drops
and trader stock remain the main source of jewellery; the forge is where you
buy a known ilvl **25** base cheaply and chase rare/epic masterworks without
paying the trader markup.

Masterworks are rolled items (qty 1, restocked after every night) listed above
the catalogue. Rare and epic still need item level 3 / 6.

The plain catalogue items are always commons at the base's minimum level:
a common has no affixes, so a higher item level would only raise its price,
not its stats. That is why the "stock at the night's item level" idea is done
through masterworks instead.

### Early nights: effective rarity (L0–L1)

Trader **weights do not change by night**; night only sets each slot's ilvl
(`night − 1` … `night + 2` at L0–L2). Tiers above the rolled ilvl count as
weight 0 and the rest renormalize. Legendary weight is **0** on L0–L1, so
legendaries never roll from the weight table until **L2** (still subject to
ilvl ≥ 8).

**L0** weights `30/40/25/5/0` — percent at a single ilvl (before unique rolls):

| Ilvl | Common | Magic | Rare | Epic | Legendary |
|------|--------|-------|------|------|-----------|
| 1–2 | 42.9% | 57.1% | — | — | — |
| 3–5 | 30.0% | 40.0% | 25.0% | 5.0% | — |
| 6–7 | 30.0% | 40.0% | 25.0% | 5.0% | — |
| ≥ 8 | 30.0% | 40.0% | 25.0% | 5.0% | 0% |

**L1** weights `20/45/27/8/0` at ilvl ≥ 8: **20% / 45% / 27% / 8% / 0%**.
At ilvl 1–2 only **20% / 80%** common/magic.

**Campaign nights 1–5 (L0, uniform ilvl in band):**

| Night | Ilvl band | Notes |
|-------|-----------|--------|
| 1 | 1–3 | Rare only on ilvl 3 rows; mostly magic |
| 2 | 1–4 | Rare on ilvl 3–4; epic still blocked (needs 6) |
| 3 | 2–5 | No epic/legendary in band |
| 4 | 3–6 | Epic on ilvl 6 only |
| 5 | 4–7 | Legendary weight still 0 at L0 |

Computed in `src/gear/traderEffectiveRarity.ts`; tests in
`traderEffectiveRarity.test.ts`.

### Sim check (PR #840 trader tuning)

120-run, seed 42, power win model — **shop-investor**: `requestFillPct` **6.4%**
pre vs post (unchanged); mean buy-request gold **+4%** post; equipped-from-trader
**60% → 64%**. **request-flipper**: fill **16.3%** both; flip gold **+3.7%**.
No change to `requests.payoutPct` (155%) warranted. Preset for the old trader:
`docs/sim-presets/trader-shops-pre-840.json`. Full numbers:
`docs/sim-baselines/trader-weights-840.md`.


## 8. Trader buy requests

Every night the trader also posts **buy requests** (`shops.trader.requestCount`:
3, 4 at trader L3). Each request pays `requests.payoutPct` (**155%**) of a
matching item's value, far more than the 30% normal sell price. A request is
one of (`requests.kindWeights`):

| Kind | Weight | Matches |
|---|---|---|
| `base` | 50 | that base item, any rarity |
| `type` | 35 | any item of a slot at or above a rarity (magic 45 / rare 40 / epic 15, `minRarityWeights`), e.g. "Rare+ Ring" |
| `unique` | 15 | that one unique |

Base and type requests are rolled from every base in `items.json`, ignoring
what you own, so most nights nothing in your bag matches. A `unique` request
only names a unique you do not already carry and whose band is still open at
tonight's level, so it never asks for the copy you are wearing and never asks
for one the shops and drops can no longer produce. Only bag items count
(unequip gear first). Each request takes one item and is then
gone. They reroll with the trader stock after each night and are kept in the
save (`save.shops.requests`). In the shop panel they are on the trader's **Wants** tab: pick a request, and **Sell to trader**
is enabled when a bag item matches (best payout first). In the sim, a median
balanced run fills about 2 requests for about 500g over the campaign.

### Locks

A bag item can be **locked** (hold its tile on the Inventory screen, or its slip
on a shop's Sell tab; hold again to unlock). A locked item stays in the bag and
in every list, but it never sells: Sell greys out for it, and it is left out of
Sell all and of the trader's requests (so a request matches the next best piece
instead). Locks live in `save.gear.lockedUids` and are dropped with the item.
The Sell tab's **Sell all** takes two presses: the first marks every piece it
would sell and shows the gold, the second sells them.

### Item worth and verdicts

The panels never decide a piece on a single stat. `src/gear/gearValue.ts`
values a loadout on the two axes a night turns on: DPS and effective HP (max HP
against the armour curve). The score is their product, so a percent of damage
and a percent of effective HP count the same.

**Both weapon modes count.** The player holds a melee weapon and a ranged one,
and fights in one mode at a time. DPS therefore takes the better mode in full
and the other at half (`SECOND_MODE_WEIGHT`): a bow upgrade is never worth
nothing to a sword build, and neither mode can cancel the other. The half is a
fallback, not an equal: the player still swings one weapon at a time.

Every other stat multiplies the score at its own weight per point
(`UTILITY_POINT_WEIGHT`), because they are not worth the same. Each point is
measured against one hit from the exchange, using the shipped numbers: a median
weapon hit is 37 (64 DPS on a 570 ms cycle), and enemy hits run 4-48 (median
15, worst 48).

| Stat | Weight per point | What one point is worth |
|---|---|---|
| Move speed | 0.005 | 0.5% fewer hits. The sim prices +100% speed as half the hits avoided, so 1% is 0.5%. |
| Flat damage reduction | 0.02 | One point off a late-night hit of 48 is 2.1%. Priced at the worst hit, so the end of a night is not overvalued. |
| Lifesteal | 0.008 | 1% of a 37 hit is 0.37 HP, which is 0.8% of a 48 hit. It pays back on every hit and grows with the player's damage, but a heal at full HP is wasted. |
| Melee reach | 0.002 | A swing covers arc × reach², so a point adds 2% of area, paid at a tenth. |
| Melee arc | 0.001 | A point adds 1% of area, paid at a tenth: only an enemy at the edge of the swing turns into damage. |
| Ranged range | 0.001 | A point of arc: a longer firing line adds no shot. No affix rolls it, only base implicits do. |
| Knockback | 0.001 | A point of arc: it buys spacing, but pushes the next swing out of reach. |
| Projectile speed | 0.0005 | Half a point of arc: the shot already lands, it only lands sooner. |
| Ally damage | 0.0025 | 1% ally damage. Risen allies are assumed to add a quarter of the player's offence when present (`ALLY_OFFENCE_SHARE`). |
| Ally attack speed | 0.0019 | 0.76% ally damage, because speed shortens only windup and recovery, then the ally share. |
| Ally frost rider | 0.0025 | 1% of an ally's hit as extra frost damage, at the ally share. |
| Ally lifesteal | 0.002 | 1% of ally damage healed, at the ally share. |
| Ally max HP | 0.001 | 1% ally effective HP, at the assumed tenth of defence (`ALLY_DEFENCE_SHARE`). |
| Ally armour | 0.001 | About 1% ally effective HP per point near 20 armour, at the ally defence share. |
| Ally armour % | 0.0002 | 1% of ally armour, a twentieth of the ally armour weight. |
| Ally flat reduction | 0.002 | One point off every ally hit, at the ally defence share of the 48-hit weight. |
| Bomb damage | 0.001 | 1% bomb damage at `BOMB_SHARE` (a tenth of a fight's damage). |
| Bomb radius | 0.0002 | 2% blast area per point, paid at a tenth and the bomb share. |
| Bomb range | 0.0001 | A point of range scaled by the bomb share. |
| Bomb knockback | 0.0001 | A point of knockback scaled by the bomb share. |

Risen-ally stats are fixed weights because the score does not read the talent
tree: the same piece gets the same value whatever allies the player can raise.
Bomb stats are fixed in the same way, without reading the bomb bag.

A max-tier roll of these affixes therefore reads: move speed +10.5-12% (21-24),
lifesteal +9.6-11.2% (12-14), melee reach +5.8-6.6% (29-33), melee arc
+5.2-5.9% (52-59), projectile speed +3-3.5% (60-70), knockback +6-7% (60-70),
and flat reduction +4% for the 2 points a unique carries. Each one sits under a
main stat roll (damage, attack speed, max HP, armour) and over a single proc.
One proc, mechanic or active is a flat 2%, so a unique with no stats is never
worth nothing.

**Weapon hits use the game's hit formula.** Offence reads each weapon's own
damage type (the subtype type, `impact` when unarmed) through the same
multiplier the game applies: the element bonus of that type, the general
physical bonus on physical hits only, and the class bonus on weapon hits. A
gain split copies its share of the *base* hit as an element, scaled by that
element's bonus and taking the swing's crit, so +fire gear lifts a fire weapon
hit. A gen-3 splash lands on one other enemy within the affix's radius and is
counted at half weight (`SPLASH_TARGET_WEIGHT`), since a second enemy is in
reach about half the time; it lands as a proc hit, so after the gain's weapon
bonus it takes the proc type bonus (element and physical, not the weapon class
bonus). A convert split moves a slice to an element and leaves the total
unchanged (the moved slice takes no element bonus in the game), so the score
gives it no extra damage. Checked against the runtime in `gearValue.test.ts`:
on a 20-damage blade a 20% fire gain deals 24, 26 with +20% fire and 28 with
+50% magic class bonus.

**Damage-over-time procs count in offence.** A weapon hit's dot proc is priced
by its expected DPS: `dps × dotDamagePct × proc type bonus × uptime`, where the
uptime is the chance that at least one hit in the proc's `ms` window procs,
because a repeat hit refreshes the same channel instead of stacking. It takes
the proc type bonus (element and physical, not the weapon class), and the
offence crit factor, as its ticks do in the game. Slow and stun procs deal no
damage and stay in utility at the flat 2% effect weight.

**Riders and ramps count only where the game applies them.** The live rider
pass reads only damage stats on hits (element, class, physical) and the
defensive stats (armour, armour percent, flat damage reduction, max HP, max HP
percent); `riderDamageMult` and `gearDefenceStats` ignore every other stat. The
live ramp pass reads only attack speed, element / class / physical damage,
named spell damage, global cooldown and school cooldown; any other ramped stat
has no effect there. A rider or ramp on a stat outside those lists therefore
adds nothing to the score.

A rider also needs a condition its live pass can see. The damage pass reads
only the wearer's and target's HP (below or above HP, target below or above
HP); the defence pass reads the wearer's HP, motion and last-hit time (below
or above HP, stationary, moving, recently hit). Any other condition never holds
in the game, so it pays nothing. The HP / target conditions use the sim's
measured bands (`CONDITION_UPTIME`: 0.15 below low HP, 0.55 above high HP, 0.2
with the target below its threshold; `vsAboveHpPct` has no band and uses the
default); the motion and recent-hit conditions use the sim's blunt half
(`DEFAULT_RIDER_UPTIME`: the same half as its near-wall, hold-the-line and
kill-gated ramp shares). The rolled threshold or window is ignored. A ramp
adds its per-stack bonus times its stack cap times 0.5 (`RAMP_STACK_SHARE`,
the sim's own `talentStackShare`: a ramp that needs events is not worth its cap
on average). No shipped affix carries a rider yet; ramps ship on the gen-2/3
pools (attack speed, spell damage, spell cooldown, damage on hit taken), and
all four are stats the ramp pass reads. Both fold into the same stats the rest
of the score reads, so a ramping attack speed, weapon damage or spell bonus
lands where it applies.

**Spell stats use fixed weights.** The score does not read the player's spell
bar. Weights fall with how many spells a stat reaches: general spell stats
(spell power, global cooldown, blast, damage over time, spell vamp and magic
damage) count 0.5% a point; element damage and school cooldown count 0.3% a
point; one named spell's damage or cooldown counts 0.15% a point. An element
bonus can also lift a matching weapon hit through offence. The same piece
therefore gets the same utility value whatever spells the player carries.
Named-spell damage and school cooldown totals add up every entry on the item,
without checking whether a spell is on the bar.

A swap is **Better** when the score rises more than 2%, **Worse** when it falls
more than 2%, and **Equal** inside that band — unless every compare row moves
the same way. A piece that gives nothing up is a clean gain the player can feel
even at +1%, so the band calls it Better (and Worse when no row rises). Equal
is left for a real trade or no change. A drop with one lower stat reads Better
when it wins overall. The night-end row and tooltip show only the verdict word
(Better, Equal or Worse) with no percent or explanation, since the score is an
estimate. A bag slip on the Sell tab shows only **KEEP** or **SELL**. The
request and unique rules come first, so gold and the things only one copy can do
still decide the slip. A set completion bonus is priced into the same score as
every other stat and effect, so a piece that finishes a set keeps its place
only when the bonus makes it worth more overall.

## 9. Gear mechanics and active abilities

Uniques can carry `mechanics` rows next to their stats and procs, and a
mechanic-pool affix (§4) becomes the same kind of row from its rolled value.
`src/gear/gearMechanics.ts` merges every equipped item's rows with
`mergeMechanics`, and `gearRuntime.ts` applies them. **Instant effects add up**:
thorns flat, echo chance (capped at 99%) and echo power, execute window (capped
at 100%) and bonus, and wallbond damage all sum; timers and the wallbond radius
keep their largest value (a longer window or a wider "near the wall" zone is not
a magnitude). Aegis authored `charges` (default 1) sum across pieces, and the
whole stack shares the **shortest** authored `cooldownMs`, so a slow piece never
lengthens a fast one's recharge.

**Flurry and momentum do not pool.** They are timed buffs, so each source (one
per equipped item, plus the talent's own `@talent` def) keeps its own stacks,
its own per-stack value and its own expiry: two items' flurry each add a stack
on the same swing but lapse on their own timers, and a talent's flurry runs next
to them instead of lengthening or merging into one buff. `mergeMechanics` tags
gear rows with the item uid and folds only rows that share a source.

**Aegis cycle.** With `charges: 3` and `cooldownMs: 5000` the shield starts at
three charges. Spend one at t=0 and a charge returns at t=5000 even if you are
hit again at t=100; spend all three at t=0/100/200 and the charges come back at
5000, 10000 and 15000, one timer after another. There is no "quiet period":
damage taken, blocked hits and kills never delay a recharge, and an idle shield
tops itself up on the frame tick. A charge spent the moment it returns starts
its own cooldown then, so the steady state is one blocked hit per `cooldownMs`
per charge.

| Kind | Fields | Effect | Stacks | Where it hooks |
|---|---|---|---|---|
| `thorns` | `flat` | Flat damage back to a **melee** attacker on every hit taken, including one an aegis charge blocked (the hit still happened); shots and lobbed blasts never trigger it | `flat` adds | hit-on-player resolver queues it (`gearFlushDeferredHits` lands it right after the enemy loop, so a thorns kill never frees a pooled enemy mid-iteration) |
| `aegis` | `cooldownMs`, `charges` (optional, default 1, integer ≥ 1) | A run starts with `charges` hits ignored. Each spent charge starts regenerating **immediately** and comes back `cooldownMs` later; if the shield is still short, the next recharge begins the instant the previous one lands. Being hit or blocking never resets that timer. A blocked hit shows `BLOCKED` where the damage number would be and plays the armour clank | `charges` add (unset counts as 1); `cooldownMs` is the **shortest** authored value, since every charge shares that timer | hit-on-player resolver, `blocked` outcome → `onBlocked` |
| `spellEcho` | `chancePct`, `powerPct` | A cast spell resolves a second time at `powerPct` | `chancePct` adds (capped at 99, and the talent's chance is clamped into the same roll), `powerPct` adds | `DefenseSpellDirector.resolveSpellEffect` (no blinks, walls, buffs or channels) |
| `execute` | `belowPct`, `bonusPct` | Extra damage to enemies at or below `belowPct` health | `belowPct` adds (capped at 100), `bonusPct` adds | damage-dealt modifier |
| `momentum` | `perStackPct`, `maxStacks`, `durationMs` | Attack speed per kill, decaying | **per source**: rows with the same `source` add `perStackPct` / `maxStacks` and keep the longest window; every source (each item, the talent) tracks its own stacks and expiry | a player kill (enemy `onDeath`); `enemyKilled` feeds every `kill`-triggered buff — an ally's killing blow credits none of them |
| `wallbond` | `rangeWu`, `damagePct` | Extra damage while within range of the wall | `damagePct` adds; `rangeWu` is the **widest** | damage-dealt modifier + per-frame proximity |
| `flurry` | `perStackPct`, `maxStacks`, `durationMs` | Attack speed per weapon hit, decaying | **per source and weapon**: one buff per item (and one for the talent), each with its own stacks and expiry | `onWeaponHit`, `weaponHit` feeds every `meleeHit` / `rangedHit` buff |
| `killHeal` | `healPct` | Heal that percent of max HP when an enemy the player killed dies | `healPct` adds | a player kill (enemy `onDeath`) → `gearNoteEnemyKilled`, healed through `setGearPlayerLookup` |
| `killRefund` | `ms` | Take that many ms off every active ability's cooldown when an enemy the player killed dies | `ms` adds | a player kill (enemy `onDeath`) → `enemyKilled` shaves each active's `readyAt` |
| `conditionDamage` | `condition`, `damagePct` | Extra damage while a state holds: player below/above an HP percent, target below an HP percent, near the wall, or away from it | `damagePct` adds per identical condition; different conditions stay separate rows | damage-dealt modifier, evaluated with live player HP, the target's HP and the wallband flag (`affixConditions.matchesCondition`; the sim prices it as `damagePct × uptime`) |
| `thermalShock` | `damageType` (`fire` / `frost`), `bonusPct`, `stunMs`, `cooldownMs` (positive), `buffMs` (optional, positive) | A hit of `damageType` on an enemy holding the opposite state (fire into chilled / rooted, frost into burning) deals `bonusPct` extra and stuns for `stunMs`. With `buffMs`, it instead opens a `buffMs` window of `bonusPct` extra damage on every hit the player lands (the fire reaction usually lands on a small DoT tick, so the window is what makes its number felt) | `bonusPct` adds per element; `stunMs` and `buffMs` keep the largest and `cooldownMs` the shortest, and fire / frost stay separate rows | damage-dealt modifier (`reactionMult`); the scene host answers `isChilled` / `isBurning` and applies the stun. One reaction per enemy per `cooldownMs` |
| `stormchain` | `everyHits`, `damage`, `jumps`, `rangeWu`, `damageType` | Every `everyHits` weapon hits (a swing or a shot), arc `damage` to up to `jumps` enemies within `rangeWu` of the player | `damage` adds per element; `everyHits` keeps the shortest meter, `jumps` and `rangeWu` the widest | `gearNoteWeaponHit` counts the meter, then the scene host resolves `enemiesNear` and lands each arc as a player proc |
| `riposte` | `charges`, `bonusPct`, `durationMs` | A hit taken banks one counter (up to `charges`) for `durationMs`; the next weapon hit spends one for `bonusPct` extra damage. A hit aegis blocked still banks a counter | `charges` and `bonusPct` add, `durationMs` keeps the longest window | hit-on-player resolver (`playerHit`) banks; the damage-dealt modifier spends on `cause: weapon` |
| `soulflare` | `damagePctMaxHp`, `radiusWu`, `damageType`, `cooldownMs` (positive) | An enemy the player kills detonates for `damagePctMaxHp` of its own max HP, hitting enemies within `radiusWu`, once per `cooldownMs` | `damagePctMaxHp` adds per element; `radiusWu` is the widest and `cooldownMs` the shortest | the player's kill passes the victim (`gearNoteEnemyKilled`), which queues the blast; `gearFlushDeferredHits` lands it after the enemy loop with thorns |
| `arcAura` | `intervalMs` (positive), `damage`, `radiusWu`, `damageType` | Every `intervalMs` while equipped, damage every enemy within `radiusWu` of the player for `damage`; it pulses while idle | `damage` adds per element; `intervalMs` is the shortest and `radiusWu` the widest | the frame tick (`tick`) pulses through the scene host (`enemiesNear` / `damageEnemy`) |

**Reaction feedback.** Each trigger has its own visible tell, drawn through the
scene's `GearEffectHost` by `combat/fx/GearReactionFx.ts`: a stormchain arc
reuses the chain-lightning bolt from the player through every enemy it hit, an
arc-aura pulse draws an expanding ring at its real radius (`radiusWu`, not a
fixed halo), and a soulflare detonation draws its blast at the victim sized to
its own radius. The aura rings even when nothing is in reach, so its reach is
readable before a fight starts. All three are presentation only: damage still
lands through the host's `damageEnemy` before the FX are asked for.

The Stacks column is the contract `mergeMechanics` implements and
`gearMechanics.test.ts` checks in one table (`MERGE_RULES`, keyed by kind so a
new mechanic will not compile until its rule and this row exist). Stacking
kinds additionally name the event that feeds them (`StackBuffDef.trigger`), so
`weaponHit` / `enemyKilled` feed every configured buff rather than one merged
id.

Kill effects are instant, so they add up like thorns; they fire from the same
`onDeath` hook that feeds momentum, only on a kill the player landed (an ally's
killing blow credits none of them), and a kill heal never overheals (it stops at
max HP and returns the HP actually restored).

**Conditions** (`belowHpPct`, `aboveHpPct`, `targetBelowHpPct`, `nearWall`,
`awayFromWall`) are read where the row is consumed: `damageDealtMult` gets the
player's HP from the scene lookup, the target's HP from the hit and the wallband
flag the defense frame already sets for wallbond. An unknown state never
matches, so a missing player cannot turn a conditional row into free damage;
identical conditions fold (`damagePct` adds) and different ones stay separate.
The sim prices each condition at `DEFAULT_CONDITION_UPTIME` (`affixConditions.ts`),
so a 30%-HP row is worth its 15% uptime rather than its face value.

Stacks re-run `effectivePlayerTuning`; attack speed has no `statCaps` ceiling
any more (§5), so flurry, momentum and Rally add up without a cap
(`Fencer's Jacket`, `Thousand Cuts`, `Warbringer`, and Rally). The hooks live
in `combat/rules/DamageSystem.ts` (`setDamageDealtModifier`,
`setPlayerHitResolver`); `resetGearRuntime` clears them for tests.

**Active abilities.** A unique may also carry `active`: `id`, `name`,
`cooldownMs` and an `effect`. The only kind today is `rally` (`healPct` of max
HP plus `attackSpeedPct` for `durationMs`). **Every equipped ability is kept:**
two actives grant two buttons side by side in the potion / bomb row
(`ui/hud/ActiveAbilityButton.ts`), each with its own cooldown and its own
attack-speed buff; duplicates of the same `id` count once. Each button dims and
counts whole seconds while recharging, and Stutter (`gearResetActiveCooldown`)
clears all of them. New ability kinds plug into
`GearMechanicsRuntime.useActive` and reuse the same button, cooldown and tuning
refresh.
