# Wave progression (`public/data/waves.json`)

Night keys match `save.night` when defense starts. Winning a night increments `save.night`.

Counts below are per-night totals (grunt groups summed). Nights **1–2** are a gentler intro (**grunts** and **skirmishers** only). From night **3** onward, the prior campaign ramp applies: skirmishers, sentry cover, and escalating **slow_siege**, **fast_sapper**, **charger**, **lobber**, and **ward** alongside the core grunt/bruiser/archer/javelineer mix through night **12**. Nights **5–12** field the **tier-2** bodies of each line (`grunt_t2`, `skirmisher_t2`, …); nights **13–20** are the late campaign: bigger versions of the night-12 mix plus reavers and skirmishers, tier-2 / tier-3 bodies chosen by composition (the heavies tier up first). No campaign night carries `hpMul` / `damageMul`: the ramp is authored into the tier rows, and each night's priced challenge (see [ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md)) was held at its old value when the tiers replaced the multipliers — measured in real fights since, it did not hold difficulty (below). Recorded real-fight win rates for nights 13–20 are in [ECONOMY_SIM.md](./ECONOMY_SIM.md).

| Night | rewardGold | Summary |
|------:|-----------:|---------|
| 1 | 25 | Intro, 4 bodies, 220 HP: 4× grunt |
| 2 | 32 | 7 bodies, 322 HP: 4× grunt, 3× skirmisher |
| 3 | 40 | 17 bodies, 795 HP: 5× grunt, 6× skirmisher; ward; sentry + arrow-rain archers |
| 4 | 55 | 19 bodies, 1,081 HP: 6× grunt, 8× skirmisher; bruiser, siege, sentry, archer |
| 5 | 70 | 26 tier-2 bodies, 1,554 HP: 8× grunt, 8× skirmisher; sapper×2, siege, charger×2; archer×3, javelineer, reaver |
| 6 | 85 | 21 tier-2 bodies, 1,997 HP: 10× grunt, 2 bruisers; sapper×3, siege, charger, lobber×2; archer×2 |
| 7 | 100 | 17 tier-2 bodies, 1,760 HP: 7× grunt, 2 bruisers; all five specialists; archer, javelineer |
| 8 | 115 | 21 tier-2 bodies, 2,143 HP: 7× grunt, 2 bruisers; siege×2, charger×2; lobber, ward; ranged mix |
| 9 | 130 | 25 tier-2 bodies, 2,412 HP: 10× grunt, 2 bruisers; sapper×2, siege×2, charger×2, lobber×2, ward; archer×2, javelineer×2 |
| 10 | 170 | 30 tier-2 bodies, 2,898 HP: 14× grunt, 2 bruisers; specialist ramp + 2× grunt reinforcement |
| 11 | 175 | 42 tier-2 bodies, 4,290 HP: 16× grunt, 4 bruisers; specialist counts peak before milestone |
| 12 | 200 | Milestone: 43 tier-2 bodies, 4,600 HP: 14× grunt, 5 bruisers, 4 archers, 5 javelineers; 3 siege, 3 charger, 3 lobber, 2 ward, 4 sapper |
| 13 | 215 | 77 enemies, 8,475 HP: 68 tier-2 and 9 tier-3 bodies; 13.3 s spawn window |
| 14 | 230 | 83 enemies, 9,284 HP: 73 tier-2 and 10 tier-3 bodies; 13.6 s spawn window |
| 15 | 245 | 98 enemies, 11,713 HP: 84 tier-2 and 14 tier-3 bodies; 13.6 s spawn window |
| 16 | 260 | 110 enemies, 14,471 HP: 65 tier-2 and 45 tier-3 bodies; 13.9 s spawn window |
| 17 | 280 | 114 enemies, 17,353 HP: 0 tier-2 and 114 tier-3 bodies; 13.9 s spawn window |
| 18 | 300 | 147 enemies, 23,559 HP: 0 tier-2 and 147 tier-3 bodies; 14.8 s spawn window |
| 19 | 320 | 174 enemies, 28,098 HP: 0 tier-2 and 174 tier-3 bodies; 15.9 s spawn window |
| 20 | 360 | 223 enemies, 39,698 HP: 0 tier-2 and 223 tier-3 bodies; 20.5 s spawn window |

**Measured 30 November 2026.** The tier-2 waves were replayed in the real game (648 fixed-step
fights: 27 strategies, p10/p50/p90 saves, seed 1) and the win rate per night is 75 / 90 / 63 /
59 / 69 / 68 / 70 / 79% for nights 5–12. Holding the priced challenge constant did **not** hold
difficulty: the factored waves won 93 / 93 / 94 / 94 / 83 / 78% on nights 7–12, so the tier-2
bodies are some 25 points harder at nights 7–10 — with fewer bodies, and *less* total HP and
damage than the waves they replaced. A damage-weighted price was tried for that and dropped: the
tier rows are HP-heavy (HP ×1.18–1.49, damage ×1.0–1.50 on eleven of the twelve, 1.75 on
`grunt_t2`), so it pushed the four nights that got harder down 2–4%. A count term
(`challenge × (anchor / bodies)^p`) was tried next and also dropped: no exponent in 0.3–0.8
reorders the nights toward the measured order, and the value that could breaks nights 13–20. The
ladder therefore records the budget, not the difficulty — the tiered nights price 0.99–1.01×
their factored twins — which is the finding. Nights 7–10 were then thinned by 21–24% of their priced
budget (22/26/31/38 bodies down to 17/21/25/30, `/gold` 2.41–2.69), and the run that checks
it is `sim.yml` `mode=fight-model`, `task=report`, `nights=7,8,9,10`;
[ECONOMY_SIM.md](./ECONOMY_SIM.md) has the detail. The power model reads the new nights closely (predicted 64%, real 72%);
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