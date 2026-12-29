# Town building interiors (ArtGenerationPipeline)

Small **interior scenes** for tappable town buildings. Each shop gets one generated
still (`create-image-pixen`) plus an in-game scene that shows it behind the shop UI,
instead of opening the forge/stall panel over the isometric town.

| Building | `town_buildings.json` | Shop id | Texture key |
|----------|----------------------|---------|-------------|
| Moon Brazier (forge) | `town_special_moon_brazier` | `blacksmith` | `town_interior_blacksmith` |
| Night Market | `town_market_stall` | `trader` | `town_interior_trader` |

## Generate with PixelLab

Same flow as `tools/wall-defense-art/*/gen.mjs`: `PIXELLAB_API_TOKEN` in `.env.local`,
then:

```bash
node tools/town-building-interiors/gen.mjs blacksmith
node tools/town-building-interiors/gen.mjs trader
node tools/town-building-interiors/build.mjs
```

`build.mjs` resizes to **540×520** (portrait band above the shop sheet), writes
`public/assets/town/interiors/*.webp`, and refreshes `manifest.json`.

## Offline placeholders

Without a token, CI and local dev use authored placeholders:

```bash
python3 tools/town-building-interiors/build_placeholder.py
node tools/town-building-interiors/build.mjs
```

Prompts in `gen.mjs` are what artists should run through the pipeline; placeholders
match palette and layout so gameplay can ship before final art lands.