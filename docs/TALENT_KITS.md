# Talents — what shipped and the kits still owed

Companion to [TALENTS.md](./TALENTS.md), which documents the rules and the
shipped content. This file records the state of the seven-tree pass and the
behaviour each new tree still has to gain, so the next pass starts from a
written plan instead of a screenshot. Kairos is the first kit and it has
shipped.

## What shipped (seven-tree pass)

| Area | State |
|------|-------|
| Trees | Seven in `public/data/talents.json`: Blade 18 nodes, Destruction 18, Bone Choir 18, Kairos 18, Wager 18, Survivor 18, Defender 10. Sorcery and Marksman are gone |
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
Bone Choir, Wager, Survivor and Defender are stats and procs only for now.

**Ground rule for the kit pass:** outside Destruction, a node keeps its id,
name, station, rank count and chains. Destruction was rebuilt from scratch in
v3 (new ids, ranks and prerequisites) because nothing was shipped; a save with
retired Destruction ids has that tree refunded by the normal load-time safety.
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

## Bone Choir, Wager, Survivor — after Kairos

Sketches only; they get their own written plan when the Kairos pass lands.
Each already has the stat skeleton in `talents.json`.

- **Bone Choir** — raising allies. The tree's frost/spell nodes stay; the kit
  adds the minion side: Grave Gift and Deathless Vow become the nodes that
  bring a risen ally up, Kindred Bones and The Choir the ones that make the
  ally hit harder. Needs a small allied-entity runtime (spawn, follow, attack,
  expire) that the defense scene can own, and a cap on how many are up.
- **Wager** — real coin flips with a downside. Every node is crit or damage
  today; the kit makes a share of the tree's power *conditional*: wins pay
  double for a window, losses cost the player something real (gold on a night
  win, a rank of attack speed for the fight). Needs a per-fight wager state and
  a visible result, not just hidden procs.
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
