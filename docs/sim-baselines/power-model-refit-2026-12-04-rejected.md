This table is the **rejected 4 December 2026 refit** scored on its own replay
(offence 0 / defence 0.3 / wall 0.8): its `offenceWeight` landed on the bottom
of the search grid, so it prices no damage and was never applied to
`DEFAULT_POWER_MODEL`. It is kept unedited as history; the shipped model is the
constant in `src/sim/economy/power.ts`, which is what a report scores with
`model` blank (see `crowd-control-sweep.md` and `fights-nights-5-12.md`).
Machine-readable form: `docs/sim-baselines/power-model-refit-2026-12-04-rejected.json`.

Fights: 1259. Predicted 37%, real 83%. Log loss 0.923 (95% CI 0.904–0.942), Brier 0.355 (95% CI 0.347–0.364).
Dropped 1 of 1260 recorded fights before scoring: 1 hit the time cap.


| Night | Fights | Predicted | Real | Residual |
|---|---|---|---|---|
| 7 | 90 | 49% | 93% | -45 pts |
| 8 | 90 | 47% | 98% | -51 pts |
| 9 | 90 | 46% | 98% | -52 pts |
| 10 | 90 | 42% | 90% | -48 pts |
| 11 | 90 | 38% | 81% | -43 pts |
| 12 | 90 | 34% | 76% | -41 pts |
| 13 | 90 | 37% | 78% | -41 pts |
| 14 | 90 | 38% | 89% | -51 pts |
| 15 | 90 | 36% | 76% | -39 pts |
| 16 | 90 | 34% | 78% | -43 pts |
| 17 | 89 | 34% | 73% | -39 pts |
| 18 | 90 | 29% | 84% | -55 pts |
| 19 | 90 | 27% | 76% | -48 pts |
| 20 | 90 | 25% | 79% | -53 pts |

| Night | Losses | Wall fell | Player died |
|---|---|---|---|
| 7 | 6 | 6 | 0 |
| 8 | 2 | 2 | 0 |
| 9 | 2 | 2 | 0 |
| 10 | 9 | 9 | 0 |
| 11 | 17 | 15 | 2 |
| 12 | 22 | 21 | 1 |
| 13 | 20 | 19 | 1 |
| 14 | 10 | 8 | 2 |
| 15 | 22 | 22 | 0 |
| 16 | 20 | 18 | 2 |
| 17 | 24 | 24 | 0 |
| 18 | 14 | 14 | 0 |
| 19 | 22 | 22 | 0 |
| 20 | 19 | 18 | 1 |

| Strategy | Fights | Predicted | Real | Residual |
|---|---|---|---|---|
| adaptive | 42 | 39% | 86% | -47 pts |
| balanced | 42 | 34% | 76% | -42 pts |
| blade | 42 | 37% | 86% | -49 pts |
| destruction | 42 | 30% | 93% | -63 pts |
| fire-caster | 42 | 37% | 95% | -58 pts |
| fortifier | 42 | 32% | 90% | -59 pts |
| frost-caster | 42 | 37% | 98% | -61 pts |
| gear-first | 42 | 33% | 86% | -53 pts |
| hybrid | 42 | 35% | 86% | -50 pts |
| kairos | 42 | 30% | 95% | -65 pts |
| lightning-caster | 41 | 37% | 88% | -51 pts |
| lookahead | 42 | 35% | 88% | -53 pts |
| melee-dps | 42 | 37% | 83% | -47 pts |
| no-spend | 42 | 15% | 57% | -42 pts |
| potion-hoarder | 42 | 43% | 81% | -38 pts |
| ranged | 42 | 33% | 86% | -52 pts |
| request-flipper | 42 | 35% | 90% | -56 pts |
| reroller | 42 | 33% | 83% | -50 pts |
| saver | 42 | 36% | 86% | -50 pts |
| shop-investor | 42 | 32% | 86% | -53 pts |
| spell-caster | 42 | 37% | 81% | -44 pts |
| survivor | 42 | 50% | 69% | -19 pts |
| survivor-caster | 42 | 50% | 88% | -38 pts |
| survivor-gear | 42 | 49% | 83% | -35 pts |
| survivor-walls | 42 | 54% | 62% | -8 pts |
| sustain | 42 | 43% | 81% | -38 pts |
| tank | 42 | 40% | 79% | -39 pts |
| wager | 42 | 30% | 83% | -53 pts |
| wall-turtle | 42 | 44% | 81% | -37 pts |
| walls-first | 42 | 37% | 76% | -39 pts |

| Night | Strategy | Fights | Predicted | Real | Residual |
|---|---|---|---|---|---|
| 7 | adaptive | 3 | 52% | 100% | -48 pts |
| 7 | balanced | 3 | 48% | 100% | -52 pts |
| 7 | blade | 3 | 48% | 100% | -52 pts |
| 7 | destruction | 3 | 43% | 100% | -57 pts |
| 7 | fire-caster | 3 | 47% | 100% | -53 pts |
| 7 | fortifier | 3 | 44% | 100% | -56 pts |
| 7 | frost-caster | 3 | 50% | 100% | -50 pts |
| 7 | gear-first | 3 | 47% | 100% | -53 pts |
| 7 | hybrid | 3 | 51% | 100% | -49 pts |
| 7 | kairos | 3 | 38% | 100% | -62 pts |
| 7 | lightning-caster | 3 | 47% | 67% | -20 pts |
| 7 | lookahead | 3 | 49% | 100% | -51 pts |
| 7 | melee-dps | 3 | 46% | 100% | -54 pts |
| 7 | no-spend | 3 | 27% | 67% | -39 pts |
| 7 | potion-hoarder | 3 | 56% | 67% | -11 pts |
| 7 | ranged | 3 | 43% | 100% | -57 pts |
| 7 | request-flipper | 3 | 47% | 100% | -53 pts |
| 7 | reroller | 3 | 43% | 100% | -57 pts |
| 7 | saver | 3 | 49% | 67% | -17 pts |
| 7 | shop-investor | 3 | 39% | 100% | -61 pts |
| 7 | spell-caster | 3 | 48% | 100% | -52 pts |
| 7 | survivor | 3 | 61% | 100% | -39 pts |
| 7 | survivor-caster | 3 | 58% | 100% | -42 pts |
| 7 | survivor-gear | 3 | 56% | 67% | -11 pts |
| 7 | survivor-walls | 3 | 65% | 100% | -35 pts |
| 7 | sustain | 3 | 49% | 100% | -51 pts |
| 7 | tank | 3 | 52% | 67% | -15 pts |
| 7 | wager | 3 | 47% | 100% | -53 pts |
| 7 | wall-turtle | 3 | 59% | 100% | -41 pts |
| 7 | walls-first | 3 | 51% | 100% | -49 pts |
| 8 | adaptive | 3 | 47% | 100% | -53 pts |
| 8 | balanced | 3 | 49% | 100% | -51 pts |
| 8 | blade | 3 | 48% | 100% | -52 pts |
| 8 | destruction | 3 | 42% | 100% | -58 pts |
| 8 | fire-caster | 3 | 47% | 100% | -53 pts |
| 8 | fortifier | 3 | 45% | 100% | -55 pts |
| 8 | frost-caster | 3 | 47% | 100% | -53 pts |
| 8 | gear-first | 3 | 41% | 100% | -59 pts |
| 8 | hybrid | 3 | 48% | 100% | -52 pts |
| 8 | kairos | 3 | 36% | 100% | -64 pts |
| 8 | lightning-caster | 3 | 50% | 67% | -17 pts |
| 8 | lookahead | 3 | 47% | 100% | -53 pts |
| 8 | melee-dps | 3 | 43% | 100% | -57 pts |
| 8 | no-spend | 3 | 24% | 100% | -76 pts |
| 8 | potion-hoarder | 3 | 57% | 100% | -43 pts |
| 8 | ranged | 3 | 42% | 100% | -58 pts |
| 8 | request-flipper | 3 | 46% | 100% | -54 pts |
| 8 | reroller | 3 | 42% | 100% | -58 pts |
| 8 | saver | 3 | 49% | 100% | -51 pts |
| 8 | shop-investor | 3 | 36% | 100% | -64 pts |
| 8 | spell-caster | 3 | 46% | 100% | -54 pts |
| 8 | survivor | 3 | 57% | 100% | -43 pts |
| 8 | survivor-caster | 3 | 55% | 100% | -45 pts |
| 8 | survivor-gear | 3 | 54% | 100% | -46 pts |
| 8 | survivor-walls | 3 | 63% | 100% | -37 pts |
| 8 | sustain | 3 | 57% | 100% | -43 pts |
| 8 | tank | 3 | 51% | 100% | -49 pts |
| 8 | wager | 3 | 41% | 67% | -25 pts |
| 8 | wall-turtle | 3 | 56% | 100% | -44 pts |
| 8 | walls-first | 3 | 49% | 100% | -51 pts |
| 9 | adaptive | 3 | 50% | 100% | -50 pts |
| 9 | balanced | 3 | 47% | 100% | -53 pts |
| 9 | blade | 3 | 45% | 100% | -55 pts |
| 9 | destruction | 3 | 39% | 100% | -61 pts |
| 9 | fire-caster | 3 | 44% | 100% | -56 pts |
| 9 | fortifier | 3 | 39% | 100% | -61 pts |
| 9 | frost-caster | 3 | 42% | 100% | -58 pts |
| 9 | gear-first | 3 | 41% | 100% | -59 pts |
| 9 | hybrid | 3 | 45% | 100% | -55 pts |
| 9 | kairos | 3 | 34% | 100% | -66 pts |
| 9 | lightning-caster | 3 | 49% | 100% | -51 pts |
| 9 | lookahead | 3 | 48% | 100% | -52 pts |
| 9 | melee-dps | 3 | 43% | 100% | -57 pts |
| 9 | no-spend | 3 | 23% | 100% | -77 pts |
| 9 | potion-hoarder | 3 | 56% | 100% | -44 pts |
| 9 | ranged | 3 | 44% | 100% | -56 pts |
| 9 | request-flipper | 3 | 42% | 100% | -58 pts |
| 9 | reroller | 3 | 42% | 100% | -58 pts |
| 9 | saver | 3 | 46% | 100% | -54 pts |
| 9 | shop-investor | 3 | 38% | 100% | -62 pts |
| 9 | spell-caster | 3 | 47% | 100% | -53 pts |
| 9 | survivor | 3 | 57% | 100% | -43 pts |
| 9 | survivor-caster | 3 | 58% | 100% | -42 pts |
| 9 | survivor-gear | 3 | 55% | 100% | -45 pts |
| 9 | survivor-walls | 3 | 63% | 33% | +29 pts |
| 9 | sustain | 3 | 52% | 100% | -48 pts |
| 9 | tank | 3 | 50% | 100% | -50 pts |
| 9 | wager | 3 | 40% | 100% | -60 pts |
| 9 | wall-turtle | 3 | 56% | 100% | -44 pts |
| 9 | walls-first | 3 | 46% | 100% | -54 pts |
| 10 | adaptive | 3 | 46% | 100% | -54 pts |
| 10 | balanced | 3 | 38% | 67% | -28 pts |
| 10 | blade | 3 | 39% | 67% | -28 pts |
| 10 | destruction | 3 | 37% | 100% | -63 pts |
| 10 | fire-caster | 3 | 40% | 100% | -60 pts |
| 10 | fortifier | 3 | 36% | 67% | -31 pts |
| 10 | frost-caster | 3 | 46% | 100% | -54 pts |
| 10 | gear-first | 3 | 35% | 100% | -65 pts |
| 10 | hybrid | 3 | 37% | 67% | -29 pts |
| 10 | kairos | 3 | 33% | 67% | -34 pts |
| 10 | lightning-caster | 3 | 42% | 100% | -58 pts |
| 10 | lookahead | 3 | 40% | 67% | -27 pts |
| 10 | melee-dps | 3 | 44% | 100% | -56 pts |
| 10 | no-spend | 3 | 17% | 100% | -83 pts |
| 10 | potion-hoarder | 3 | 50% | 100% | -50 pts |
| 10 | ranged | 3 | 40% | 67% | -27 pts |
| 10 | request-flipper | 3 | 40% | 100% | -60 pts |
| 10 | reroller | 3 | 36% | 100% | -64 pts |
| 10 | saver | 3 | 42% | 100% | -58 pts |
| 10 | shop-investor | 3 | 36% | 100% | -64 pts |
| 10 | spell-caster | 3 | 39% | 100% | -61 pts |
| 10 | survivor | 3 | 56% | 100% | -44 pts |
| 10 | survivor-caster | 3 | 53% | 100% | -47 pts |
| 10 | survivor-gear | 3 | 52% | 67% | -15 pts |
| 10 | survivor-walls | 3 | 59% | 100% | -41 pts |
| 10 | sustain | 3 | 52% | 100% | -48 pts |
| 10 | tank | 3 | 47% | 67% | -20 pts |
| 10 | wager | 3 | 35% | 100% | -65 pts |
| 10 | wall-turtle | 3 | 50% | 100% | -50 pts |
| 10 | walls-first | 3 | 42% | 100% | -58 pts |
| 11 | adaptive | 3 | 44% | 100% | -56 pts |
| 11 | balanced | 3 | 35% | 100% | -65 pts |
| 11 | blade | 3 | 35% | 100% | -65 pts |
| 11 | destruction | 3 | 31% | 100% | -69 pts |
| 11 | fire-caster | 3 | 38% | 67% | -28 pts |
| 11 | fortifier | 3 | 34% | 100% | -66 pts |
| 11 | frost-caster | 3 | 39% | 100% | -61 pts |
| 11 | gear-first | 3 | 35% | 100% | -65 pts |
| 11 | hybrid | 3 | 39% | 67% | -27 pts |
| 11 | kairos | 3 | 29% | 100% | -71 pts |
| 11 | lightning-caster | 3 | 38% | 100% | -62 pts |
| 11 | lookahead | 3 | 36% | 100% | -64 pts |
| 11 | melee-dps | 3 | 38% | 67% | -28 pts |
| 11 | no-spend | 3 | 15% | 67% | -52 pts |
| 11 | potion-hoarder | 3 | 44% | 67% | -22 pts |
| 11 | ranged | 3 | 33% | 100% | -67 pts |
| 11 | request-flipper | 3 | 34% | 33% | +0 pts |
| 11 | reroller | 3 | 35% | 100% | -65 pts |
| 11 | saver | 3 | 36% | 100% | -64 pts |
| 11 | shop-investor | 3 | 32% | 67% | -34 pts |
| 11 | spell-caster | 3 | 41% | 67% | -26 pts |
| 11 | survivor | 3 | 54% | 67% | -13 pts |
| 11 | survivor-caster | 3 | 50% | 100% | -50 pts |
| 11 | survivor-gear | 3 | 51% | 100% | -49 pts |
| 11 | survivor-walls | 3 | 55% | 100% | -45 pts |
| 11 | sustain | 3 | 46% | 67% | -21 pts |
| 11 | tank | 3 | 41% | 33% | +8 pts |
| 11 | wager | 3 | 31% | 67% | -36 pts |
| 11 | wall-turtle | 3 | 47% | 33% | +14 pts |
| 11 | walls-first | 3 | 39% | 67% | -28 pts |
| 12 | adaptive | 3 | 37% | 33% | +4 pts |
| 12 | balanced | 3 | 30% | 67% | -37 pts |
| 12 | blade | 3 | 35% | 100% | -65 pts |
| 12 | destruction | 3 | 25% | 100% | -75 pts |
| 12 | fire-caster | 3 | 33% | 100% | -67 pts |
| 12 | fortifier | 3 | 30% | 67% | -37 pts |
| 12 | frost-caster | 3 | 32% | 100% | -68 pts |
| 12 | gear-first | 3 | 28% | 67% | -38 pts |
| 12 | hybrid | 3 | 33% | 67% | -34 pts |
| 12 | kairos | 3 | 27% | 100% | -73 pts |
| 12 | lightning-caster | 3 | 35% | 100% | -65 pts |
| 12 | lookahead | 3 | 31% | 100% | -69 pts |
| 12 | melee-dps | 3 | 34% | 67% | -33 pts |
| 12 | no-spend | 3 | 13% | 0% | +13 pts |
| 12 | potion-hoarder | 3 | 41% | 67% | -26 pts |
| 12 | ranged | 3 | 30% | 100% | -70 pts |
| 12 | request-flipper | 3 | 33% | 100% | -67 pts |
| 12 | reroller | 3 | 28% | 33% | -6 pts |
| 12 | saver | 3 | 33% | 67% | -34 pts |
| 12 | shop-investor | 3 | 28% | 33% | -5 pts |
| 12 | spell-caster | 3 | 35% | 67% | -31 pts |
| 12 | survivor | 3 | 50% | 67% | -17 pts |
| 12 | survivor-caster | 3 | 50% | 100% | -50 pts |
| 12 | survivor-gear | 3 | 42% | 100% | -58 pts |
| 12 | survivor-walls | 3 | 53% | 67% | -13 pts |
| 12 | sustain | 3 | 38% | 33% | +5 pts |
| 12 | tank | 3 | 35% | 67% | -32 pts |
| 12 | wager | 3 | 33% | 100% | -67 pts |
| 12 | wall-turtle | 3 | 42% | 100% | -58 pts |
| 12 | walls-first | 3 | 35% | 100% | -65 pts |
| 13 | adaptive | 3 | 39% | 67% | -27 pts |
| 13 | balanced | 3 | 37% | 67% | -30 pts |
| 13 | blade | 3 | 39% | 100% | -61 pts |
| 13 | destruction | 3 | 31% | 67% | -36 pts |
| 13 | fire-caster | 3 | 38% | 100% | -62 pts |
| 13 | fortifier | 3 | 27% | 100% | -73 pts |
| 13 | frost-caster | 3 | 39% | 100% | -61 pts |
| 13 | gear-first | 3 | 32% | 67% | -35 pts |
| 13 | hybrid | 3 | 35% | 67% | -32 pts |
| 13 | kairos | 3 | 29% | 100% | -71 pts |
| 13 | lightning-caster | 3 | 39% | 67% | -27 pts |
| 13 | lookahead | 3 | 38% | 67% | -29 pts |
| 13 | melee-dps | 3 | 36% | 100% | -64 pts |
| 13 | no-spend | 3 | 15% | 33% | -18 pts |
| 13 | potion-hoarder | 3 | 43% | 33% | +9 pts |
| 13 | ranged | 3 | 33% | 67% | -33 pts |
| 13 | request-flipper | 3 | 34% | 100% | -66 pts |
| 13 | reroller | 3 | 31% | 67% | -36 pts |
| 13 | saver | 3 | 33% | 67% | -34 pts |
| 13 | shop-investor | 3 | 32% | 67% | -34 pts |
| 13 | spell-caster | 3 | 42% | 100% | -58 pts |
| 13 | survivor | 3 | 48% | 33% | +15 pts |
| 13 | survivor-caster | 3 | 50% | 100% | -50 pts |
| 13 | survivor-gear | 3 | 47% | 100% | -53 pts |
| 13 | survivor-walls | 3 | 57% | 67% | -9 pts |
| 13 | sustain | 3 | 43% | 100% | -57 pts |
| 13 | tank | 3 | 40% | 67% | -27 pts |
| 13 | wager | 3 | 29% | 100% | -71 pts |
| 13 | wall-turtle | 3 | 46% | 100% | -54 pts |
| 13 | walls-first | 3 | 34% | 67% | -33 pts |
| 14 | adaptive | 3 | 40% | 100% | -60 pts |
| 14 | balanced | 3 | 29% | 100% | -71 pts |
| 14 | blade | 3 | 41% | 33% | +8 pts |
| 14 | destruction | 3 | 31% | 67% | -36 pts |
| 14 | fire-caster | 3 | 43% | 100% | -57 pts |
| 14 | fortifier | 3 | 31% | 100% | -69 pts |
| 14 | frost-caster | 3 | 43% | 100% | -57 pts |
| 14 | gear-first | 3 | 35% | 100% | -65 pts |
| 14 | hybrid | 3 | 33% | 100% | -67 pts |
| 14 | kairos | 3 | 32% | 100% | -68 pts |
| 14 | lightning-caster | 3 | 37% | 100% | -63 pts |
| 14 | lookahead | 3 | 31% | 100% | -69 pts |
| 14 | melee-dps | 3 | 37% | 100% | -63 pts |
| 14 | no-spend | 3 | 14% | 67% | -53 pts |
| 14 | potion-hoarder | 3 | 43% | 100% | -57 pts |
| 14 | ranged | 3 | 36% | 100% | -64 pts |
| 14 | request-flipper | 3 | 33% | 100% | -67 pts |
| 14 | reroller | 3 | 35% | 100% | -65 pts |
| 14 | saver | 3 | 36% | 67% | -30 pts |
| 14 | shop-investor | 3 | 35% | 100% | -65 pts |
| 14 | spell-caster | 3 | 40% | 100% | -60 pts |
| 14 | survivor | 3 | 54% | 33% | +20 pts |
| 14 | survivor-caster | 3 | 55% | 100% | -45 pts |
| 14 | survivor-gear | 3 | 53% | 100% | -47 pts |
| 14 | survivor-walls | 3 | 57% | 67% | -10 pts |
| 14 | sustain | 3 | 44% | 100% | -56 pts |
| 14 | tank | 3 | 42% | 100% | -58 pts |
| 14 | wager | 3 | 29% | 100% | -71 pts |
| 14 | wall-turtle | 3 | 46% | 67% | -21 pts |
| 14 | walls-first | 3 | 35% | 67% | -31 pts |
| 15 | adaptive | 3 | 36% | 67% | -31 pts |
| 15 | balanced | 3 | 32% | 33% | -1 pts |
| 15 | blade | 3 | 35% | 100% | -65 pts |
| 15 | destruction | 3 | 28% | 100% | -72 pts |
| 15 | fire-caster | 3 | 38% | 100% | -62 pts |
| 15 | fortifier | 3 | 33% | 100% | -67 pts |
| 15 | frost-caster | 3 | 37% | 67% | -29 pts |
| 15 | gear-first | 3 | 33% | 67% | -34 pts |
| 15 | hybrid | 3 | 33% | 100% | -67 pts |
| 15 | kairos | 3 | 27% | 100% | -73 pts |
| 15 | lightning-caster | 3 | 38% | 100% | -62 pts |
| 15 | lookahead | 3 | 34% | 67% | -33 pts |
| 15 | melee-dps | 3 | 36% | 33% | +3 pts |
| 15 | no-spend | 3 | 13% | 0% | +13 pts |
| 15 | potion-hoarder | 3 | 43% | 67% | -24 pts |
| 15 | ranged | 3 | 29% | 100% | -71 pts |
| 15 | request-flipper | 3 | 34% | 67% | -32 pts |
| 15 | reroller | 3 | 32% | 67% | -35 pts |
| 15 | saver | 3 | 34% | 100% | -66 pts |
| 15 | shop-investor | 3 | 33% | 100% | -67 pts |
| 15 | spell-caster | 3 | 35% | 67% | -31 pts |
| 15 | survivor | 3 | 51% | 100% | -49 pts |
| 15 | survivor-caster | 3 | 51% | 67% | -16 pts |
| 15 | survivor-gear | 3 | 55% | 33% | +21 pts |
| 15 | survivor-walls | 3 | 56% | 67% | -11 pts |
| 15 | sustain | 3 | 44% | 100% | -56 pts |
| 15 | tank | 3 | 39% | 33% | +6 pts |
| 15 | wager | 3 | 26% | 100% | -74 pts |
| 15 | wall-turtle | 3 | 45% | 67% | -22 pts |
| 15 | walls-first | 3 | 37% | 100% | -63 pts |
| 16 | adaptive | 3 | 35% | 67% | -32 pts |
| 16 | balanced | 3 | 29% | 67% | -38 pts |
| 16 | blade | 3 | 38% | 100% | -62 pts |
| 16 | destruction | 3 | 26% | 67% | -41 pts |
| 16 | fire-caster | 3 | 35% | 100% | -65 pts |
| 16 | fortifier | 3 | 27% | 67% | -39 pts |
| 16 | frost-caster | 3 | 38% | 100% | -62 pts |
| 16 | gear-first | 3 | 27% | 67% | -40 pts |
| 16 | hybrid | 3 | 31% | 100% | -69 pts |
| 16 | kairos | 3 | 31% | 67% | -35 pts |
| 16 | lightning-caster | 3 | 32% | 67% | -35 pts |
| 16 | lookahead | 3 | 30% | 67% | -37 pts |
| 16 | melee-dps | 3 | 34% | 100% | -66 pts |
| 16 | no-spend | 3 | 12% | 67% | -54 pts |
| 16 | potion-hoarder | 3 | 40% | 100% | -60 pts |
| 16 | ranged | 3 | 32% | 67% | -35 pts |
| 16 | request-flipper | 3 | 34% | 100% | -66 pts |
| 16 | reroller | 3 | 31% | 100% | -69 pts |
| 16 | saver | 3 | 34% | 67% | -33 pts |
| 16 | shop-investor | 3 | 31% | 67% | -35 pts |
| 16 | spell-caster | 3 | 33% | 100% | -67 pts |
| 16 | survivor | 3 | 48% | 100% | -52 pts |
| 16 | survivor-caster | 3 | 48% | 100% | -52 pts |
| 16 | survivor-gear | 3 | 46% | 100% | -54 pts |
| 16 | survivor-walls | 3 | 51% | 0% | +51 pts |
| 16 | sustain | 3 | 41% | 67% | -26 pts |
| 16 | tank | 3 | 36% | 67% | -31 pts |
| 16 | wager | 3 | 28% | 100% | -72 pts |
| 16 | wall-turtle | 3 | 42% | 67% | -25 pts |
| 16 | walls-first | 3 | 35% | 33% | +1 pts |
| 17 | adaptive | 3 | 32% | 67% | -34 pts |
| 17 | balanced | 3 | 33% | 33% | 0 pts |
| 17 | blade | 3 | 34% | 100% | -66 pts |
| 17 | destruction | 3 | 27% | 100% | -73 pts |
| 17 | fire-caster | 3 | 36% | 100% | -64 pts |
| 17 | fortifier | 3 | 28% | 100% | -72 pts |
| 17 | frost-caster | 3 | 31% | 100% | -69 pts |
| 17 | gear-first | 3 | 30% | 100% | -70 pts |
| 17 | hybrid | 3 | 29% | 33% | -4 pts |
| 17 | kairos | 3 | 31% | 100% | -69 pts |
| 17 | lightning-caster | 2 | 37% | 100% | -63 pts |
| 17 | lookahead | 3 | 29% | 100% | -71 pts |
| 17 | melee-dps | 3 | 33% | 33% | 0 pts |
| 17 | no-spend | 3 | 11% | 33% | -22 pts |
| 17 | potion-hoarder | 3 | 38% | 67% | -28 pts |
| 17 | ranged | 3 | 30% | 100% | -70 pts |
| 17 | request-flipper | 3 | 31% | 67% | -36 pts |
| 17 | reroller | 3 | 31% | 67% | -36 pts |
| 17 | saver | 3 | 34% | 100% | -66 pts |
| 17 | shop-investor | 3 | 33% | 67% | -34 pts |
| 17 | spell-caster | 3 | 38% | 0% | +38 pts |
| 17 | survivor | 3 | 48% | 33% | +15 pts |
| 17 | survivor-caster | 3 | 48% | 100% | -52 pts |
| 17 | survivor-gear | 3 | 47% | 100% | -53 pts |
| 17 | survivor-walls | 3 | 50% | 33% | +17 pts |
| 17 | sustain | 3 | 39% | 100% | -61 pts |
| 17 | tank | 3 | 37% | 100% | -63 pts |
| 17 | wager | 3 | 26% | 67% | -40 pts |
| 17 | wall-turtle | 3 | 39% | 33% | +6 pts |
| 17 | walls-first | 3 | 36% | 67% | -31 pts |
| 18 | adaptive | 3 | 29% | 100% | -71 pts |
| 18 | balanced | 3 | 28% | 67% | -39 pts |
| 18 | blade | 3 | 30% | 67% | -36 pts |
| 18 | destruction | 3 | 21% | 100% | -79 pts |
| 18 | fire-caster | 3 | 29% | 100% | -71 pts |
| 18 | fortifier | 3 | 24% | 100% | -76 pts |
| 18 | frost-caster | 3 | 27% | 100% | -73 pts |
| 18 | gear-first | 3 | 23% | 67% | -44 pts |
| 18 | hybrid | 3 | 29% | 100% | -71 pts |
| 18 | kairos | 3 | 26% | 100% | -74 pts |
| 18 | lightning-caster | 3 | 29% | 100% | -71 pts |
| 18 | lookahead | 3 | 27% | 100% | -73 pts |
| 18 | melee-dps | 3 | 32% | 100% | -68 pts |
| 18 | no-spend | 3 | 9% | 67% | -58 pts |
| 18 | potion-hoarder | 3 | 31% | 100% | -69 pts |
| 18 | ranged | 3 | 24% | 67% | -43 pts |
| 18 | request-flipper | 3 | 27% | 100% | -73 pts |
| 18 | reroller | 3 | 26% | 100% | -74 pts |
| 18 | saver | 3 | 28% | 67% | -38 pts |
| 18 | shop-investor | 3 | 28% | 100% | -72 pts |
| 18 | spell-caster | 3 | 28% | 67% | -39 pts |
| 18 | survivor | 3 | 45% | 67% | -22 pts |
| 18 | survivor-caster | 3 | 44% | 67% | -23 pts |
| 18 | survivor-gear | 3 | 43% | 67% | -23 pts |
| 18 | survivor-walls | 3 | 45% | 67% | -22 pts |
| 18 | sustain | 3 | 36% | 67% | -31 pts |
| 18 | tank | 3 | 31% | 100% | -69 pts |
| 18 | wager | 3 | 20% | 67% | -46 pts |
| 18 | wall-turtle | 3 | 33% | 67% | -34 pts |
| 18 | walls-first | 3 | 31% | 100% | -69 pts |
| 19 | adaptive | 3 | 27% | 100% | -73 pts |
| 19 | balanced | 3 | 24% | 100% | -76 pts |
| 19 | blade | 3 | 26% | 67% | -41 pts |
| 19 | destruction | 3 | 19% | 100% | -81 pts |
| 19 | fire-caster | 3 | 26% | 100% | -74 pts |
| 19 | fortifier | 3 | 23% | 67% | -44 pts |
| 19 | frost-caster | 3 | 25% | 100% | -75 pts |
| 19 | gear-first | 3 | 26% | 67% | -41 pts |
| 19 | hybrid | 3 | 28% | 100% | -72 pts |
| 19 | kairos | 3 | 26% | 100% | -74 pts |
| 19 | lightning-caster | 3 | 25% | 67% | -42 pts |
| 19 | lookahead | 3 | 24% | 67% | -43 pts |
| 19 | melee-dps | 3 | 30% | 67% | -37 pts |
| 19 | no-spend | 3 | 8% | 67% | -59 pts |
| 19 | potion-hoarder | 3 | 29% | 67% | -38 pts |
| 19 | ranged | 3 | 26% | 67% | -41 pts |
| 19 | request-flipper | 3 | 26% | 100% | -74 pts |
| 19 | reroller | 3 | 26% | 33% | -7 pts |
| 19 | saver | 3 | 26% | 100% | -74 pts |
| 19 | shop-investor | 3 | 26% | 100% | -74 pts |
| 19 | spell-caster | 3 | 26% | 100% | -74 pts |
| 19 | survivor | 3 | 40% | 33% | +7 pts |
| 19 | survivor-caster | 3 | 41% | 33% | +8 pts |
| 19 | survivor-gear | 3 | 44% | 67% | -23 pts |
| 19 | survivor-walls | 3 | 41% | 33% | +7 pts |
| 19 | sustain | 3 | 32% | 67% | -35 pts |
| 19 | tank | 3 | 28% | 100% | -72 pts |
| 19 | wager | 3 | 19% | 67% | -48 pts |
| 19 | wall-turtle | 3 | 30% | 100% | -70 pts |
| 19 | walls-first | 3 | 28% | 33% | -5 pts |
| 20 | adaptive | 3 | 27% | 100% | -73 pts |
| 20 | balanced | 3 | 25% | 67% | -41 pts |
| 20 | blade | 3 | 24% | 67% | -43 pts |
| 20 | destruction | 3 | 17% | 100% | -83 pts |
| 20 | fire-caster | 3 | 24% | 67% | -43 pts |
| 20 | fortifier | 3 | 23% | 100% | -77 pts |
| 20 | frost-caster | 3 | 24% | 100% | -76 pts |
| 20 | gear-first | 3 | 24% | 100% | -76 pts |
| 20 | hybrid | 3 | 24% | 100% | -76 pts |
| 20 | kairos | 3 | 24% | 100% | -76 pts |
| 20 | lightning-caster | 3 | 25% | 100% | -75 pts |
| 20 | lookahead | 3 | 26% | 100% | -74 pts |
| 20 | melee-dps | 3 | 27% | 100% | -73 pts |
| 20 | no-spend | 3 | 7% | 33% | -27 pts |
| 20 | potion-hoarder | 3 | 27% | 100% | -73 pts |
| 20 | ranged | 3 | 25% | 67% | -42 pts |
| 20 | request-flipper | 3 | 24% | 100% | -76 pts |
| 20 | reroller | 3 | 26% | 100% | -74 pts |
| 20 | saver | 3 | 26% | 100% | -74 pts |
| 20 | shop-investor | 3 | 25% | 100% | -75 pts |
| 20 | spell-caster | 3 | 20% | 67% | -47 pts |
| 20 | survivor | 3 | 38% | 33% | +5 pts |
| 20 | survivor-caster | 3 | 39% | 67% | -28 pts |
| 20 | survivor-gear | 3 | 38% | 67% | -29 pts |
| 20 | survivor-walls | 3 | 35% | 33% | +2 pts |
| 20 | sustain | 3 | 32% | 33% | -1 pts |
| 20 | tank | 3 | 28% | 100% | -72 pts |
| 20 | wager | 3 | 15% | 33% | -19 pts |
| 20 | wall-turtle | 3 | 27% | 100% | -73 pts |
| 20 | walls-first | 3 | 22% | 33% | -12 pts |

Regime shift at 14 → 15: the wall's share of losses moves 80% → 100% while the real win rate moves 89% → 76%.

| Strategy | Before | After | Δ | z |
|---|---|---|---|---|
| survivor-caster | 100% | 72% | -28 pts | -2.8 |
| survivor-walls | 79% | 39% | -40 pts | -2.7 |
| spell-caster | 92% | 67% | -25 pts | -2.0 |
| balanced | 88% | 61% | -26 pts | -2.0 |
| walls-first | 88% | 61% | -26 pts | -2.0 |
| melee-dps | 92% | 72% | -19 pts | -1.7 |
| survivor-gear | 92% | 72% | -19 pts | -1.7 |
| wager | 92% | 72% | -19 pts | -1.7 |
| no-spend | 67% | 44% | -22 pts | -1.4 |
| gear-first | 92% | 78% | -14 pts | -1.3 |
| ranged | 92% | 78% | -14 pts | -1.3 |
| sustain | 88% | 72% | -15 pts | -1.2 |
| wall-turtle | 88% | 72% | -15 pts | -1.2 |
| frost-caster | 100% | 94% | -6 pts | -1.2 |
| survivor | 75% | 61% | -14 pts | -1.0 |
| reroller | 88% | 78% | -10 pts | -0.8 |
| lookahead | 92% | 83% | -8 pts | -0.8 |
| adaptive | 88% | 83% | -4 pts | -0.4 |
| blade | 88% | 83% | -4 pts | -0.4 |
| fortifier | 92% | 89% | -3 pts | -0.3 |
| request-flipper | 92% | 89% | -3 pts | -0.3 |
| fire-caster | 96% | 94% | -1 pts | -0.2 |
| kairos | 96% | 94% | -1 pts | -0.2 |
| lightning-caster | 88% | 88% | +1 pts | 0.1 |
| potion-hoarder | 79% | 83% | +4 pts | 0.3 |
| destruction | 92% | 94% | +3 pts | 0.3 |
| hybrid | 83% | 89% | +6 pts | 0.5 |
| saver | 83% | 89% | +6 pts | 0.5 |
| shop-investor | 83% | 89% | +6 pts | 0.5 |
| tank | 75% | 83% | +8 pts | 0.7 |

Residuals (predicted minus real): -46 pts overall, mean absolute +46 pts per night and +46 pts per strategy.

Content: waves@f2255236 enemies@feccea4d player@8c6c0688 spells@98f9f382 items@0279c286 model@a73a2f8a

