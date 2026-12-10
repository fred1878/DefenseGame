# Wave progression (`public/data/waves.json`)

Night keys match `save.night` when defense starts. Winning a night increments `save.night`.

Totals below are per night and sum every group the night fields; HP is each group's `enemies.json` HP times its count, with any group `hpMul` folded in. Nights **1–2** are a gentler intro (**grunts** and **skirmishers** only). From night **3** onward, the prior campaign ramp applies: skirmishers, sentry cover, and escalating **slow_siege**, **fast_sapper**, **charger**, **lobber**, **ward**, **caster** and **artillery** alongside the core grunt/bruiser/archer/javelineer mix through night **12**. Nights **5–12** field the **tier-2** bodies of each line (`grunt_t2`, `skirmisher_t2`, …); nights **13–20** are the late campaign: bigger versions of the night-12 mix plus reavers and skirmishers, tier-2 / tier-3 bodies chosen by composition (the heavies tier up first). No campaign night scales bodies with `hpMul` / `damageMul` (the night-12 reaver group carries a no-op ×1): the ramp is authored into the tier rows, and each night's priced challenge (see [ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md)) was held at its old value when the tiers replaced the multipliers — measured in real fights since, it did not hold difficulty (below). Recorded real-fight win rates for nights 13–20 are in [ECONOMY_SIM.md](./ECONOMY_SIM.md).

| Night | rewardGold | Summary |
|------:|-----------:|---------|
| 1 | 70 | Intro, 4 bodies, 220 HP: 4× grunt |
| 2 | 100 | 8 bodies, 377 HP: 5× grunt, 3× skirmisher |
| 3 | 140 | 17 bodies, 795 HP: 5× grunt, 6× skirmisher; ward×2; sentry×2, arrow-rain archer×2 |
| 4 | 170 | 19 bodies, 1,081 HP: 6× grunt, 8× skirmisher; bruiser, siege; sentry×2, archer |
| 5 | 200 | 27 bodies (19 tier-2), 1,529 HP: 9× grunt (5 tier-1, 4 tier-2), 8× skirmisher; sapper×2, siege, charger×2; archer×3, javelineer, reaver |
| 6 | 220 | 25 bodies (22 tier-2), 2,428 HP: 10× grunt, 3× bruiser (2 tier-2); sapper×4, siege, charger, lobber×3; archer×3 |
| 7 | 240 | 30 bodies (18 tier-2), 2,542 HP: 17× grunt (10 tier-2), 2× bruiser; sapper×2, siege×2, charger, lobber, ward; archer×2, javelineer×2 |
| 8 | 240 | 32 bodies (27 tier-2), 2,407 HP: 15× grunt, bruiser; sapper×2, siege×2; lobber×3, ward×2; archer×2, javelineer×5 |
| 9 | 300 | 40 bodies (30 tier-2), 3,803 HP: 15× grunt (9 tier-2), 4× bruiser; sapper×3, siege×2, charger×2, lobber×2, ward×2; archer×4, javelineer×4, caster×2 |
| 10 | 320 | 52 bodies (36 tier-2), 5,597 HP: 17× grunt (9 tier-2), 7× bruiser (4 tier-2); sapper×3, siege×3, charger×2; lobber×6, ward×6; sentry×3, javelineer×3, caster×2 |
| 11 | 340 | 66 bodies (56 tier-2), 6,274 HP: 34× grunt (27 tier-2), 5× bruiser; sapper×4, siege×3, charger×3, lobber×3, ward×4; archer×3, javelineer×4, caster×3 |
| 12 | 370 | Milestone: 86 bodies (61 tier-2), 5,413 HP: 41× grunt (22 tier-2), 9× archer, 8× sapper, 8× lobber, 5× javelineer; 3 siege, 3 charger, 3 ward; reaver×2, caster×3, artillery |
| 13 | 400 | 79 bodies, 8,575 HP: 68 tier-2 and 9 tier-3 bodies (7 skirmishers, 2 bruisers, 2 casters); last spawn 52 s |
| 14 | 500 | 88 bodies, 9,554 HP: 73 tier-2 and 10 tier-3 bodies (8 skirmishers, 2 bruisers, 3 casters), 2 artillery; last spawn 56 s |
| 15 | 600 | 101 bodies, 11,863 HP: 84 tier-2 and 14 tier-3 bodies (8 skirmishers, 4 bruisers, 2 chargers, 3 casters); last spawn 60 s |
| 16 | 700 | 116 bodies, 14,827 HP: 71 tier-2 and 45 tier-3 bodies; last spawn 64 s |
| 17 | 800 | 117 bodies, 17,545 HP: all 117 tier-3; last spawn 68 s |
| 18 | 1000 | 154 bodies, 24,115 HP: all 154 tier-3; last spawn 72 s |
| 19 | 1500 | 178 bodies, 28,354 HP: all 178 tier-3; last spawn 76 s |
| 20 | 2000 | Finale: 232 bodies, 40,418 HP, all tier-3; last spawn 80 s |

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
paid it (that pass's night 6 fielded 21 bodies and won 90%). The shipped counts and rewards that
followed re-authored the waves (night 6 now fields 25 bodies, night 12 82), and on them the replay
is no longer the hard side. 240 fixed-step fights (the ten
`diverse` builds, p10/p50/p90 saves, seed 1, 6 December 2026) win 97 / 90 / 97 / 93 / 97 / 93 /
97 / 90% on nights 5–12, and the power model under-reads them (predicted 82%, real 94%). That
sample is smaller than the 30 Nov one and covers the ten varied builds rather than the 27-strategy
roster, but the builds that lost before now win (no-spend 54% → 83%, destruction 38% → 83%, ranged
63% → 96%): the re-author roughly doubled rewards along with the counts
(70 / 85 / 100 / 115 / 130 / 170 / 175 / 200 → 200 / 220 / 240 / 240 / 300 / 320 / 340 / 370), and
what that gold buys outweighs the extra bodies. Numbers and residuals in
[sim-baselines/fights-nights-5-12.md](./sim-baselines/fights-nights-5-12.md) and the pricing in
[ECONOMY_SIM.md](./ECONOMY_SIM.md).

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