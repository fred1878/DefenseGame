# Talents — what shipped and the kits still owed

Companion to [TALENTS.md](./TALENTS.md), which documents the rules and the
shipped content. This file records the state of the seven-tree pass and the
behaviour each new tree still has to gain, so the next pass starts from a
written plan instead of a screenshot. Kairos is the first kit.

## What shipped (seven-tree pass)

| Area | State |
|------|-------|
| Trees | Seven in `public/data/talents.json`: Blade 18 nodes, Marksman 10, Bone Choir 18, Kairos 18, Wager 18, Survivor 18, Defender 0. Sorcery is gone |
| Defender | Empty stub on purpose: `SOON` chip, "In progress" card, no `LEARN`, no node taps. `normalizeTalents` now allows a tree with no nodes for exactly this case |
| Pacts | All 21 pairs of the seven trees, same 3 / 6 / 10 ladder, drawn on the ring as 21 chords with gems on two staggered inner rings (0.72 / 0.42) so none covers a rim label |
| Panel | Seven-chip bar with `fitText` (names still truncate to `Marks…` / `Bone Ch…` / `Defend…` at seven wide), node labels fitted to the gap to their nearest neighbour in the same row, `stubSheet()` for Defender |
| Vocabulary | The four new trees use only what the engine already prices: stat modifiers, slow/stun/crit procs, `flatDamageReduction`. Every node does what its text says today; no node promises a system that does not exist |
| Sim | `spell-caster` spends in Bone Choir; a profile with no `talentBranches` spends in the core trees (Blade, Marksman), so the generic profiles keep measuring what they are named for |
| Docs | `TALENTS.md` rewritten (seven-tree intro, per-tree station tables, 21-row pact table, sim paragraph); `ECONOMY_SIM.md` updated for the Bone Choir caster and the core-tree fallback |

Blade and Marksman are the two trees whose kits already exist
(`src/talents/talentCombat.ts`): wide-arc stacks, sweeping strikes, riposte and
its ward, hang on, heavy blow, flurry and momentum stacks, crushing blow,
bloodthirst, plus `spellEcho` for casts. The four new trees carry no
`abilities` yet — their nodes are stats and procs only.

**Ground rule for the kit pass:** a node keeps its id, name, station, rank
count and chains. The pass adds `abilities` to nodes that already exist (and,
where a behaviour needs data, a new `TalentAbility` kind in
`src/talents/talentTypes.ts`), so saved builds stay valid and the tree boards
do not move. Anything that changes what a node *does* gets its table row in
`TALENTS.md` updated in the same change.

## Kairos — tempo and the battlefield's clock

**Approved scope: time control with a Rewind capstone.** That is the whole of
the approval. Kairos keeps slows and stuns as its vocabulary, its nodes keep
their names, stations, ranks and chains, and the tree gets the clock it is
named for, ending in a capstone that takes a moment back. No number for that
kit has been agreed.

**Everything numeric below is a draft** — proposed while writing this, not
approved, to be decided in play. That covers the per-node behaviours of Second
Chance, Still Field and Stopped Clock as well as every value in the draft
tuning table: only "time control with a Rewind capstone" is agreed for now.
The stat values already in `talents.json` are approved data and are not what
this pass tunes.

### What the nodes say now, and what they need

| Node | Station | Today | Kit |
|------|---------|-------|-----|
| Slowglass | I | 15% slow 20% / 0.8 s per rank | Keep the proc; Kairos slows sharing duration (not strength) with Bullet Time's is a proposal |
| Long Second | I | +3% damage | Stat only; the "stretched second" reads through Rewind |
| Sand | I | +4% move speed | Stat only |
| Time Well | II | 10% stun 0.6 s per rank | Keep the proc |
| De-sync | II | +4% attack speed | Stat only |
| Borrowed Hour | II | +5% attack speed | Stat only today; the kit's attack-speed loan is a follow-up, not this pass |
| Still Hour | II | +8 max HP | Stat only |
| Stutter | III | 20% stun 0.4 s | Keep the proc |
| Drift | III | +8% move speed | Stat only; pick-one against Stutter stays control-vs-pace |
| Echo Step | III | +3% damage, +3% attack speed | Stat only |
| Sandglass | IV | −4% cooldowns per rank | Stat only; chains from Slowglass 2 |
| Second Chance | IV | +12 max HP | **Behaviour (proposed):** refuses the player's first death of the night — the blow is survived instead of landing, plus a short ward. Would reuse the same one-shot guard Survivor's Cheat Death wants; the survival floor and ward length are drafts |
| Still Field | IV | +1 flat damage reduction per rank | **Behaviour (proposed):** the flat reduction is larger while the player has stood still briefly (standing is already a first-class state in the defense scene, and it also gates the whole spell bar) |
| Kairos' Due | IV | +5% spell power per rank | Stat only; chains from Long Second 2 |
| Stolen Frame | IV | +6% attack speed | Stat only |
| Rewind | V | +15 max HP, +2 flat reduction | **Behaviour (capstone, the approved part):** the night gives the last moment back instead of ending — the player's recent history is restored and the death refused, once per night. Whether that restores health only or health and position is a draft question |
| Stopped Clock | V | 25% stun 0.7 s | **Behaviour (proposed, capstone):** on a timer the wave stops — nearby enemies are stunned and their projectiles hang with them. Pick-one against Rewind |
| Due Time | V | −3% cooldowns, +3% damage per rank | Stat only |

Attunement stays as shipped: I +4% move speed, II −3% cooldowns, III +4%
attack speed.

### Draft tuning (not approved)

These are the values written into the plan by the agent. None has been agreed;
they are here to be tried, judged in play and replaced.

| Knob | Draft | Belongs to |
|------|-------|------------|
| Rewind window | 3 s | Rewind |
| Rewind restores | health only | Rewind (whether position comes back too is undecided) |
| Rewind ward | 1 s | Rewind |
| Survival floor on a refused death | 1 HP | Second Chance (shared guard) |
| Second Chance ward | 0.8 s | Second Chance |
| Charges when both are learned | one refusal per night, shared | Second Chance + Rewind |
| Still Field still time before the bonus | 0.6 s | Still Field |
| Still Field multiplier | ×2 flat reduction | Still Field |
| Stopped Clock cooldown | 10 s | Stopped Clock |
| Stopped Clock radius | 260 px | Stopped Clock |
| Stopped Clock stun | 0.7 s | Stopped Clock |
| HP history sample rate | every 250 ms | Rewind plumbing (follows the window) |

### Engine work this needs

1. **A short HP history.** Rewind needs the player's HP (and, if the draft keeps
   it, position) from `windowMs` ago. A small ring buffer sampled in the
   defense tick is enough for a few seconds; nothing persists between nights.
   Both the sample rate and the window are drafts.
2. **A one-shot "refuse death" guard.** `notePlayerHit` already sees every hit
   on the player, and the damage path knows when the killing blow lands. One
   guard serves Second Chance, Rewind and Survivor's Cheat Death: the first
   lethal hit inside a night is converted to survival at a configured floor
   plus a ward (floor and ward length are drafts), and the ability's own
   payload (rewind to the stored snapshot) runs after.
3. **New `TalentAbility` kinds** in `talentTypes.ts`:
   - `{ kind: "rewind"; windowMs: number; wardMs: number }`
   - `{ kind: "refuseDeath"; hpFloor: number; wardMs: number }` (Second Chance)
   - `{ kind: "stillField"; stillMs: number; multiplier: number }`
   - `{ kind: "timeStop"; cooldownMs: number; radiusWu: number; stunMs: number }`
   then their aggregation in `talentLogic.talentAbilities()` and their state in
   `talentCombat.ts`, alongside wide arc and riposte. Projectile freeze for
   Stopped Clock is the one piece that is not a player-buff: it needs a short
   enemy/projectile clock the projectile runtime can read.
4. **Wiring:** the defense hit path for the guard (defense scene already calls
   `notePlayerHit`), the movement tick for Still Field, and the wave tick for
   Stopped Clock's timer.
5. **Tests:** `talentAbilities.test.ts` (aggregation), `talentCombat.test.ts`
   (rewind snapshot, guard fires once per night, Still Field's still-time
   bonus), and one sim note — none of these behaviours is priced by the
   economy model, so `power.ts` stays as it is and the tree reads a little
   weaker there than in play, as Blade's Bloodthirsty already does.

### Order for the pass

1. HP history + refuse-death guard + `rewind` (Rewind is the approved
   capstone) + `refuseDeath` (Second Chance). The guard is shared with
   Survivor's Cheat Death, so it is the piece to get right first.
2. `stillField` (Still Field).
3. `timeStop` (Stopped Clock) — the only item that touches enemies and
   projectiles rather than the player.
4. Data: add `abilities` to the six node rows above, update the Kairos table in
   `TALENTS.md`, then verify with a real night rather than the sim.
5. Only then consider Borrowed Hour's loan and Slowglass duration stacking —
   neither is needed for the tree to read as Kairos.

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
- **Defender** — still a stub. It takes a tree only when its full kit is
  written; its six pacts wait for it (both sides need ranks).

## Open questions for the kit pass

| Question | Why it matters |
|----------|----------------|
| The draft Rewind window (3 s) and whether it restores position | Position restore is the strongest part, but a snap-back can undo a deliberate dodge; the window itself is a feel question for play |
| Does Stopped Clock freeze projectiles or only enemies? | Frozen projectiles are the memorable half, but they need a clock the projectile runtime reads |
| Do Second Chance and Rewind share one charge when both are learned? | They are on different rows (IV and V), so a build can have both; two refusals per night may be too much |
| Is Still Field's bonus worth adding when standing still already powers the spell bar? | It stacks two reasons onto one play pattern, which may over-reward standing |

Every value named in these questions is a draft from the table above.
| Does Still Field reward standing still, when standing is also what the spell bar needs? | It stacks two reasons to stand, which may over-reward one play pattern |
