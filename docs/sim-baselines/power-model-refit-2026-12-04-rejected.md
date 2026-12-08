This table is the **rejected 4 December 2026 refit** (offence 0 / defence 0.3 /
wall 0.8): its `offenceWeight` landed on the bottom of the search grid, so it
prices no damage — a strike, a spell and a bomb all cost zero — and it was never
applied to `DEFAULT_POWER_MODEL`. Its coefficients are kept unedited as history;
the figures below re-score that model on the current data, which is how far off a
model with no offence term sits. The shipped model is the constant in
`src/sim/economy/power.ts`, which is what a report scores with `model` blank (see
`crowd-control-sweep.md` and `fights-nights-5-12.md`). Machine-readable form:
`docs/sim-baselines/power-model-refit-2026-12-04-rejected.json`.

Fights: 1260. Predicted 37%, real 97%. Log loss 1.021 (95% CI 1.003–1.039), Brier 0.399 (95% CI 0.391–0.407).

| Night | Fights | Predicted | Real | Residual |
|---|---|---|---|---|
| 7 | 90 | 49% | 98% | -49 pts |
| 8 | 90 | 46% | 99% | -53 pts |
| 9 | 90 | 46% | 100% | -54 pts |
| 10 | 90 | 41% | 97% | -56 pts |
| 11 | 90 | 39% | 99% | -60 pts |
| 12 | 90 | 35% | 99% | -64 pts |
| 13 | 90 | 38% | 98% | -60 pts |
| 14 | 90 | 38% | 99% | -61 pts |
| 15 | 90 | 36% | 99% | -63 pts |
| 16 | 90 | 34% | 98% | -64 pts |
| 17 | 90 | 34% | 93% | -60 pts |
| 18 | 90 | 30% | 94% | -65 pts |
| 19 | 90 | 28% | 92% | -64 pts |
| 20 | 90 | 26% | 96% | -70 pts |

| Night | Losses | Wall fell | Player died |
|---|---|---|---|
| 7 | 2 | 0 | 2 |
| 8 | 1 | 1 | 0 |
| 9 | 0 | 0 | 0 |
| 10 | 3 | 1 | 2 |
| 11 | 1 | 1 | 0 |
| 12 | 1 | 0 | 1 |
| 13 | 2 | 0 | 2 |
| 14 | 1 | 0 | 1 |
| 15 | 1 | 1 | 0 |
| 16 | 2 | 2 | 0 |
| 17 | 6 | 5 | 1 |
| 18 | 5 | 3 | 2 |
| 19 | 7 | 6 | 1 |
| 20 | 4 | 4 | 0 |

| Strategy | Fights | Predicted | Real | Residual |
|---|---|---|---|---|
| adaptive | 42 | 38% | 100% | -62 pts |
| balanced | 42 | 35% | 100% | -65 pts |
| blade | 42 | 37% | 100% | -63 pts |
| destruction | 42 | 31% | 98% | -67 pts |
| fire-caster | 42 | 37% | 100% | -63 pts |
| fortifier | 42 | 33% | 100% | -67 pts |
| frost-caster | 42 | 38% | 100% | -62 pts |
| gear-first | 42 | 33% | 100% | -67 pts |
| hybrid | 42 | 35% | 95% | -60 pts |
| kairos | 42 | 28% | 100% | -72 pts |
| lightning-caster | 42 | 37% | 100% | -63 pts |
| lookahead | 42 | 35% | 100% | -65 pts |
| melee-dps | 42 | 36% | 100% | -64 pts |
| no-spend | 42 | 14% | 86% | -71 pts |
| potion-hoarder | 42 | 35% | 95% | -60 pts |
| ranged | 42 | 33% | 95% | -62 pts |
| request-flipper | 42 | 35% | 98% | -63 pts |
| reroller | 42 | 34% | 100% | -66 pts |
| saver | 42 | 37% | 98% | -61 pts |
| shop-investor | 42 | 32% | 100% | -68 pts |
| spell-caster | 42 | 38% | 100% | -62 pts |
| survivor | 42 | 51% | 90% | -40 pts |
| survivor-caster | 42 | 51% | 95% | -44 pts |
| survivor-gear | 42 | 48% | 86% | -37 pts |
| survivor-walls | 42 | 53% | 83% | -30 pts |
| sustain | 42 | 44% | 100% | -56 pts |
| tank | 42 | 39% | 100% | -61 pts |
| wager | 42 | 31% | 95% | -65 pts |
| wall-turtle | 42 | 44% | 100% | -56 pts |
| walls-first | 42 | 38% | 100% | -62 pts |

| Night | Strategy | Fights | Predicted | Real | Residual |
|---|---|---|---|---|---|
| 7 | adaptive | 3 | 52% | 100% | -48 pts |
| 7 | balanced | 3 | 48% | 100% | -52 pts |
| 7 | blade | 3 | 49% | 100% | -51 pts |
| 7 | destruction | 3 | 43% | 100% | -57 pts |
| 7 | fire-caster | 3 | 50% | 100% | -50 pts |
| 7 | fortifier | 3 | 44% | 100% | -56 pts |
| 7 | frost-caster | 3 | 48% | 100% | -52 pts |
| 7 | gear-first | 3 | 48% | 100% | -52 pts |
| 7 | hybrid | 3 | 51% | 100% | -49 pts |
| 7 | kairos | 3 | 33% | 100% | -67 pts |
| 7 | lightning-caster | 3 | 50% | 100% | -50 pts |
| 7 | lookahead | 3 | 48% | 100% | -52 pts |
| 7 | melee-dps | 3 | 48% | 100% | -52 pts |
| 7 | no-spend | 3 | 27% | 100% | -73 pts |
| 7 | potion-hoarder | 3 | 44% | 100% | -56 pts |
| 7 | ranged | 3 | 48% | 67% | -19 pts |
| 7 | request-flipper | 3 | 49% | 100% | -51 pts |
| 7 | reroller | 3 | 43% | 100% | -57 pts |
| 7 | saver | 3 | 50% | 67% | -17 pts |
| 7 | shop-investor | 3 | 37% | 100% | -63 pts |
| 7 | spell-caster | 3 | 48% | 100% | -52 pts |
| 7 | survivor | 3 | 59% | 100% | -41 pts |
| 7 | survivor-caster | 3 | 63% | 100% | -37 pts |
| 7 | survivor-gear | 3 | 57% | 100% | -43 pts |
| 7 | survivor-walls | 3 | 66% | 100% | -34 pts |
| 7 | sustain | 3 | 51% | 100% | -49 pts |
| 7 | tank | 3 | 54% | 100% | -46 pts |
| 7 | wager | 3 | 43% | 100% | -57 pts |
| 7 | wall-turtle | 3 | 58% | 100% | -42 pts |
| 7 | walls-first | 3 | 51% | 100% | -49 pts |
| 8 | adaptive | 3 | 50% | 100% | -50 pts |
| 8 | balanced | 3 | 46% | 100% | -54 pts |
| 8 | blade | 3 | 47% | 100% | -53 pts |
| 8 | destruction | 3 | 41% | 100% | -59 pts |
| 8 | fire-caster | 3 | 48% | 100% | -52 pts |
| 8 | fortifier | 3 | 45% | 100% | -55 pts |
| 8 | frost-caster | 3 | 46% | 100% | -54 pts |
| 8 | gear-first | 3 | 42% | 100% | -58 pts |
| 8 | hybrid | 3 | 47% | 100% | -53 pts |
| 8 | kairos | 3 | 30% | 100% | -70 pts |
| 8 | lightning-caster | 3 | 49% | 100% | -51 pts |
| 8 | lookahead | 3 | 45% | 100% | -55 pts |
| 8 | melee-dps | 3 | 43% | 100% | -57 pts |
| 8 | no-spend | 3 | 25% | 100% | -75 pts |
| 8 | potion-hoarder | 3 | 43% | 67% | -24 pts |
| 8 | ranged | 3 | 44% | 100% | -56 pts |
| 8 | request-flipper | 3 | 47% | 100% | -53 pts |
| 8 | reroller | 3 | 43% | 100% | -57 pts |
| 8 | saver | 3 | 47% | 100% | -53 pts |
| 8 | shop-investor | 3 | 36% | 100% | -64 pts |
| 8 | spell-caster | 3 | 48% | 100% | -52 pts |
| 8 | survivor | 3 | 59% | 100% | -41 pts |
| 8 | survivor-caster | 3 | 54% | 100% | -46 pts |
| 8 | survivor-gear | 3 | 54% | 100% | -46 pts |
| 8 | survivor-walls | 3 | 61% | 100% | -39 pts |
| 8 | sustain | 3 | 53% | 100% | -47 pts |
| 8 | tank | 3 | 50% | 100% | -50 pts |
| 8 | wager | 3 | 44% | 100% | -56 pts |
| 8 | wall-turtle | 3 | 54% | 100% | -46 pts |
| 8 | walls-first | 3 | 48% | 100% | -52 pts |
| 9 | adaptive | 3 | 50% | 100% | -50 pts |
| 9 | balanced | 3 | 41% | 100% | -59 pts |
| 9 | blade | 3 | 46% | 100% | -54 pts |
| 9 | destruction | 3 | 39% | 100% | -61 pts |
| 9 | fire-caster | 3 | 47% | 100% | -53 pts |
| 9 | fortifier | 3 | 43% | 100% | -57 pts |
| 9 | frost-caster | 3 | 44% | 100% | -56 pts |
| 9 | gear-first | 3 | 45% | 100% | -55 pts |
| 9 | hybrid | 3 | 47% | 100% | -53 pts |
| 9 | kairos | 3 | 32% | 100% | -68 pts |
| 9 | lightning-caster | 3 | 49% | 100% | -51 pts |
| 9 | lookahead | 3 | 45% | 100% | -55 pts |
| 9 | melee-dps | 3 | 47% | 100% | -53 pts |
| 9 | no-spend | 3 | 21% | 100% | -79 pts |
| 9 | potion-hoarder | 3 | 43% | 100% | -57 pts |
| 9 | ranged | 3 | 42% | 100% | -58 pts |
| 9 | request-flipper | 3 | 44% | 100% | -56 pts |
| 9 | reroller | 3 | 41% | 100% | -59 pts |
| 9 | saver | 3 | 48% | 100% | -52 pts |
| 9 | shop-investor | 3 | 38% | 100% | -62 pts |
| 9 | spell-caster | 3 | 46% | 100% | -54 pts |
| 9 | survivor | 3 | 58% | 100% | -42 pts |
| 9 | survivor-caster | 3 | 59% | 100% | -41 pts |
| 9 | survivor-gear | 3 | 56% | 100% | -44 pts |
| 9 | survivor-walls | 3 | 64% | 100% | -36 pts |
| 9 | sustain | 3 | 55% | 100% | -45 pts |
| 9 | tank | 3 | 49% | 100% | -51 pts |
| 9 | wager | 3 | 43% | 100% | -57 pts |
| 9 | wall-turtle | 3 | 53% | 100% | -47 pts |
| 9 | walls-first | 3 | 47% | 100% | -53 pts |
| 10 | adaptive | 3 | 43% | 100% | -57 pts |
| 10 | balanced | 3 | 40% | 100% | -60 pts |
| 10 | blade | 3 | 45% | 100% | -55 pts |
| 10 | destruction | 3 | 36% | 100% | -64 pts |
| 10 | fire-caster | 3 | 41% | 100% | -59 pts |
| 10 | fortifier | 3 | 38% | 100% | -62 pts |
| 10 | frost-caster | 3 | 44% | 100% | -56 pts |
| 10 | gear-first | 3 | 36% | 100% | -64 pts |
| 10 | hybrid | 3 | 37% | 100% | -63 pts |
| 10 | kairos | 3 | 30% | 100% | -70 pts |
| 10 | lightning-caster | 3 | 39% | 100% | -61 pts |
| 10 | lookahead | 3 | 41% | 100% | -59 pts |
| 10 | melee-dps | 3 | 39% | 100% | -61 pts |
| 10 | no-spend | 3 | 18% | 33% | -16 pts |
| 10 | potion-hoarder | 3 | 40% | 67% | -27 pts |
| 10 | ranged | 3 | 37% | 100% | -63 pts |
| 10 | request-flipper | 3 | 39% | 100% | -61 pts |
| 10 | reroller | 3 | 40% | 100% | -60 pts |
| 10 | saver | 3 | 37% | 100% | -63 pts |
| 10 | shop-investor | 3 | 32% | 100% | -68 pts |
| 10 | spell-caster | 3 | 40% | 100% | -60 pts |
| 10 | survivor | 3 | 54% | 100% | -46 pts |
| 10 | survivor-caster | 3 | 54% | 100% | -46 pts |
| 10 | survivor-gear | 3 | 50% | 100% | -50 pts |
| 10 | survivor-walls | 3 | 57% | 100% | -43 pts |
| 10 | sustain | 3 | 50% | 100% | -50 pts |
| 10 | tank | 3 | 43% | 100% | -57 pts |
| 10 | wager | 3 | 37% | 100% | -63 pts |
| 10 | wall-turtle | 3 | 48% | 100% | -52 pts |
| 10 | walls-first | 3 | 42% | 100% | -58 pts |
| 11 | adaptive | 3 | 41% | 100% | -59 pts |
| 11 | balanced | 3 | 38% | 100% | -62 pts |
| 11 | blade | 3 | 38% | 100% | -62 pts |
| 11 | destruction | 3 | 34% | 100% | -66 pts |
| 11 | fire-caster | 3 | 38% | 100% | -62 pts |
| 11 | fortifier | 3 | 34% | 100% | -66 pts |
| 11 | frost-caster | 3 | 38% | 100% | -62 pts |
| 11 | gear-first | 3 | 34% | 100% | -66 pts |
| 11 | hybrid | 3 | 38% | 100% | -62 pts |
| 11 | kairos | 3 | 31% | 100% | -69 pts |
| 11 | lightning-caster | 3 | 39% | 100% | -61 pts |
| 11 | lookahead | 3 | 38% | 100% | -62 pts |
| 11 | melee-dps | 3 | 38% | 100% | -62 pts |
| 11 | no-spend | 3 | 16% | 67% | -51 pts |
| 11 | potion-hoarder | 3 | 34% | 100% | -66 pts |
| 11 | ranged | 3 | 37% | 100% | -63 pts |
| 11 | request-flipper | 3 | 34% | 100% | -66 pts |
| 11 | reroller | 3 | 33% | 100% | -67 pts |
| 11 | saver | 3 | 36% | 100% | -64 pts |
| 11 | shop-investor | 3 | 33% | 100% | -67 pts |
| 11 | spell-caster | 3 | 39% | 100% | -61 pts |
| 11 | survivor | 3 | 53% | 100% | -47 pts |
| 11 | survivor-caster | 3 | 53% | 100% | -47 pts |
| 11 | survivor-gear | 3 | 51% | 100% | -49 pts |
| 11 | survivor-walls | 3 | 57% | 100% | -43 pts |
| 11 | sustain | 3 | 47% | 100% | -53 pts |
| 11 | tank | 3 | 42% | 100% | -58 pts |
| 11 | wager | 3 | 34% | 100% | -66 pts |
| 11 | wall-turtle | 3 | 46% | 100% | -54 pts |
| 11 | walls-first | 3 | 40% | 100% | -60 pts |
| 12 | adaptive | 3 | 37% | 100% | -63 pts |
| 12 | balanced | 3 | 31% | 100% | -69 pts |
| 12 | blade | 3 | 35% | 100% | -65 pts |
| 12 | destruction | 3 | 30% | 100% | -70 pts |
| 12 | fire-caster | 3 | 33% | 100% | -67 pts |
| 12 | fortifier | 3 | 29% | 100% | -71 pts |
| 12 | frost-caster | 3 | 35% | 100% | -65 pts |
| 12 | gear-first | 3 | 29% | 100% | -71 pts |
| 12 | hybrid | 3 | 32% | 100% | -68 pts |
| 12 | kairos | 3 | 26% | 100% | -74 pts |
| 12 | lightning-caster | 3 | 38% | 100% | -62 pts |
| 12 | lookahead | 3 | 30% | 100% | -70 pts |
| 12 | melee-dps | 3 | 31% | 100% | -69 pts |
| 12 | no-spend | 3 | 13% | 100% | -87 pts |
| 12 | potion-hoarder | 3 | 32% | 100% | -68 pts |
| 12 | ranged | 3 | 31% | 100% | -69 pts |
| 12 | request-flipper | 3 | 31% | 67% | -36 pts |
| 12 | reroller | 3 | 34% | 100% | -66 pts |
| 12 | saver | 3 | 30% | 100% | -70 pts |
| 12 | shop-investor | 3 | 29% | 100% | -71 pts |
| 12 | spell-caster | 3 | 37% | 100% | -63 pts |
| 12 | survivor | 3 | 54% | 100% | -46 pts |
| 12 | survivor-caster | 3 | 53% | 100% | -47 pts |
| 12 | survivor-gear | 3 | 46% | 100% | -54 pts |
| 12 | survivor-walls | 3 | 52% | 100% | -48 pts |
| 12 | sustain | 3 | 41% | 100% | -59 pts |
| 12 | tank | 3 | 36% | 100% | -64 pts |
| 12 | wager | 3 | 31% | 100% | -69 pts |
| 12 | wall-turtle | 3 | 42% | 100% | -58 pts |
| 12 | walls-first | 3 | 34% | 100% | -66 pts |
| 13 | adaptive | 3 | 40% | 100% | -60 pts |
| 13 | balanced | 3 | 35% | 100% | -65 pts |
| 13 | blade | 3 | 37% | 100% | -63 pts |
| 13 | destruction | 3 | 30% | 100% | -70 pts |
| 13 | fire-caster | 3 | 39% | 100% | -61 pts |
| 13 | fortifier | 3 | 31% | 100% | -69 pts |
| 13 | frost-caster | 3 | 39% | 100% | -61 pts |
| 13 | gear-first | 3 | 33% | 100% | -67 pts |
| 13 | hybrid | 3 | 33% | 100% | -67 pts |
| 13 | kairos | 3 | 28% | 100% | -72 pts |
| 13 | lightning-caster | 3 | 40% | 100% | -60 pts |
| 13 | lookahead | 3 | 33% | 100% | -67 pts |
| 13 | melee-dps | 3 | 36% | 100% | -64 pts |
| 13 | no-spend | 3 | 11% | 67% | -55 pts |
| 13 | potion-hoarder | 3 | 35% | 100% | -65 pts |
| 13 | ranged | 3 | 35% | 100% | -65 pts |
| 13 | request-flipper | 3 | 34% | 100% | -66 pts |
| 13 | reroller | 3 | 36% | 100% | -64 pts |
| 13 | saver | 3 | 40% | 100% | -60 pts |
| 13 | shop-investor | 3 | 32% | 100% | -68 pts |
| 13 | spell-caster | 3 | 44% | 100% | -56 pts |
| 13 | survivor | 3 | 51% | 100% | -49 pts |
| 13 | survivor-caster | 3 | 50% | 100% | -50 pts |
| 13 | survivor-gear | 3 | 52% | 100% | -48 pts |
| 13 | survivor-walls | 3 | 54% | 100% | -46 pts |
| 13 | sustain | 3 | 45% | 100% | -55 pts |
| 13 | tank | 3 | 40% | 100% | -60 pts |
| 13 | wager | 3 | 28% | 67% | -38 pts |
| 13 | wall-turtle | 3 | 47% | 100% | -53 pts |
| 13 | walls-first | 3 | 37% | 100% | -63 pts |
| 14 | adaptive | 3 | 39% | 100% | -61 pts |
| 14 | balanced | 3 | 32% | 100% | -68 pts |
| 14 | blade | 3 | 36% | 100% | -64 pts |
| 14 | destruction | 3 | 28% | 100% | -72 pts |
| 14 | fire-caster | 3 | 43% | 100% | -57 pts |
| 14 | fortifier | 3 | 33% | 100% | -67 pts |
| 14 | frost-caster | 3 | 45% | 100% | -55 pts |
| 14 | gear-first | 3 | 30% | 100% | -70 pts |
| 14 | hybrid | 3 | 32% | 67% | -34 pts |
| 14 | kairos | 3 | 29% | 100% | -71 pts |
| 14 | lightning-caster | 3 | 43% | 100% | -57 pts |
| 14 | lookahead | 3 | 30% | 100% | -70 pts |
| 14 | melee-dps | 3 | 35% | 100% | -65 pts |
| 14 | no-spend | 3 | 14% | 100% | -86 pts |
| 14 | potion-hoarder | 3 | 35% | 100% | -65 pts |
| 14 | ranged | 3 | 35% | 100% | -65 pts |
| 14 | request-flipper | 3 | 31% | 100% | -69 pts |
| 14 | reroller | 3 | 38% | 100% | -62 pts |
| 14 | saver | 3 | 38% | 100% | -62 pts |
| 14 | shop-investor | 3 | 34% | 100% | -66 pts |
| 14 | spell-caster | 3 | 39% | 100% | -61 pts |
| 14 | survivor | 3 | 53% | 100% | -47 pts |
| 14 | survivor-caster | 3 | 52% | 100% | -48 pts |
| 14 | survivor-gear | 3 | 50% | 100% | -50 pts |
| 14 | survivor-walls | 3 | 57% | 100% | -43 pts |
| 14 | sustain | 3 | 43% | 100% | -57 pts |
| 14 | tank | 3 | 40% | 100% | -60 pts |
| 14 | wager | 3 | 32% | 100% | -68 pts |
| 14 | wall-turtle | 3 | 44% | 100% | -56 pts |
| 14 | walls-first | 3 | 37% | 100% | -63 pts |
| 15 | adaptive | 3 | 36% | 100% | -64 pts |
| 15 | balanced | 3 | 33% | 100% | -67 pts |
| 15 | blade | 3 | 32% | 100% | -68 pts |
| 15 | destruction | 3 | 28% | 100% | -72 pts |
| 15 | fire-caster | 3 | 39% | 100% | -61 pts |
| 15 | fortifier | 3 | 30% | 100% | -70 pts |
| 15 | frost-caster | 3 | 38% | 100% | -62 pts |
| 15 | gear-first | 3 | 31% | 100% | -69 pts |
| 15 | hybrid | 3 | 33% | 100% | -67 pts |
| 15 | kairos | 3 | 24% | 100% | -76 pts |
| 15 | lightning-caster | 3 | 39% | 100% | -61 pts |
| 15 | lookahead | 3 | 33% | 100% | -67 pts |
| 15 | melee-dps | 3 | 34% | 100% | -66 pts |
| 15 | no-spend | 3 | 12% | 100% | -88 pts |
| 15 | potion-hoarder | 3 | 36% | 100% | -64 pts |
| 15 | ranged | 3 | 31% | 100% | -69 pts |
| 15 | request-flipper | 3 | 35% | 100% | -65 pts |
| 15 | reroller | 3 | 36% | 100% | -64 pts |
| 15 | saver | 3 | 37% | 100% | -63 pts |
| 15 | shop-investor | 3 | 34% | 100% | -66 pts |
| 15 | spell-caster | 3 | 34% | 100% | -66 pts |
| 15 | survivor | 3 | 51% | 100% | -49 pts |
| 15 | survivor-caster | 3 | 51% | 100% | -49 pts |
| 15 | survivor-gear | 3 | 49% | 67% | -18 pts |
| 15 | survivor-walls | 3 | 54% | 100% | -46 pts |
| 15 | sustain | 3 | 39% | 100% | -61 pts |
| 15 | tank | 3 | 41% | 100% | -59 pts |
| 15 | wager | 3 | 27% | 100% | -73 pts |
| 15 | wall-turtle | 3 | 44% | 100% | -56 pts |
| 15 | walls-first | 3 | 39% | 100% | -61 pts |
| 16 | adaptive | 3 | 35% | 100% | -65 pts |
| 16 | balanced | 3 | 30% | 100% | -70 pts |
| 16 | blade | 3 | 34% | 100% | -66 pts |
| 16 | destruction | 3 | 29% | 100% | -71 pts |
| 16 | fire-caster | 3 | 34% | 100% | -66 pts |
| 16 | fortifier | 3 | 29% | 100% | -71 pts |
| 16 | frost-caster | 3 | 36% | 100% | -64 pts |
| 16 | gear-first | 3 | 28% | 100% | -72 pts |
| 16 | hybrid | 3 | 33% | 100% | -67 pts |
| 16 | kairos | 3 | 29% | 100% | -71 pts |
| 16 | lightning-caster | 3 | 30% | 100% | -70 pts |
| 16 | lookahead | 3 | 31% | 100% | -69 pts |
| 16 | melee-dps | 3 | 34% | 100% | -66 pts |
| 16 | no-spend | 3 | 11% | 100% | -89 pts |
| 16 | potion-hoarder | 3 | 31% | 100% | -69 pts |
| 16 | ranged | 3 | 27% | 100% | -73 pts |
| 16 | request-flipper | 3 | 31% | 100% | -69 pts |
| 16 | reroller | 3 | 29% | 100% | -71 pts |
| 16 | saver | 3 | 36% | 100% | -64 pts |
| 16 | shop-investor | 3 | 34% | 100% | -66 pts |
| 16 | spell-caster | 3 | 35% | 100% | -65 pts |
| 16 | survivor | 3 | 48% | 67% | -19 pts |
| 16 | survivor-caster | 3 | 46% | 100% | -54 pts |
| 16 | survivor-gear | 3 | 47% | 67% | -20 pts |
| 16 | survivor-walls | 3 | 52% | 100% | -48 pts |
| 16 | sustain | 3 | 47% | 100% | -53 pts |
| 16 | tank | 3 | 36% | 100% | -64 pts |
| 16 | wager | 3 | 27% | 100% | -73 pts |
| 16 | wall-turtle | 3 | 43% | 100% | -57 pts |
| 16 | walls-first | 3 | 37% | 100% | -63 pts |
| 17 | adaptive | 3 | 32% | 100% | -68 pts |
| 17 | balanced | 3 | 33% | 100% | -67 pts |
| 17 | blade | 3 | 31% | 100% | -69 pts |
| 17 | destruction | 3 | 28% | 67% | -39 pts |
| 17 | fire-caster | 3 | 31% | 100% | -69 pts |
| 17 | fortifier | 3 | 29% | 100% | -71 pts |
| 17 | frost-caster | 3 | 38% | 100% | -62 pts |
| 17 | gear-first | 3 | 30% | 100% | -70 pts |
| 17 | hybrid | 3 | 28% | 67% | -39 pts |
| 17 | kairos | 3 | 30% | 100% | -70 pts |
| 17 | lightning-caster | 3 | 31% | 100% | -69 pts |
| 17 | lookahead | 3 | 32% | 100% | -68 pts |
| 17 | melee-dps | 3 | 32% | 100% | -68 pts |
| 17 | no-spend | 3 | 11% | 100% | -89 pts |
| 17 | potion-hoarder | 3 | 30% | 100% | -70 pts |
| 17 | ranged | 3 | 28% | 67% | -39 pts |
| 17 | request-flipper | 3 | 35% | 100% | -65 pts |
| 17 | reroller | 3 | 31% | 100% | -69 pts |
| 17 | saver | 3 | 33% | 100% | -67 pts |
| 17 | shop-investor | 3 | 30% | 100% | -70 pts |
| 17 | spell-caster | 3 | 35% | 100% | -65 pts |
| 17 | survivor | 3 | 47% | 100% | -53 pts |
| 17 | survivor-caster | 3 | 50% | 100% | -50 pts |
| 17 | survivor-gear | 3 | 47% | 67% | -19 pts |
| 17 | survivor-walls | 3 | 50% | 33% | +17 pts |
| 17 | sustain | 3 | 43% | 100% | -57 pts |
| 17 | tank | 3 | 34% | 100% | -66 pts |
| 17 | wager | 3 | 26% | 100% | -74 pts |
| 17 | wall-turtle | 3 | 40% | 100% | -60 pts |
| 17 | walls-first | 3 | 33% | 100% | -67 pts |
| 18 | adaptive | 3 | 30% | 100% | -70 pts |
| 18 | balanced | 3 | 28% | 100% | -72 pts |
| 18 | blade | 3 | 26% | 100% | -74 pts |
| 18 | destruction | 3 | 24% | 100% | -76 pts |
| 18 | fire-caster | 3 | 30% | 100% | -70 pts |
| 18 | fortifier | 3 | 24% | 100% | -76 pts |
| 18 | frost-caster | 3 | 25% | 100% | -75 pts |
| 18 | gear-first | 3 | 29% | 100% | -71 pts |
| 18 | hybrid | 3 | 30% | 100% | -70 pts |
| 18 | kairos | 3 | 26% | 100% | -74 pts |
| 18 | lightning-caster | 3 | 28% | 100% | -72 pts |
| 18 | lookahead | 3 | 26% | 100% | -74 pts |
| 18 | melee-dps | 3 | 33% | 100% | -67 pts |
| 18 | no-spend | 3 | 8% | 33% | -25 pts |
| 18 | potion-hoarder | 3 | 29% | 100% | -71 pts |
| 18 | ranged | 3 | 26% | 100% | -74 pts |
| 18 | request-flipper | 3 | 29% | 100% | -71 pts |
| 18 | reroller | 3 | 25% | 100% | -75 pts |
| 18 | saver | 3 | 31% | 100% | -69 pts |
| 18 | shop-investor | 3 | 31% | 100% | -69 pts |
| 18 | spell-caster | 3 | 28% | 100% | -72 pts |
| 18 | survivor | 3 | 46% | 100% | -54 pts |
| 18 | survivor-caster | 3 | 45% | 100% | -55 pts |
| 18 | survivor-gear | 3 | 41% | 67% | -26 pts |
| 18 | survivor-walls | 3 | 43% | 33% | +10 pts |
| 18 | sustain | 3 | 39% | 100% | -61 pts |
| 18 | tank | 3 | 29% | 100% | -71 pts |
| 18 | wager | 3 | 20% | 100% | -80 pts |
| 18 | wall-turtle | 3 | 34% | 100% | -66 pts |
| 18 | walls-first | 3 | 32% | 100% | -68 pts |
| 19 | adaptive | 3 | 27% | 100% | -73 pts |
| 19 | balanced | 3 | 26% | 100% | -74 pts |
| 19 | blade | 3 | 29% | 100% | -71 pts |
| 19 | destruction | 3 | 23% | 100% | -77 pts |
| 19 | fire-caster | 3 | 26% | 100% | -74 pts |
| 19 | fortifier | 3 | 25% | 100% | -75 pts |
| 19 | frost-caster | 3 | 26% | 100% | -74 pts |
| 19 | gear-first | 3 | 24% | 100% | -76 pts |
| 19 | hybrid | 3 | 26% | 100% | -74 pts |
| 19 | kairos | 3 | 24% | 100% | -76 pts |
| 19 | lightning-caster | 3 | 27% | 100% | -73 pts |
| 19 | lookahead | 3 | 27% | 100% | -73 pts |
| 19 | melee-dps | 3 | 27% | 100% | -73 pts |
| 19 | no-spend | 3 | 8% | 100% | -92 pts |
| 19 | potion-hoarder | 3 | 26% | 100% | -74 pts |
| 19 | ranged | 3 | 24% | 100% | -76 pts |
| 19 | request-flipper | 3 | 26% | 100% | -74 pts |
| 19 | reroller | 3 | 26% | 100% | -74 pts |
| 19 | saver | 3 | 26% | 100% | -74 pts |
| 19 | shop-investor | 3 | 28% | 100% | -72 pts |
| 19 | spell-caster | 3 | 31% | 100% | -69 pts |
| 19 | survivor | 3 | 40% | 33% | +7 pts |
| 19 | survivor-caster | 3 | 44% | 67% | -23 pts |
| 19 | survivor-gear | 3 | 41% | 67% | -26 pts |
| 19 | survivor-walls | 3 | 44% | 33% | +10 pts |
| 19 | sustain | 3 | 33% | 100% | -67 pts |
| 19 | tank | 3 | 31% | 100% | -69 pts |
| 19 | wager | 3 | 21% | 67% | -45 pts |
| 19 | wall-turtle | 3 | 34% | 100% | -66 pts |
| 19 | walls-first | 3 | 28% | 100% | -72 pts |
| 20 | adaptive | 3 | 26% | 100% | -74 pts |
| 20 | balanced | 3 | 26% | 100% | -74 pts |
| 20 | blade | 3 | 27% | 100% | -73 pts |
| 20 | destruction | 3 | 21% | 100% | -79 pts |
| 20 | fire-caster | 3 | 22% | 100% | -78 pts |
| 20 | fortifier | 3 | 22% | 100% | -78 pts |
| 20 | frost-caster | 3 | 27% | 100% | -73 pts |
| 20 | gear-first | 3 | 23% | 100% | -77 pts |
| 20 | hybrid | 3 | 25% | 100% | -75 pts |
| 20 | kairos | 3 | 22% | 100% | -78 pts |
| 20 | lightning-caster | 3 | 23% | 100% | -77 pts |
| 20 | lookahead | 3 | 26% | 100% | -74 pts |
| 20 | melee-dps | 3 | 24% | 100% | -76 pts |
| 20 | no-spend | 3 | 7% | 100% | -93 pts |
| 20 | potion-hoarder | 3 | 25% | 100% | -75 pts |
| 20 | ranged | 3 | 22% | 100% | -78 pts |
| 20 | request-flipper | 3 | 27% | 100% | -73 pts |
| 20 | reroller | 3 | 22% | 100% | -78 pts |
| 20 | saver | 3 | 26% | 100% | -74 pts |
| 20 | shop-investor | 3 | 24% | 100% | -76 pts |
| 20 | spell-caster | 3 | 27% | 100% | -73 pts |
| 20 | survivor | 3 | 38% | 67% | -29 pts |
| 20 | survivor-caster | 3 | 38% | 67% | -28 pts |
| 20 | survivor-gear | 3 | 38% | 67% | -29 pts |
| 20 | survivor-walls | 3 | 37% | 67% | -29 pts |
| 20 | sustain | 3 | 29% | 100% | -71 pts |
| 20 | tank | 3 | 27% | 100% | -73 pts |
| 20 | wager | 3 | 17% | 100% | -83 pts |
| 20 | wall-turtle | 3 | 29% | 100% | -71 pts |
| 20 | walls-first | 3 | 23% | 100% | -77 pts |

Regime shift at 18 → 19: the wall's share of losses moves 60% → 86% while the real win rate moves 94% → 92%.

| Strategy | Before | After | Δ | z |
|---|---|---|---|---|
| survivor | 97% | 50% | -47 pts | -3.6 |
| survivor-caster | 100% | 67% | -33 pts | -3.5 |
| survivor-walls | 89% | 50% | -39 pts | -2.4 |
| wager | 97% | 83% | -14 pts | -1.5 |
| survivor-gear | 89% | 67% | -22 pts | -1.4 |
| adaptive | 100% | 100% | +0 pts | 0.0 |
| balanced | 100% | 100% | +0 pts | 0.0 |
| blade | 100% | 100% | +0 pts | 0.0 |
| fire-caster | 100% | 100% | +0 pts | 0.0 |
| fortifier | 100% | 100% | +0 pts | 0.0 |
| frost-caster | 100% | 100% | +0 pts | 0.0 |
| gear-first | 100% | 100% | +0 pts | 0.0 |
| kairos | 100% | 100% | +0 pts | 0.0 |
| lightning-caster | 100% | 100% | +0 pts | 0.0 |
| lookahead | 100% | 100% | +0 pts | 0.0 |
| melee-dps | 100% | 100% | +0 pts | 0.0 |
| reroller | 100% | 100% | +0 pts | 0.0 |
| shop-investor | 100% | 100% | +0 pts | 0.0 |
| spell-caster | 100% | 100% | +0 pts | 0.0 |
| sustain | 100% | 100% | +0 pts | 0.0 |
| tank | 100% | 100% | +0 pts | 0.0 |
| wall-turtle | 100% | 100% | +0 pts | 0.0 |
| walls-first | 100% | 100% | +0 pts | 0.0 |
| destruction | 97% | 100% | +3 pts | 0.4 |
| request-flipper | 97% | 100% | +3 pts | 0.4 |
| saver | 97% | 100% | +3 pts | 0.4 |
| hybrid | 94% | 100% | +6 pts | 0.6 |
| potion-hoarder | 94% | 100% | +6 pts | 0.6 |
| ranged | 94% | 100% | +6 pts | 0.6 |
| no-spend | 83% | 100% | +17 pts | 1.1 |

Residuals (predicted minus real): -60 pts overall, mean absolute +60 pts per night and +60 pts per strategy.

Content: waves@b542d5aa enemies@96855d46 player@8c6c0688 spells@40aa420b items@0279c286 model@a73a2f8a

