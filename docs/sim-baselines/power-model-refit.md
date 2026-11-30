Fights: 1134. Predicted 45%, real 59%. Log loss 0.601, Brier 0.208.

| Night | Fights | Predicted | Real |
|---|---|---|---|
| 7 | 81 | 59% | 93% |
| 8 | 81 | 53% | 93% |
| 9 | 81 | 54% | 94% |
| 10 | 81 | 52% | 94% |
| 11 | 81 | 54% | 83% |
| 12 | 81 | 60% | 78% |
| 13 | 81 | 47% | 57% |
| 14 | 81 | 48% | 67% |
| 15 | 81 | 42% | 26% |
| 16 | 81 | 40% | 35% |
| 17 | 81 | 37% | 25% |
| 18 | 81 | 31% | 25% |
| 19 | 81 | 30% | 30% |
| 20 | 81 | 26% | 31% |

| Strategy | Fights | Predicted | Real |
|---|---|---|---|
| adaptive | 42 | 48% | 67% |
| balanced | 42 | 49% | 64% |
| blade | 42 | 49% | 67% |
| destruction | 42 | 76% | 81% |
| fire-caster | 42 | 32% | 43% |
| fortifier | 42 | 43% | 50% |
| frost-caster | 42 | 30% | 40% |
| gear-first | 42 | 48% | 60% |
| hybrid | 42 | 50% | 67% |
| kairos | 42 | 28% | 60% |
| lightning-caster | 42 | 30% | 45% |
| lookahead | 42 | 50% | 60% |
| melee-dps | 42 | 49% | 62% |
| no-spend | 42 | 35% | 55% |
| potion-hoarder | 42 | 37% | 55% |
| ranged | 42 | 34% | 62% |
| request-flipper | 42 | 49% | 57% |
| reroller | 42 | 47% | 52% |
| saver | 42 | 49% | 60% |
| shop-investor | 42 | 48% | 57% |
| spell-caster | 42 | 30% | 45% |
| survivor | 42 | 28% | 50% |
| sustain | 42 | 48% | 57% |
| tank | 42 | 47% | 55% |
| wager | 42 | 87% | 98% |
| wall-turtle | 42 | 48% | 64% |
| walls-first | 42 | 51% | 64% |

## Residuals

Predicted minus real, in win-chance points (positive = the model was too kind). Read off the
tables above; `npm run sim:fights -- report` prints this column directly now, so the next refit
writes it instead of deriving it.

| Night | Predicted | Real | Residual |
|---|---|---|---|
| 7 | 59% | 93% | -34 pts |
| 8 | 53% | 93% | -40 pts |
| 9 | 54% | 94% | -40 pts |
| 10 | 52% | 94% | -42 pts |
| 11 | 54% | 83% | -29 pts |
| 12 | 60% | 78% | -18 pts |
| 7–12 | 55% | 89% | -34 pts |
| 13 | 47% | 57% | -10 pts |
| 14 | 48% | 67% | -19 pts |
| 15 | 42% | 26% | +16 pts |
| 16 | 40% | 35% | +5 pts |
| 17 | 37% | 25% | +12 pts |
| 18 | 31% | 25% | +6 pts |
| 19 | 30% | 30% | 0 pts |
| 20 | 26% | 31% | -5 pts |
| 13–20 | 38% | 37% | +1 pts |

Overall -14 pts; mean absolute 20 pts per night and 14 pts per strategy. The bias changes sign at
night 15: the model is too pessimistic on 7–14 (it cannot see how far ahead the player's gear is
there) and too kind on 15–18 (a step the sigmoid cannot bend around). A residual that changes sign
inside one sample is a shape problem, not a level problem — the level is already centred.

| Night | Strategy | Fights | Predicted | Real |
|---|---|---|---|---|
| 7 | adaptive | 3 | 59% | 100% |
| 7 | balanced | 3 | 62% | 100% |
| 7 | blade | 3 | 62% | 100% |
| 7 | destruction | 3 | 58% | 67% |
| 7 | fire-caster | 3 | 52% | 100% |
| 7 | fortifier | 3 | 58% | 67% |
| 7 | frost-caster | 3 | 51% | 100% |
| 7 | gear-first | 3 | 64% | 100% |
| 7 | hybrid | 3 | 63% | 100% |
| 7 | kairos | 3 | 50% | 100% |
| 7 | lightning-caster | 3 | 51% | 67% |
| 7 | lookahead | 3 | 62% | 67% |
| 7 | melee-dps | 3 | 62% | 100% |
| 7 | no-spend | 3 | 56% | 100% |
| 7 | potion-hoarder | 3 | 55% | 100% |
| 7 | ranged | 3 | 46% | 100% |
| 7 | request-flipper | 3 | 61% | 67% |
| 7 | reroller | 3 | 58% | 100% |
| 7 | saver | 3 | 64% | 100% |
| 7 | shop-investor | 3 | 59% | 100% |
| 7 | spell-caster | 3 | 52% | 100% |
| 7 | survivor | 3 | 50% | 100% |
| 7 | sustain | 3 | 59% | 67% |
| 7 | tank | 3 | 58% | 100% |
| 7 | wager | 3 | 80% | 100% |
| 7 | wall-turtle | 3 | 64% | 100% |
| 7 | walls-first | 3 | 63% | 100% |
| 8 | adaptive | 3 | 53% | 100% |
| 8 | balanced | 3 | 55% | 100% |
| 8 | blade | 3 | 55% | 100% |
| 8 | destruction | 3 | 49% | 100% |
| 8 | fire-caster | 3 | 45% | 100% |
| 8 | fortifier | 3 | 55% | 67% |
| 8 | frost-caster | 3 | 45% | 100% |
| 8 | gear-first | 3 | 58% | 100% |
| 8 | hybrid | 3 | 59% | 100% |
| 8 | kairos | 3 | 42% | 100% |
| 8 | lightning-caster | 3 | 46% | 100% |
| 8 | lookahead | 3 | 57% | 100% |
| 8 | melee-dps | 3 | 57% | 67% |
| 8 | no-spend | 3 | 46% | 100% |
| 8 | potion-hoarder | 3 | 48% | 100% |
| 8 | ranged | 3 | 42% | 33% |
| 8 | request-flipper | 3 | 58% | 100% |
| 8 | reroller | 3 | 56% | 67% |
| 8 | saver | 3 | 59% | 100% |
| 8 | shop-investor | 3 | 51% | 100% |
| 8 | spell-caster | 3 | 43% | 100% |
| 8 | survivor | 3 | 45% | 100% |
| 8 | sustain | 3 | 58% | 100% |
| 8 | tank | 3 | 56% | 67% |
| 8 | wager | 3 | 81% | 100% |
| 8 | wall-turtle | 3 | 58% | 100% |
| 8 | walls-first | 3 | 59% | 100% |
| 9 | adaptive | 3 | 57% | 67% |
| 9 | balanced | 3 | 58% | 100% |
| 9 | blade | 3 | 58% | 100% |
| 9 | destruction | 3 | 50% | 100% |
| 9 | fire-caster | 3 | 46% | 100% |
| 9 | fortifier | 3 | 54% | 100% |
| 9 | frost-caster | 3 | 45% | 67% |
| 9 | gear-first | 3 | 55% | 100% |
| 9 | hybrid | 3 | 62% | 100% |
| 9 | kairos | 3 | 41% | 100% |
| 9 | lightning-caster | 3 | 46% | 100% |
| 9 | lookahead | 3 | 59% | 100% |
| 9 | melee-dps | 3 | 58% | 100% |
| 9 | no-spend | 3 | 45% | 100% |
| 9 | potion-hoarder | 3 | 46% | 67% |
| 9 | ranged | 3 | 40% | 67% |
| 9 | request-flipper | 3 | 59% | 100% |
| 9 | reroller | 3 | 55% | 100% |
| 9 | saver | 3 | 58% | 100% |
| 9 | shop-investor | 3 | 54% | 100% |
| 9 | spell-caster | 3 | 43% | 100% |
| 9 | survivor | 3 | 41% | 100% |
| 9 | sustain | 3 | 57% | 100% |
| 9 | tank | 3 | 59% | 100% |
| 9 | wager | 3 | 84% | 100% |
| 9 | wall-turtle | 3 | 59% | 67% |
| 9 | walls-first | 3 | 60% | 100% |
| 10 | adaptive | 3 | 54% | 100% |
| 10 | balanced | 3 | 55% | 100% |
| 10 | blade | 3 | 55% | 100% |
| 10 | destruction | 3 | 53% | 100% |
| 10 | fire-caster | 3 | 44% | 100% |
| 10 | fortifier | 3 | 51% | 100% |
| 10 | frost-caster | 3 | 40% | 100% |
| 10 | gear-first | 3 | 55% | 100% |
| 10 | hybrid | 3 | 59% | 100% |
| 10 | kairos | 3 | 36% | 100% |
| 10 | lightning-caster | 3 | 40% | 67% |
| 10 | lookahead | 3 | 55% | 100% |
| 10 | melee-dps | 3 | 55% | 100% |
| 10 | no-spend | 3 | 45% | 67% |
| 10 | potion-hoarder | 3 | 47% | 67% |
| 10 | ranged | 3 | 36% | 100% |
| 10 | request-flipper | 3 | 56% | 100% |
| 10 | reroller | 3 | 55% | 100% |
| 10 | saver | 3 | 56% | 100% |
| 10 | shop-investor | 3 | 55% | 67% |
| 10 | spell-caster | 3 | 41% | 100% |
| 10 | survivor | 3 | 37% | 100% |
| 10 | sustain | 3 | 56% | 100% |
| 10 | tank | 3 | 56% | 67% |
| 10 | wager | 3 | 86% | 100% |
| 10 | wall-turtle | 3 | 59% | 100% |
| 10 | walls-first | 3 | 59% | 100% |
| 11 | adaptive | 3 | 60% | 100% |
| 11 | balanced | 3 | 57% | 67% |
| 11 | blade | 3 | 57% | 67% |
| 11 | destruction | 3 | 82% | 100% |
| 11 | fire-caster | 3 | 42% | 33% |
| 11 | fortifier | 3 | 54% | 67% |
| 11 | frost-caster | 3 | 38% | 67% |
| 11 | gear-first | 3 | 57% | 67% |
| 11 | hybrid | 3 | 63% | 100% |
| 11 | kairos | 3 | 38% | 100% |
| 11 | lightning-caster | 3 | 42% | 67% |
| 11 | lookahead | 3 | 58% | 67% |
| 11 | melee-dps | 3 | 61% | 100% |
| 11 | no-spend | 3 | 46% | 100% |
| 11 | potion-hoarder | 3 | 49% | 67% |
| 11 | ranged | 3 | 37% | 100% |
| 11 | request-flipper | 3 | 57% | 67% |
| 11 | reroller | 3 | 54% | 100% |
| 11 | saver | 3 | 56% | 67% |
| 11 | shop-investor | 3 | 53% | 100% |
| 11 | spell-caster | 3 | 43% | 67% |
| 11 | survivor | 3 | 36% | 100% |
| 11 | sustain | 3 | 57% | 100% |
| 11 | tank | 3 | 60% | 100% |
| 11 | wager | 3 | 89% | 100% |
| 11 | wall-turtle | 3 | 59% | 100% |
| 11 | walls-first | 3 | 62% | 67% |
| 12 | adaptive | 3 | 67% | 67% |
| 12 | balanced | 3 | 64% | 100% |
| 12 | blade | 3 | 66% | 100% |
| 12 | destruction | 3 | 87% | 67% |
| 12 | fire-caster | 3 | 44% | 33% |
| 12 | fortifier | 3 | 61% | 67% |
| 12 | frost-caster | 3 | 44% | 67% |
| 12 | gear-first | 3 | 66% | 100% |
| 12 | hybrid | 3 | 68% | 100% |
| 12 | kairos | 3 | 38% | 100% |
| 12 | lightning-caster | 3 | 42% | 67% |
| 12 | lookahead | 3 | 66% | 67% |
| 12 | melee-dps | 3 | 65% | 67% |
| 12 | no-spend | 3 | 52% | 100% |
| 12 | potion-hoarder | 3 | 54% | 33% |
| 12 | ranged | 3 | 48% | 100% |
| 12 | request-flipper | 3 | 65% | 67% |
| 12 | reroller | 3 | 62% | 33% |
| 12 | saver | 3 | 60% | 67% |
| 12 | shop-investor | 3 | 60% | 100% |
| 12 | spell-caster | 3 | 41% | 100% |
| 12 | survivor | 3 | 44% | 100% |
| 12 | sustain | 3 | 63% | 67% |
| 12 | tank | 3 | 66% | 67% |
| 12 | wager | 3 | 90% | 100% |
| 12 | wall-turtle | 3 | 65% | 67% |
| 12 | walls-first | 3 | 70% | 100% |
| 13 | adaptive | 3 | 50% | 100% |
| 13 | balanced | 3 | 51% | 33% |
| 13 | blade | 3 | 51% | 33% |
| 13 | destruction | 3 | 82% | 67% |
| 13 | fire-caster | 3 | 29% | 33% |
| 13 | fortifier | 3 | 47% | 67% |
| 13 | frost-caster | 3 | 28% | 33% |
| 13 | gear-first | 3 | 52% | 67% |
| 13 | hybrid | 3 | 52% | 67% |
| 13 | kairos | 3 | 25% | 67% |
| 13 | lightning-caster | 3 | 31% | 33% |
| 13 | lookahead | 3 | 57% | 100% |
| 13 | melee-dps | 3 | 53% | 67% |
| 13 | no-spend | 3 | 32% | 67% |
| 13 | potion-hoarder | 3 | 35% | 67% |
| 13 | ranged | 3 | 32% | 67% |
| 13 | request-flipper | 3 | 54% | 33% |
| 13 | reroller | 3 | 47% | 67% |
| 13 | saver | 3 | 49% | 67% |
| 13 | shop-investor | 3 | 47% | 33% |
| 13 | spell-caster | 3 | 32% | 33% |
| 13 | survivor | 3 | 28% | 67% |
| 13 | sustain | 3 | 56% | 33% |
| 13 | tank | 3 | 50% | 67% |
| 13 | wager | 3 | 86% | 100% |
| 13 | wall-turtle | 3 | 52% | 33% |
| 13 | walls-first | 3 | 51% | 33% |
| 14 | adaptive | 3 | 52% | 100% |
| 14 | balanced | 3 | 55% | 100% |
| 14 | blade | 3 | 55% | 100% |
| 14 | destruction | 3 | 86% | 67% |
| 14 | fire-caster | 3 | 31% | 67% |
| 14 | fortifier | 3 | 46% | 33% |
| 14 | frost-caster | 3 | 28% | 33% |
| 14 | gear-first | 3 | 51% | 67% |
| 14 | hybrid | 3 | 58% | 67% |
| 14 | kairos | 3 | 24% | 67% |
| 14 | lightning-caster | 3 | 27% | 33% |
| 14 | lookahead | 3 | 56% | 100% |
| 14 | melee-dps | 3 | 49% | 67% |
| 14 | no-spend | 3 | 35% | 33% |
| 14 | potion-hoarder | 3 | 39% | 67% |
| 14 | ranged | 3 | 33% | 100% |
| 14 | request-flipper | 3 | 57% | 100% |
| 14 | reroller | 3 | 49% | 67% |
| 14 | saver | 3 | 50% | 33% |
| 14 | shop-investor | 3 | 51% | 67% |
| 14 | spell-caster | 3 | 33% | 33% |
| 14 | survivor | 3 | 23% | 33% |
| 14 | sustain | 3 | 51% | 33% |
| 14 | tank | 3 | 49% | 67% |
| 14 | wager | 3 | 89% | 100% |
| 14 | wall-turtle | 3 | 52% | 67% |
| 14 | walls-first | 3 | 56% | 100% |
| 15 | adaptive | 3 | 47% | 33% |
| 15 | balanced | 3 | 51% | 0% |
| 15 | blade | 3 | 50% | 33% |
| 15 | destruction | 3 | 86% | 67% |
| 15 | fire-caster | 3 | 24% | 0% |
| 15 | fortifier | 3 | 41% | 33% |
| 15 | frost-caster | 3 | 21% | 0% |
| 15 | gear-first | 3 | 46% | 0% |
| 15 | hybrid | 3 | 46% | 33% |
| 15 | kairos | 3 | 22% | 0% |
| 15 | lightning-caster | 3 | 22% | 0% |
| 15 | lookahead | 3 | 47% | 67% |
| 15 | melee-dps | 3 | 48% | 33% |
| 15 | no-spend | 3 | 29% | 0% |
| 15 | potion-hoarder | 3 | 34% | 33% |
| 15 | ranged | 3 | 30% | 0% |
| 15 | request-flipper | 3 | 46% | 0% |
| 15 | reroller | 3 | 46% | 33% |
| 15 | saver | 3 | 48% | 33% |
| 15 | shop-investor | 3 | 49% | 33% |
| 15 | spell-caster | 3 | 25% | 0% |
| 15 | survivor | 3 | 19% | 0% |
| 15 | sustain | 3 | 44% | 0% |
| 15 | tank | 3 | 45% | 33% |
| 15 | wager | 3 | 87% | 100% |
| 15 | wall-turtle | 3 | 44% | 67% |
| 15 | walls-first | 3 | 52% | 67% |
| 16 | adaptive | 3 | 45% | 67% |
| 16 | balanced | 3 | 46% | 33% |
| 16 | blade | 3 | 46% | 33% |
| 16 | destruction | 3 | 87% | 67% |
| 16 | fire-caster | 3 | 24% | 0% |
| 16 | fortifier | 3 | 35% | 0% |
| 16 | frost-caster | 3 | 22% | 0% |
| 16 | gear-first | 3 | 44% | 0% |
| 16 | hybrid | 3 | 44% | 33% |
| 16 | kairos | 3 | 19% | 33% |
| 16 | lightning-caster | 3 | 21% | 0% |
| 16 | lookahead | 3 | 40% | 0% |
| 16 | melee-dps | 3 | 43% | 67% |
| 16 | no-spend | 3 | 26% | 33% |
| 16 | potion-hoarder | 3 | 29% | 67% |
| 16 | ranged | 3 | 27% | 33% |
| 16 | request-flipper | 3 | 41% | 67% |
| 16 | reroller | 3 | 42% | 33% |
| 16 | saver | 3 | 43% | 33% |
| 16 | shop-investor | 3 | 45% | 33% |
| 16 | spell-caster | 3 | 19% | 0% |
| 16 | survivor | 3 | 19% | 0% |
| 16 | sustain | 3 | 47% | 100% |
| 16 | tank | 3 | 37% | 33% |
| 16 | wager | 3 | 88% | 100% |
| 16 | wall-turtle | 3 | 41% | 33% |
| 16 | walls-first | 3 | 46% | 33% |
| 17 | adaptive | 3 | 36% | 0% |
| 17 | balanced | 3 | 37% | 67% |
| 17 | blade | 3 | 40% | 67% |
| 17 | destruction | 3 | 86% | 33% |
| 17 | fire-caster | 3 | 20% | 0% |
| 17 | fortifier | 3 | 35% | 33% |
| 17 | frost-caster | 3 | 24% | 0% |
| 17 | gear-first | 3 | 38% | 0% |
| 17 | hybrid | 3 | 38% | 33% |
| 17 | kairos | 3 | 16% | 0% |
| 17 | lightning-caster | 3 | 20% | 67% |
| 17 | lookahead | 3 | 41% | 33% |
| 17 | melee-dps | 3 | 39% | 33% |
| 17 | no-spend | 3 | 24% | 0% |
| 17 | potion-hoarder | 3 | 28% | 0% |
| 17 | ranged | 3 | 28% | 33% |
| 17 | request-flipper | 3 | 43% | 0% |
| 17 | reroller | 3 | 38% | 0% |
| 17 | saver | 3 | 44% | 33% |
| 17 | shop-investor | 3 | 45% | 33% |
| 17 | spell-caster | 3 | 17% | 0% |
| 17 | survivor | 3 | 16% | 0% |
| 17 | sustain | 3 | 37% | 0% |
| 17 | tank | 3 | 39% | 33% |
| 17 | wager | 3 | 90% | 100% |
| 17 | wall-turtle | 3 | 38% | 67% |
| 17 | walls-first | 3 | 42% | 0% |
| 18 | adaptive | 3 | 34% | 33% |
| 18 | balanced | 3 | 37% | 33% |
| 18 | blade | 3 | 34% | 67% |
| 18 | destruction | 3 | 81% | 100% |
| 18 | fire-caster | 3 | 18% | 0% |
| 18 | fortifier | 3 | 27% | 33% |
| 18 | frost-caster | 3 | 13% | 0% |
| 18 | gear-first | 3 | 32% | 0% |
| 18 | hybrid | 3 | 33% | 33% |
| 18 | kairos | 3 | 15% | 33% |
| 18 | lightning-caster | 3 | 14% | 0% |
| 18 | lookahead | 3 | 35% | 0% |
| 18 | melee-dps | 3 | 35% | 33% |
| 18 | no-spend | 3 | 20% | 0% |
| 18 | potion-hoarder | 3 | 21% | 33% |
| 18 | ranged | 3 | 25% | 67% |
| 18 | request-flipper | 3 | 32% | 33% |
| 18 | reroller | 3 | 35% | 0% |
| 18 | saver | 3 | 35% | 33% |
| 18 | shop-investor | 3 | 36% | 33% |
| 18 | spell-caster | 3 | 14% | 0% |
| 18 | survivor | 3 | 10% | 0% |
| 18 | sustain | 3 | 32% | 0% |
| 18 | tank | 3 | 30% | 0% |
| 18 | wager | 3 | 89% | 67% |
| 18 | wall-turtle | 3 | 28% | 0% |
| 18 | walls-first | 3 | 33% | 33% |
| 19 | adaptive | 3 | 35% | 33% |
| 19 | balanced | 3 | 32% | 0% |
| 19 | blade | 3 | 32% | 0% |
| 19 | destruction | 3 | 88% | 100% |
| 19 | fire-caster | 3 | 12% | 0% |
| 19 | fortifier | 3 | 23% | 33% |
| 19 | frost-caster | 3 | 14% | 0% |
| 19 | gear-first | 3 | 27% | 67% |
| 19 | hybrid | 3 | 29% | 33% |
| 19 | kairos | 3 | 13% | 0% |
| 19 | lightning-caster | 3 | 13% | 33% |
| 19 | lookahead | 3 | 30% | 0% |
| 19 | melee-dps | 3 | 31% | 0% |
| 19 | no-spend | 3 | 18% | 33% |
| 19 | potion-hoarder | 3 | 19% | 33% |
| 19 | ranged | 3 | 30% | 67% |
| 19 | request-flipper | 3 | 33% | 33% |
| 19 | reroller | 3 | 33% | 33% |
| 19 | saver | 3 | 32% | 33% |
| 19 | shop-investor | 3 | 37% | 0% |
| 19 | spell-caster | 3 | 14% | 0% |
| 19 | survivor | 3 | 12% | 0% |
| 19 | sustain | 3 | 28% | 67% |
| 19 | tank | 3 | 26% | 33% |
| 19 | wager | 3 | 90% | 100% |
| 19 | wall-turtle | 3 | 26% | 33% |
| 19 | walls-first | 3 | 30% | 33% |
| 20 | adaptive | 3 | 28% | 33% |
| 20 | balanced | 3 | 25% | 67% |
| 20 | blade | 3 | 28% | 33% |
| 20 | destruction | 3 | 83% | 100% |
| 20 | fire-caster | 3 | 17% | 33% |
| 20 | fortifier | 3 | 19% | 0% |
| 20 | frost-caster | 3 | 12% | 0% |
| 20 | gear-first | 3 | 26% | 67% |
| 20 | hybrid | 3 | 24% | 33% |
| 20 | kairos | 3 | 13% | 33% |
| 20 | lightning-caster | 3 | 8% | 0% |
| 20 | lookahead | 3 | 31% | 33% |
| 20 | melee-dps | 3 | 24% | 33% |
| 20 | no-spend | 3 | 13% | 33% |
| 20 | potion-hoarder | 3 | 16% | 33% |
| 20 | ranged | 3 | 26% | 0% |
| 20 | request-flipper | 3 | 30% | 33% |
| 20 | reroller | 3 | 31% | 0% |
| 20 | saver | 3 | 27% | 33% |
| 20 | shop-investor | 3 | 31% | 0% |
| 20 | spell-caster | 3 | 9% | 0% |
| 20 | survivor | 3 | 9% | 0% |
| 20 | sustain | 3 | 23% | 33% |
| 20 | tank | 3 | 22% | 0% |
| 20 | wager | 3 | 89% | 100% |
| 20 | wall-turtle | 3 | 20% | 67% |
| 20 | walls-first | 3 | 25% | 33% |

