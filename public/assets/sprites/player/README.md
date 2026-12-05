# Player animation sheets

`idle.png`, `walk.png`, `attack.png` and `cast.png` are cut from *4 Direction Animated
Warrior* by **Calciumtrice** ([OpenGameArt](https://opengameart.org/content/4-direction-animated-warrior)),
**CC-BY 4.0**. Credit: "Animated Warrior by Calciumtrice, usable under Creative Commons
Attribution 4.0 license." See `/CREDITS.md` for the full list.

Rows are `n, e, s, w`; cells are the pack's native 64 px. `cast.png` repeats the attack
rows because the pack has no cast clip. The `ward` enemy is cut from the same sheet, so
the two look alike (also noted in `CREDITS.md`).

Rebuild from the pack with:

```bash
python3 scripts/assets/pack-player-sheets.py --src <dir with warrior.png>
```

The pack itself is not in the repository.
