# Wave progression (`public/data/waves.json`)

Night keys match `save.night` when defense starts. Winning a night increments `save.night`.

Totals below are per night and sum every group the night fields; HP is each group's `enemies.json` HP times its count, with any group `hpMul` folded in. Nights **1–2** are a gentler intro (**grunts** and **skirmishers** only). Night **3–5** bring in the support lines and the first siege. From night **6** the campaign steps up, and the **herald**, **splitter** and **shaman** join the **caster** and **artillery** already aimed at the wall. Nights **5–12** mix in **tier-2** bodies. Nights **13–25** are the late campaign: most nights field about 10% fewer bodies than their original line-up (91 at night 13 and 270 at night 25, down from 99 and 299; night 20 fields 252 instead of 275), and night 14 is now at 86 against 107 after the trim below. Every enemy has 15% more HP than its original line, and every tiered variant (`_t2`–`_t5`) also hits 10% harder. Tier-2 bodies give way to tier-3 and, from night 17, tier-4 grunts and bruisers; nights **21–25** are a tier-4 core with a tier-5 spearhead at 24–25. Rewards are unchanged, so the extra toughness is extra difficulty. A 16 December 2026 pass cut counts on nights 9–11 and 14 after the 560-fight real-fight report put their win rates 21, 30, 14 and 12 points below the model's prediction: bodies fall from 52 to 39 at night 9, 72 to 44 at night 10, 89 to 76 at night 11 and 98 to 86 at night 14, and each night's summed `challengeRating` falls by 26%, 40%, 15% and 13%. Rewards and group start times are unchanged; intervals are wider so each trimmed multi-body group keeps its old last-spawn time, and estimated real win rates after the cut are about 71%, 70%, 75% and 82%. No campaign night applies a group multiplier above 1: night 12's reaver group carries zeroed `hpMul`/`damageMul` (both read as ×1) and every other group leaves them out; the ramp is authored into the tier rows (see [ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md)). Recorded real-fight win rates are in [ECONOMY_SIM.md](./ECONOMY_SIM.md).

| Night | rewardGold | Summary |
|------:|-----------:|---------|
| 1 | 70 | Intro, 4 bodies, 252 HP: 4× grunt |
| 2 | 100 | 8 bodies, 432 HP: 5× grunt; 3× skirmisher |
| 3 | 140 | 17 bodies, 913 HP: 5× grunt; 6× skirmisher; 2× sentry; 2× arrow-rain archer; 2× ward |
| 4 | 170 | 19 bodies, 1,242 HP: 6× grunt; 1× bruiser; 8× skirmisher; 2× sentry; 1× arrow-rain archer; 1× siege |
| 5 | 200 | 27 bodies, 1,757 HP: 9× grunt (5 tier-1, 4 tier-2); 8× skirmisher (8 tier-2); 3× arrow-rain archer (3 tier-2); 1× javelineer; 1× siege; 2× sapper (2 tier-2); 2× charger (2 tier-2); 1× reaver |
| 6 | 220 | 31 bodies, 3,204 HP: 12× grunt (12 tier-2); 3× bruiser (1 tier-1, 2 tier-2); 4× arrow-rain archer (4 tier-2); 1× siege; 5× sapper (5 tier-2); 1× charger; 3× lobber (3 tier-2); 1× caster; 1× herald |
| 7 | 240 | 36 bodies, 3,405 HP: 20× grunt (8 tier-1, 12 tier-2); 2× bruiser (2 tier-2); 2× arrow-rain archer (2 tier-2); 2× javelineer (2 tier-2); 2× siege; 2× sapper (2 tier-2); 1× charger; 1× lobber; 1× ward; 1× caster; 1× herald; 1× splitter |
| 8 | 240 | 40 bodies, 3,433 HP: 18× grunt (18 tier-2); 1× bruiser (1 tier-2); 2× arrow-rain archer (2 tier-2); 6× javelineer (6 tier-2); 2× siege (2 tier-2); 2× sapper (2 tier-2); 3× lobber; 2× ward; 1× caster; 1× herald (1 tier-2); 1× splitter (1 tier-2); 1× shaman |
| 9 | 300 | 39 bodies, 4,403 HP: 15× grunt (6 tier-1, 9 tier-2); 4× bruiser (4 tier-2); 4× arrow-rain archer (4 tier-2); 2× javelineer (2 tier-2); 1× siege (1 tier-2); 3× sapper (3 tier-2); 1× charger (1 tier-2); 1× lobber (1 tier-2); 1× ward; 1× caster; 1× artillery; 2× herald (2 tier-2); 1× splitter (1 tier-2); 1× shaman (1 tier-2); 1× rime caster |
| 10 | 320 | 44 bodies, 5,437 HP: 15× grunt (8 tier-1, 7 tier-2); 6× bruiser (3 tier-1, 3 tier-2); 2× sentry; 2× javelineer (2 tier-2); 2× siege (2 tier-2); 2× sapper (2 tier-2); 1× charger (1 tier-2); 4× lobber (4 tier-2); 4× ward (4 tier-2); 1× caster; 1× artillery; 1× herald (1 tier-2); 1× splitter (1 tier-2); 1× shaman (1 tier-2); 1× rime caster |
| 11 | 340 | 76 bodies, 8,238 HP: 35× grunt (7 tier-1, 28 tier-2); 5× bruiser (5 tier-2); 3× arrow-rain archer (3 tier-2); 4× javelineer (4 tier-2); 3× siege (3 tier-2); 4× sapper (4 tier-2); 3× charger (3 tier-2); 3× lobber (3 tier-2); 4× ward (4 tier-2); 3× caster; 1× artillery (1 tier-2); 3× herald (3 tier-2); 2× splitter (2 tier-2); 2× shaman (2 tier-2); 1× rime caster |
| 12 | 370 | Milestone: 115 bodies, 8,715 HP: 49× grunt (23 tier-1, 26 tier-2); 11× arrow-rain archer (11 tier-2); 6× javelineer (6 tier-2); 4× siege (4 tier-2); 10× sapper (10 tier-2); 4× charger (4 tier-2); 10× lobber (10 tier-2); 4× ward (4 tier-2); 2× reaver; 4× caster; 2× artillery; 3× herald (3 tier-2); 3× splitter (3 tier-2); 2× shaman (2 tier-2); 1× rime caster |
| 13 | 400 | 91 bodies, 11,397 HP: 26× grunt (26 tier-2); 9× bruiser (7 tier-2, 2 tier-3); 7× skirmisher (7 tier-3); 6× arrow-rain archer (6 tier-2); 7× javelineer (7 tier-2); 5× siege (5 tier-2); 6× sapper (6 tier-2); 5× charger (5 tier-2); 5× lobber (5 tier-2); 5× ward (5 tier-2); 1× reaver (1 tier-2); 2× caster (2 tier-2); 1× artillery (1 tier-2); 2× herald (2 tier-3); 2× splitter (2 tier-3); 2× shaman (2 tier-3) |
| 14 | 500 | 86 bodies, 10,953 HP: 25× grunt (25 tier-2); 9× bruiser (7 tier-2, 2 tier-3); 8× skirmisher (8 tier-3); 4× arrow-rain archer (4 tier-2); 6× javelineer (6 tier-2); 4× siege (4 tier-2); 5× sapper (5 tier-2); 5× charger (5 tier-2); 4× lobber (4 tier-2); 4× ward (4 tier-2); 2× reaver (2 tier-2); 2× caster (2 tier-2); 2× artillery; 2× herald (2 tier-3); 2× splitter (2 tier-3); 2× shaman (2 tier-3) |
| 15 | 600 | 118 bodies, 16,627 HP: 32× grunt (29 tier-2, 3 tier-4); 14× bruiser (9 tier-2, 5 tier-3); 8× skirmisher (8 tier-3); 6× arrow-rain archer (6 tier-2); 9× javelineer (9 tier-2); 6× siege (6 tier-2); 8× sapper (8 tier-2); 9× charger (7 tier-2, 2 tier-3); 5× lobber (5 tier-2); 5× ward (5 tier-2); 3× reaver (3 tier-2); 3× caster (3 tier-2); 2× artillery (2 tier-3); 3× herald (3 tier-3); 3× splitter (3 tier-3); 2× shaman (2 tier-3) |
| 16 | 700 | 134 bodies, 21,626 HP: 33× grunt (33 tier-2); 16× bruiser (14 tier-3, 2 tier-4); 11× skirmisher (11 tier-3); 8× arrow-rain archer (8 tier-2); 11× javelineer (11 tier-2); 5× siege (5 tier-3); 9× sapper (9 tier-2); 9× charger (9 tier-3); 6× lobber (6 tier-2); 5× ward (5 tier-3); 5× reaver (5 tier-3); 5× caster (5 tier-2); 2× artillery (2 tier-2); 3× herald (3 tier-3); 3× splitter (3 tier-3); 3× shaman (3 tier-3) |
| 17 | 800 | 127 bodies, 22,112 HP: 31× grunt (25 tier-3, 6 tier-4); 15× bruiser (15 tier-3); 12× skirmisher (12 tier-3); 6× arrow-rain archer (6 tier-3); 8× javelineer (8 tier-3); 6× siege (6 tier-3); 8× sapper (8 tier-3); 12× charger (12 tier-3); 5× lobber (5 tier-3); 7× ward (7 tier-3); 4× reaver (4 tier-3); 3× caster (3 tier-3); 3× herald (3 tier-3); 3× splitter (3 tier-3); 3× shaman (3 tier-3); 1× rime caster (1 tier-3) |
| 18 | 1000 | 167 bodies, 32,082 HP: 37× grunt (30 tier-3, 7 tier-4); 23× bruiser (21 tier-3, 2 tier-4); 14× skirmisher (14 tier-3); 7× arrow-rain archer (7 tier-3); 10× javelineer (10 tier-3); 13× siege (13 tier-3); 11× sapper (11 tier-3); 15× charger (15 tier-3); 6× lobber (6 tier-3); 7× ward (7 tier-3); 6× reaver (6 tier-3); 4× caster (4 tier-3); 4× artillery (3 tier-3, 1 tier-4); 3× herald (3 tier-3); 4× splitter (4 tier-3); 3× shaman (3 tier-3) |
| 19 | 1500 | 190 bodies, 37,757 HP: 40× grunt (33 tier-3, 7 tier-4); 27× bruiser (24 tier-3, 3 tier-4); 16× skirmisher (16 tier-3); 8× arrow-rain archer (8 tier-3); 12× javelineer (12 tier-3); 17× siege (17 tier-3); 12× sapper (12 tier-3); 19× charger (19 tier-3); 7× lobber (7 tier-3); 11× ward (11 tier-3); 7× reaver (7 tier-3); 4× caster (4 tier-3); 2× herald (2 tier-4); 4× splitter (4 tier-3); 3× shaman (3 tier-3); 1× rime caster (1 tier-4) |
| 20 | 2000 | Endgame: 252 bodies, 54,672 HP: 54× grunt (40 tier-3, 10 tier-4, 4 tier-5); 43× bruiser (39 tier-3, 4 tier-4); 20× skirmisher (20 tier-3); 10× arrow-rain archer (10 tier-3); 13× javelineer (13 tier-3); 23× siege (23 tier-3); 14× sapper (14 tier-3); 23× charger (23 tier-3); 9× lobber (9 tier-3); 13× ward (13 tier-3); 9× reaver (9 tier-3); 5× caster (5 tier-3); 6× artillery (4 tier-3, 2 tier-4); 3× herald (3 tier-4); 3× splitter (3 tier-4); 3× shaman (3 tier-4); 1× rime caster (1 tier-4) |
| 21 | 2100 | 229 bodies, 62,205 HP: 67× grunt (67 tier-4); 26× bruiser (26 tier-4); 17× skirmisher (17 tier-4); 12× arrow-rain archer (12 tier-4); 12× javelineer (12 tier-4); 12× siege (12 tier-4); 14× sapper (14 tier-4); 21× charger (21 tier-4); 9× lobber (9 tier-4); 9× ward (9 tier-4); 9× reaver (9 tier-4); 3× caster (3 tier-4); 3× artillery (3 tier-4); 5× herald (5 tier-4); 5× splitter (5 tier-4); 5× shaman (5 tier-4) |
| 22 | 2300 | 235 bodies, 63,595 HP: 71× grunt (66 tier-4, 5 tier-5); 26× bruiser (26 tier-4); 17× skirmisher (17 tier-4); 12× arrow-rain archer (12 tier-4); 12× javelineer (12 tier-4); 12× siege (12 tier-4); 14× sapper (14 tier-4); 22× charger (22 tier-4); 9× lobber (9 tier-4); 9× ward (9 tier-4); 9× reaver (9 tier-4); 3× caster (3 tier-4); 3× artillery (3 tier-4); 5× herald (5 tier-4); 5× splitter (5 tier-4); 5× shaman (5 tier-4); 1× rime caster (1 tier-5) |
| 23 | 2600 | 252 bodies, 67,612 HP: 75× grunt (68 tier-4, 7 tier-5); 27× bruiser (27 tier-4); 17× skirmisher (17 tier-4); 13× arrow-rain archer (13 tier-4); 13× javelineer (13 tier-4); 13× siege (13 tier-4); 15× sapper (15 tier-4); 24× charger (24 tier-4); 10× lobber (10 tier-4); 10× ward (10 tier-4); 10× reaver (10 tier-4); 3× caster (3 tier-4); 4× artillery (3 tier-4, 1 tier-5); 5× herald (5 tier-4); 5× splitter (5 tier-4); 5× shaman (5 tier-4); 3× rime caster (3 tier-5) |
| 24 | 3000 | 266 bodies, 76,264 HP: 84× grunt (74 tier-4, 10 tier-5); 31× bruiser (31 tier-4); 7× skirmisher (7 tier-5); 14× arrow-rain archer (14 tier-4); 14× javelineer (14 tier-4); 14× siege (14 tier-4); 16× sapper (16 tier-4); 20× charger (16 tier-4, 4 tier-5); 12× lobber (12 tier-4); 12× ward (12 tier-4); 12× reaver (12 tier-4); 3× caster (3 tier-5); 3× artillery (3 tier-5); 7× herald (4 tier-4, 3 tier-5); 8× splitter (5 tier-4, 3 tier-5); 9× shaman (6 tier-4, 3 tier-5) |
| 25 | 3500 | Finale: 270 bodies, 96,009 HP: 85× grunt (44 tier-4, 41 tier-5); 33× bruiser (10 tier-4, 23 tier-5); 13× skirmisher (13 tier-5); 10× arrow-rain archer (10 tier-5); 10× javelineer (10 tier-5); 10× siege (10 tier-5); 19× sapper (19 tier-5); 18× charger (18 tier-5); 8× lobber (8 tier-5); 14× ward (14 tier-5); 8× reaver (8 tier-5); 4× caster (4 tier-5); 7× artillery (3 tier-4, 4 tier-5); 9× herald (5 tier-4, 4 tier-5); 9× splitter (5 tier-4, 4 tier-5); 10× shaman (5 tier-4, 5 tier-5); 3× rime caster (3 tier-4) |

**Spawn timing.** The groups and counts stay as authored. Each group's `atMs` and `intervalMs` are spread so the mix changes across the night instead of arriving as one pile: fodder opens, sappers and ranged cut through, then chargers, siege and wards, then bruisers and javelineers, then a second push and a closer that changes each night. Slow groups spawn earlier than fast ones so they reach the fight with the wave instead of trailing behind it. Nights 6–12 end their spawns by 24–35 s, nights 13–20 by 42–56 s, and nights 21–25 by 49–58 s.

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
paid it (that pass's night 6 fielded 21 bodies and won 90%). The shipped counts and rewards that followed re-authored the waves (night 6 fielded 25 bodies, night 12 82 at that time; the December rework raised them to 31 and 115), and on them the replay is no longer the hard side. 240 fixed-step fights (the ten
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

No campaign night applies a multiplier above 1 any more: night 12's reaver
group stores `hpMul: 0` and `damageMul: 0` as a no-op (the runtime reads
non-positive values as 1), and every other group omits both fields. A stronger
kind of body is a tier row (`grunt_t2`, `grunt_t3`), which the player can see
and the challenge report can price. The two fields remain for `--set` / overrides experiments
(`waves.7.groups.0.hpMul=1.1`) and for an elite slot that has no tier row.

Grunts, bruisers, and skirmishers path toward the **north wall** unless the player is within aggro with line of sight. Siege and sapper units use a tighter aggro disc. Wards screen nearby arrow/javelin/sentry allies.

Each enemy id has a unique `textureKey` (`enemy_<id>`) and four facing PNGs in `public/assets/sprites/enemies/<id>/`.

If a night is missing from JSON, `DataStore.getWaveForNight` falls back to the highest defined night ≤ requested night, then night `1`. Night **25** is the current content limit, not a campaign end: wins keep advancing, and **night 26+** reuse the night-25 wave until their rows are authored.