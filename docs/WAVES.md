# Wave progression (`public/data/waves.json`)

Night keys match `save.night` when defense starts. Winning a night increments `save.night`.

Counts below are per-night totals (grunt groups summed). Nights **1–2** are a gentler intro (**grunts** and **skirmishers** only). From night **3** onward, the prior campaign ramp applies: skirmishers, sentry cover, and escalating **slow_siege**, **fast_sapper**, **charger**, **lobber**, and **ward** alongside the core grunt/bruiser/archer/javelineer mix through night **12**. Nights **5–12** field the **tier-2** bodies of each line (`grunt_t2`, `skirmisher_t2`, …); nights **13–20** are the late campaign: bigger versions of the night-12 mix plus reavers and skirmishers, tier-2 / tier-3 bodies chosen by composition (the heavies tier up first). No campaign night carries `hpMul` / `damageMul`: the ramp is authored into the tier rows, and each night's priced challenge (see [ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md)) was held at its old value when the tiers replaced the multipliers — measured in real fights since, it did not hold difficulty (below). Recorded real-fight win rates for nights 13–20 are in [ECONOMY_SIM.md](./ECONOMY_SIM.md).

| Night | rewardGold | Summary |
|------:|-----------:|---------|
| 1 | 70 | Intro: 4× grunt |
| 2 | 100 | 4× grunt, 3× skirmisher |
| 3 | 140 | 5× grunt, 6× skirmisher; ward; sentry + arrow-rain archers |
| 4 | 170 | 6× grunt, 8× skirmisher; bruiser, siege, sentry, archer |
| 5 | 200 | 27 bodies (22 tier-2): 9× grunt (5 tier-1, 4 tier-2), 8× skirmisher; sapper×2, siege, charger×2; archer×3, javelineer, reaver |
| 6 | 220 | 25 bodies (24 tier-2): 10× grunt, 2 bruisers (+1 tier-1 bruiser); sapper×4, siege, charger, lobber×3; archer×3 |
| 7 | 240 | 23 tier-2 bodies: 10× grunt, 2 bruisers; sapper×2, siege×2, charger, lobber, ward; archer×2, javelineer×2 |
| 8 | 240 | 28 tier-2 bodies: 11× grunt, 2 bruisers; sapper×2, siege×2; lobber×2, ward×2; archer×2, javelineer×5 |
| 9 | 300 | 31 tier-2 bodies: 13× grunt, 3 bruisers; sapper×3, siege×2, charger×2, lobber×2, ward |
| 10 | 320 | 38 tier-2 bodies: 18× grunt, 3 bruisers; full specialist ramp + grunt reinforcement |
| 11 | 340 | 42 tier-2 bodies: 16× grunt, 4 bruisers; specialist counts peak before milestone |
| 12 | 370 | Milestone: 43 tier-2 bodies: 14× grunt, 5 bruisers, 4 archers, 5 javelineers; 3 siege, 3 charger, 3 lobber, 2 ward, 4 sapper |
| 13 | 400 | 63 enemies, 7,266 HP: night-12 mix + 6 skirmishers, reaver; HP ×1.42, damage ×1.69; 1 elite bruiser |
| 14 | 500 | 69 enemies, 9,598 HP; HP ×1.69, damage ×1.96; 1 elite bruiser |
| 15 | 600 | 74 enemies, 12,613 HP; HP ×1.87, damage ×2.25; elite bruisers ×2, elite charger |
| 16 | 700 | 83 enemies, 16,063 HP; HP ×2.16, damage ×2.56; elite bruisers ×2, elite charger |
| 17 | 800 | 85 enemies, 19,467 HP; HP ×2.47, damage ×2.98; elite bruisers ×2, chargers ×2, ward |
| 18 | 1000 | 97 enemies, 26,699 HP; HP ×2.79, damage ×3.33; elite bruisers ×3, chargers ×2, ward, siege ×2 |
| 19 | 1500 | 100 enemies, 33,091 HP; HP ×3.27, damage ×3.8; elite bruisers ×3, chargers ×3, wards ×2, siege ×3 |
| 20 | 2000 | Finale: 113 enemies, 50,618 HP; HP ×3.78, damage ×4.2; 6 elite bruisers (3 at ×9.8 HP), chargers ×3, wards ×2, siege ×4 |

**Spawn timing, nights 13–20.** The groups and counts stay as authored. Each group's `atMs` and `intervalMs` are spread so the mix changes across the night instead of arriving as one pile: fodder opens, sappers and ranged cut through, then chargers, siege and wards, then bruisers and javelineers, then a second push and a closer that is different each night (skirmishers, a siege coda, or the night-20 bruiser pack). The last enemy spawns at 52 / 56 / 60 / 64 / 68 / 72 / 76 / 80 seconds. Nights 1–12 are untouched.

**Measured 30 November 2026.** The tier-2 waves were replayed in the real game (648 fixed-step
fights: 27 strategies, p10/p50/p90 saves, seed 1) and the win rate per night is 75 / 90 / 63 /
59 / 69 / 68 / 70 / 79% for nights 5–12. Holding the priced challenge constant did **not** hold
difficulty: the factored waves won 93 / 93 / 94 / 94 / 83 / 78% on nights 7–12, so the tier-2
bodies are some 25 points harder at nights 7–10 — with fewer bodies, and *less* total HP and
damage than the waves they replaced. A damage-weighted price was tried for that and dropped: the
tier rows are HP-heavy (HP ×1.18–1.49, damage ×1.0–1.50 on eleven of the twelve, 1.75 on
`grunt_t2`), so it pushed the four nights that got harder down 2–4%. The price charges for the
concentration instead — `(30 / bodies)^0.5`, so nights 5–8 carry ×1.07–1.20 and 10–12 ×0.84–0.89,
+12–16% over their factored twins — which prices the swap's average cost but not which nights
paid it (night 6 fields 21 bodies and wins 90%). Re-authoring the counts is the next pass. The power model reads the new nights closely (predicted 64%, real 72%);
numbers and residuals in [sim-baselines/fights-nights-5-12.md](./sim-baselines/fights-nights-5-12.md)
and the pricing in [ECONOMY_SIM.md](./ECONOMY_SIM.md).

**Group multipliers.** A group can set `hpMul` (enemy HP; at `gameplay.json`
`waves.eliteHpMul` or more — currently ×2 — the enemy is an **elite** and its
nameplate reads "Elite …") and `damageMul`
(its `damage` and every combat `…Damage` number, e.g. charge or wall damage;
not `…DamageScale`). Elite groups (HP ×2.0–2.8) also hit 1.25× harder than
the rest of the night.

No campaign night uses them any more — a stronger kind of body is a tier row
(`grunt_t2`, `grunt_t3`), which the player can see and the challenge report can
price. The two fields remain for `--set` / overrides experiments
(`waves.7.groups.0.hpMul=1.1`) and for an elite slot that has no tier row.

Grunts, bruisers, and skirmishers path toward the **north wall** unless the player is within aggro with line of sight. Siege and sapper units use a tighter aggro disc. Wards screen nearby arrow/javelin/sentry allies.

Each enemy id has a unique `textureKey` (`enemy_<id>`) and four facing PNGs in `public/assets/sprites/enemies/<id>/`.

If a night is missing from JSON, `DataStore.getWaveForNight` falls back to the highest defined night ≤ requested night, then night `1`. Night **20** is the current content limit, not a campaign end: wins keep advancing, and **night 21+** reuse the night-20 wave until their rows are authored.