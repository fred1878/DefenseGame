# Trader slot / weight change (PR #840) — economy sim snapshot

Compared shipped trader (`main` after #840) to the pre-change trader using
`docs/sim-presets/trader-shops-pre-840.json` (slots 6→10, old rarity tables).

**Setup:** `npm run sim:economy -- --runs 120 --seed 42 --strategy <S> --quiet`
and the same with `--overrides docs/sim-presets/trader-shops-pre-840.json`.

| Strategy | Metric | Pre #840 | Post #840 |
|----------|--------|----------|-----------|
| shop-investor | `requestFillPct` | 6.39% | 6.42% |
| shop-investor | `requestGoldMean` | 5196 | 5433 |
| shop-investor | `finalFromTraderPct` | 59.8% | 64.4% |
| shop-investor | `finalFromBlacksmithPct` | 29.8% | 25.2% |
| balanced | `requestFillPct` | 6.94% | 7.04% |
| balanced | `requestGoldMean` | 5171 | 5327 |
| balanced | `finalFromTraderPct` | 59.4% | 65.3% |
| request-flipper | `requestFillPct` | 16.30% | 16.31% |
| request-flipper | `requestGoldMean` | 11834 | 12277 |
| request-flipper | `finalFromTraderPct` | 59.4% | 64.8% |

**Buy requests:** Fill rate is effectively unchanged; mean gold from filled
requests rises slightly because matches tend to be higher-value gear. **No**
`requests.payoutPct` change (still 155%) — Wants still pulls bag items when
they match; scarcer L0 slots did not starve the request loop.

**Gear mix:** Post-change runs equip more trader-sourced pieces and fewer
blacksmith catalogue commons, consistent with rarer stock and fewer early slots.

Artifacts from the agent run: `sim-output/trader-post-840/`,
`sim-output/trader-pre-840/`, `sim-output/flipper-*`, `sim-output/balanced-*`
(local only, not committed).