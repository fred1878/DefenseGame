# Wave progression (`public/data/waves.json`)

Night keys match `save.night` when defense starts. Winning a night increments `save.night`.

Totals below are per night and sum every group the night fields; HP is each group's `enemies.json` HP times its count, with any group `hpMul` folded in. Nights **1–2** are a gentler intro (**grunts** and **skirmishers** only). Night **3–5** bring in the support lines and the first siege. From night **6** the campaign steps up: each night fields 15–35% more bodies than it used to, and the **herald**, **splitter** and **shaman** join the **caster** and **artillery** already aimed at the wall. Nights **5–12** mix in **tier-2** bodies; nights **13–20** are the late campaign, where tier-2 bodies give way to tier-3 and, from night 17, tier-4 grunts and bruisers. Nights **21–25** are new: a tier-4 core with a tier-5 spearhead at 24–25. Rewards for nights 6–20 are unchanged, so the extra bodies are extra difficulty. No campaign night scales bodies with `hpMul` / `damageMul`: the ramp is authored into the tier rows (see [ENEMY_CHALLENGE.md](./ENEMY_CHALLENGE.md)). Recorded real-fight win rates are in [ECONOMY_SIM.md](./ECONOMY_SIM.md).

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
| 9 | 300 | 52 bodies, 5,729 HP: 18× grunt (7 tier-1, 11 tier-2); 5× bruiser (5 tier-2); 5× arrow-rain archer (5 tier-2); 4× javelineer (4 tier-2); 2× siege (2 tier-2); 4× sapper (4 tier-2); 2× charger (2 tier-2); 2× lobber (2 tier-2); 2× ward; 3× caster; 1× artillery; 2× herald (2 tier-2); 1× splitter (1 tier-2); 1× shaman (1 tier-2) |
| 10 | 320 | 72 bodies, 8,753 HP: 20× grunt (10 tier-1, 10 tier-2); 9× bruiser (4 tier-1, 5 tier-2); 4× sentry; 4× javelineer (4 tier-2); 4× siege (4 tier-2); 4× sapper (4 tier-2); 2× charger (2 tier-2); 8× lobber (8 tier-2); 7× ward (7 tier-2); 3× caster; 1× artillery; 2× herald (2 tier-2); 2× splitter (2 tier-2); 2× shaman (2 tier-2) |
| 11 | 340 | 89 bodies, 9,591 HP: 40× grunt (8 tier-1, 32 tier-2); 6× bruiser (6 tier-2); 4× arrow-rain archer (4 tier-2); 5× javelineer (5 tier-2); 4× siege (4 tier-2); 5× sapper (5 tier-2); 4× charger (4 tier-2); 4× lobber (4 tier-2); 4× ward (4 tier-2); 5× caster; 1× artillery (1 tier-2); 3× herald (3 tier-2); 2× splitter (2 tier-2); 2× shaman (2 tier-2) |
| 12 | 370 | Milestone: 115 bodies, 8,715 HP: 49× grunt (23 tier-1, 26 tier-2); 11× arrow-rain archer (11 tier-2); 6× javelineer (6 tier-2); 4× siege (4 tier-2); 10× sapper (10 tier-2); 4× charger (4 tier-2); 10× lobber (10 tier-2); 4× ward (4 tier-2); 2× reaver; 5× caster; 2× artillery; 3× herald (3 tier-2); 3× splitter (3 tier-2); 2× shaman (2 tier-2) |
| 13 | 400 | 99 bodies, 12,325 HP: 28× grunt (28 tier-2); 10× bruiser (8 tier-2, 2 tier-3); 8× skirmisher (8 tier-3); 7× arrow-rain archer (7 tier-2); 8× javelineer (8 tier-2); 5× siege (5 tier-2); 7× sapper (7 tier-2); 6× charger (6 tier-2); 5× lobber (5 tier-2); 5× ward (5 tier-2); 1× reaver (1 tier-2); 2× caster (2 tier-2); 1× artillery (1 tier-2); 2× herald (2 tier-3); 2× splitter (2 tier-3); 2× shaman (2 tier-3) |
| 14 | 500 | 107 bodies, 13,360 HP: 30× grunt (30 tier-2); 11× bruiser (9 tier-2, 2 tier-3); 9× skirmisher (9 tier-3); 6× arrow-rain archer (6 tier-2); 8× javelineer (8 tier-2); 5× siege (5 tier-2); 7× sapper (7 tier-2); 7× charger (7 tier-2); 5× lobber (5 tier-2); 5× ward (5 tier-2); 3× reaver (3 tier-2); 3× caster (3 tier-2); 2× artillery; 2× herald (2 tier-3); 2× splitter (2 tier-3); 2× shaman (2 tier-3) |
| 15 | 600 | 128 bodies, 17,796 HP: 35× grunt (32 tier-2, 3 tier-4); 15× bruiser (10 tier-2, 5 tier-3); 9× skirmisher (9 tier-3); 7× arrow-rain archer (7 tier-2); 10× javelineer (10 tier-2); 7× siege (7 tier-2); 9× sapper (9 tier-2); 10× charger (8 tier-2, 2 tier-3); 5× lobber (5 tier-2); 5× ward (5 tier-2); 3× reaver (3 tier-2); 3× caster (3 tier-2); 2× artillery (2 tier-3); 3× herald (3 tier-3); 3× splitter (3 tier-3); 2× shaman (2 tier-3) |
| 16 | 700 | 146 bodies, 23,207 HP: 37× grunt (37 tier-2); 17× bruiser (15 tier-3, 2 tier-4); 12× skirmisher (12 tier-3); 9× arrow-rain archer (9 tier-2); 12× javelineer (12 tier-2); 6× siege (6 tier-3); 10× sapper (10 tier-2); 10× charger (10 tier-3); 7× lobber (7 tier-2); 5× ward (5 tier-3); 5× reaver (5 tier-3); 5× caster (5 tier-2); 2× artillery (2 tier-2); 3× herald (3 tier-3); 3× splitter (3 tier-3); 3× shaman (3 tier-3) |
| 17 | 800 | 140 bodies, 24,619 HP: 34× grunt (27 tier-3, 7 tier-4); 17× bruiser (17 tier-3); 13× skirmisher (13 tier-3); 7× arrow-rain archer (7 tier-3); 9× javelineer (9 tier-3); 7× siege (7 tier-3); 9× sapper (9 tier-3); 13× charger (13 tier-3); 6× lobber (6 tier-3); 8× ward (8 tier-3); 4× reaver (4 tier-3); 4× caster (4 tier-3); 3× herald (3 tier-3); 3× splitter (3 tier-3); 3× shaman (3 tier-3) |
| 18 | 1000 | 184 bodies, 35,222 HP: 41× grunt (33 tier-3, 8 tier-4); 25× bruiser (23 tier-3, 2 tier-4); 15× skirmisher (15 tier-3); 8× arrow-rain archer (8 tier-3); 11× javelineer (11 tier-3); 15× siege (15 tier-3); 12× sapper (12 tier-3); 17× charger (17 tier-3); 7× lobber (7 tier-3); 8× ward (8 tier-3); 7× reaver (7 tier-3); 4× caster (4 tier-3); 4× artillery (3 tier-3, 1 tier-4); 3× herald (3 tier-3); 4× splitter (4 tier-3); 3× shaman (3 tier-3) |
| 19 | 1500 | 211 bodies, 41,882 HP: 45× grunt (37 tier-3, 8 tier-4); 30× bruiser (27 tier-3, 3 tier-4); 18× skirmisher (18 tier-3); 9× arrow-rain archer (9 tier-3); 13× javelineer (13 tier-3); 19× siege (19 tier-3); 13× sapper (13 tier-3); 21× charger (21 tier-3); 8× lobber (8 tier-3); 13× ward (13 tier-3); 8× reaver (8 tier-3); 5× caster (4 tier-3, 1 tier-4); 2× herald (2 tier-4); 4× splitter (4 tier-3); 3× shaman (3 tier-3) |
| 20 | 2000 | Endgame: 275 bodies, 59,469 HP: 59× grunt (44 tier-3, 11 tier-4, 4 tier-5); 47× bruiser (43 tier-3, 4 tier-4); 22× skirmisher (22 tier-3); 11× arrow-rain archer (11 tier-3); 14× javelineer (14 tier-3); 25× siege (25 tier-3); 15× sapper (15 tier-3); 25× charger (25 tier-3); 10× lobber (10 tier-3); 15× ward (15 tier-3); 10× reaver (10 tier-3); 7× caster (6 tier-3, 1 tier-4); 6× artillery (4 tier-3, 2 tier-4); 3× herald (3 tier-4); 3× splitter (3 tier-4); 3× shaman (3 tier-4) |
| 21 | 2100 | 252 bodies, 68,757 HP: 74× grunt (74 tier-4); 29× bruiser (29 tier-4); 19× skirmisher (19 tier-4); 13× arrow-rain archer (13 tier-4); 13× javelineer (13 tier-4); 13× siege (13 tier-4); 16× sapper (16 tier-4); 24× charger (24 tier-4); 10× lobber (10 tier-4); 10× ward (10 tier-4); 10× reaver (10 tier-4); 3× caster (3 tier-4); 3× artillery (3 tier-4); 5× herald (5 tier-4); 5× splitter (5 tier-4); 5× shaman (5 tier-4) |
| 22 | 2300 | 262 bodies, 71,027 HP: 79× grunt (73 tier-4, 6 tier-5); 29× bruiser (29 tier-4); 19× skirmisher (19 tier-4); 13× arrow-rain archer (13 tier-4); 13× javelineer (13 tier-4); 13× siege (13 tier-4); 16× sapper (16 tier-4); 25× charger (25 tier-4); 10× lobber (10 tier-4); 10× ward (10 tier-4); 10× reaver (10 tier-4); 4× caster (3 tier-4, 1 tier-5); 3× artillery (3 tier-4); 6× herald (6 tier-4); 6× splitter (6 tier-4); 6× shaman (6 tier-4) |
| 23 | 2600 | 279 bodies, 75,044 HP: 83× grunt (75 tier-4, 8 tier-5); 30× bruiser (30 tier-4); 19× skirmisher (19 tier-4); 14× arrow-rain archer (14 tier-4); 14× javelineer (14 tier-4); 14× siege (14 tier-4); 17× sapper (17 tier-4); 27× charger (27 tier-4); 11× lobber (11 tier-4); 11× ward (11 tier-4); 11× reaver (11 tier-4); 6× caster (3 tier-4, 3 tier-5); 4× artillery (3 tier-4, 1 tier-5); 6× herald (6 tier-4); 6× splitter (6 tier-4); 6× shaman (6 tier-4) |
| 24 | 3000 | 291 bodies, 83,403 HP: 93× grunt (82 tier-4, 11 tier-5); 34× bruiser (34 tier-4); 8× skirmisher (8 tier-5); 15× arrow-rain archer (15 tier-4); 15× javelineer (15 tier-4); 15× siege (15 tier-4); 18× sapper (18 tier-4); 22× charger (18 tier-4, 4 tier-5); 13× lobber (13 tier-4); 13× ward (13 tier-4); 13× reaver (13 tier-4); 3× caster (3 tier-5); 3× artillery (3 tier-5); 7× herald (4 tier-4, 3 tier-5); 9× splitter (6 tier-4, 3 tier-5); 10× shaman (7 tier-4, 3 tier-5) |
| 25 | 3500 | Finale: 299 bodies, 105,791 HP: 95× grunt (49 tier-4, 46 tier-5); 36× bruiser (11 tier-4, 25 tier-5); 14× skirmisher (14 tier-5); 11× arrow-rain archer (11 tier-5); 11× javelineer (11 tier-5); 11× siege (11 tier-5); 21× sapper (21 tier-5); 20× charger (20 tier-5); 9× lobber (9 tier-5); 16× ward (16 tier-5); 9× reaver (9 tier-5); 7× caster (3 tier-4, 4 tier-5); 7× artillery (3 tier-4, 4 tier-5); 10× herald (6 tier-4, 4 tier-5); 10× splitter (6 tier-4, 4 tier-5); 12× shaman (6 tier-4, 6 tier-5) |

**Spawn timing.** The groups and counts stay as authored. Each group's `atMs` and `intervalMs` are spread so the mix changes across the night instead of arriving as one pile: fodder opens, sappers and ranged cut through, then chargers, siege and wards, then bruisers and javelineers, then a second push and a closer that changes each night. Nights 6–12 end their spawns by 24–38 s, nights 13–20 by 42–65 s, and the new nights 21–25 by 56–81 s.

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

No campaign night uses them any more — a stronger kind of body is a tier row
(`grunt_t2`, `grunt_t3`), which the player can see and the challenge report can
price. The two fields remain for `--set` / overrides experiments
(`waves.7.groups.0.hpMul=1.1`) and for an elite slot that has no tier row.

Grunts, bruisers, and skirmishers path toward the **north wall** unless the player is within aggro with line of sight. Siege and sapper units use a tighter aggro disc. Wards screen nearby arrow/javelin/sentry allies.

Each enemy id has a unique `textureKey` (`enemy_<id>`) and four facing PNGs in `public/assets/sprites/enemies/<id>/`.

If a night is missing from JSON, `DataStore.getWaveForNight` falls back to the highest defined night ≤ requested night, then night `1`. Night **25** is the current content limit, not a campaign end: wins keep advancing, and **night 26+** reuse the night-25 wave until their rows are authored.