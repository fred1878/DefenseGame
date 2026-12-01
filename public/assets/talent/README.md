# Talent tree icons

`talent-icons-48.png` is a horizontal strip of white silhouettes, one 48 px frame per
talent; frame order is `scripts/data/talent-icons.json`, which also records each
icon's author. The panel tints a frame (parchment when learned, dimmed while locked).
Rebuild with:

```bash
node scripts/assets/build-talent-icons.mjs
```

To add a talent icon, take any slug from `scripts/data/game-icons-catalogue.json`
(1,293 game-icons.net silhouettes with their authors, harvested from the site's tag
pages so nobody has to scrape them again) and let the builder append it:

```bash
node scripts/assets/build-talent-icons.mjs --add lotus-flower
```

The new icon becomes the last frame of the strip and the last row of
`talent-icons.json`; point a talent at that slug in `public/data/talents.json` to
use it. A slug that is already in the strip is reported with its frame index, and
an unknown one is rejected with close matches from the catalogue.

Shapes are chosen to read as a single mass at the 32 px the orb draws them; fine
detail disappears at that size, so the pick itself matters more than the art.

This is the talents' own art. The gear, shop and HUD screens use the Lucide line
strips in `public/assets/ui/icons/`; no talent shares a frame with them.

The art comes from [game-icons.net](https://game-icons.net), **CC BY 3.0**
(https://creativecommons.org/licenses/by/3.0/). Icons made by the authors below.
Available on game-icons.net.

- **Lorc**: sword-slice, footprint, armoured-shell, bleeding-wound, bloody-sword, sword-spin, dervish-swords, sword-clash, crossed-swords, barbute, hammer-drop, spinning-blades, shield-reflect, battle-axe, life-support, visored-helm, small-fire, explosive-materials, static, skull-crack, unlit-bomb, fireball, scissors, shatter, tripwire, implosion, mushroom-cloud, explosion-rays, gear-hammer, crossed-bones, skull-mask, snowflake-2, bone-knife, skull-shield, gift-of-knowledge, candle-flame, crowned-skull, lotus-flower, ribcage, chained-heart, magic-swirl, triple-skulls, crown-of-thorns, hourglass, sands-of-time, empty-hourglass, time-trap, boot-prints, windy-stripes, time-bomb, clockwork, clover, charm, firework-rocket, all-for-one, life-in-the-balance, crowned-heart, spade-skull, sharped-teeth-skull, meat, steeltoe-boots, spartan, riot-shield, crenulated-shield, mailed-fist, spears, beast-eye, arrowhead, high-shot, frozen-arrow, broadhead-arrow, smash-arrows, striking-arrows, headshot, spark-spirit, evil-hand
- **Delapouite**: warhammer, hand-grip, dynamite, skeletal-hand, candles, time-synchronization, alarm-clock, backward-time, pendulum-swing, extra-time, temporary-shield, player-time, anticlockwise-rotation, duration, dice-six-faces-six, dice-target, dice-six-faces-five, dice-fire, heart-necklace, armadillo, heart-wings, templar-shield, tree-growth, all-seeing-eye, half-dead, heart-stake, crosshair, eye-target
- **Skoll**: blood, raise-skeleton, joint, stopwatch, pocket-watch, bullseye, inverted-dice-1, bowie-knife, bracers
- **Sbed**: battery-pack
- **Carl Olsen**: flame
- **Willdabeast**: chain-lightning
- **Caro Asercion**: coinflip
- **Quoting**: card-play, card-pickup
- **Faithtoken**: card-draw
- **Zeromancer**: heart-plus
- **John Redman**: rock
