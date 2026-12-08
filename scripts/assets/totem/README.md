# Element totems

One CC0 source makes every element's totem: the silhouette is shared, only the
five-tone palette changes. That is what `../build-totem-art.mjs` does.

## Source

- `totem-source-128.png` — 128 px PNG preview of the source SVG (the raster the
  author publishes alongside it; the SVG itself is only on the OpenGameArt page).
- **"Totem" by nicubunu** ([opengameart.org/content/totem](https://opengameart.org/content/totem)),
  **CC0 1.0** (public domain). Credit is not required; the game's CREDITS.md
  gives it anyway.

The source has a soft drop shadow; the builder drops it (alpha floor) and cuts
to the opaque silhouette. Nothing else is edited.

## Rebuild

```bash
node scripts/assets/build-totem-art.mjs          # ships public/assets/spells/fx/water-totem-nicubunu-48.png
node scripts/assets/build-totem-art.mjs --all --out tmp/totems   # all six ramps, for review
```

Requires `@napi-rs/canvas` (a project dependency).

## Adding the next element's totem

1. Add a five-tone ramp to `ELEMENT_RAMPS` in `../build-totem-art.mjs` (darkest
   outline first) and run the builder.
2. Commit the PNG to `public/assets/spells/fx/` and add a `SPELL_FX_ASSETS`
   entry in `src/content/assets.ts` with the key `fx_spell_<spellId>` — the
   totem spawner looks the sprite up by that convention.
3. Add a `totem` row to `public/data/spells.json` (its own element, damage,
   `totemDurationMs`, `totemFireIntervalMs`, `totemRangeWu`), and an icon.
