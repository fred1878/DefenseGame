# Player animation sheets (legacy)

These four `idle`, `walk`, `attack` and `cast` sheets are the previous 4-direction
LPC art. The game no longer loads them: it uses the 8-direction hero sheets in
`public/assets/sprites/hero/` (see `/CREDITS.md`).

`idle.png`, `walk.png`, `attack.png` and `cast.png` are composited from the
**LPC base assets** by **Stephen Challener (Redshrike)**
([OpenGameArt](https://opengameart.org/content/liberated-pixel-cup-lpc-base-assets-sprites-map-tiles))
and **[LPC] Medieval fantasy character sprites** (entry pack) plus **expansion pack 0.04**
by **wulax** ([OpenGameArt](https://opengameart.org/content/lpc-medieval-fantasy-character-sprites)),
**OGA-BY 3.0**. The base assets are the male walk, slash and spellcast bodies; wulax
supplies the plate armour and the longsword. LPC ships one transparent layer per body
part and clip on the same 64 px grid, composited bottom to top in the pack's own
sprite order. See `/CREDITS.md` for the full licence list.

Rows are `n, e, s, w`; cells are the pack's native 64 px. `walk` is the 9-frame
walkcycle, `cast` the 7-frame spellcast (hands out, no weapon) and `attack` the
6-frame slash with the expansion's longsword averaged down from 192 → 64 px. The
pack has no idle clip, so `idle` holds the stand pose that opens the walk sheet.

Rebuild from the packs with:

```bash
python3 scripts/assets/pack-player-sheets.py --src <dir with lpc/>
```

The directory holds `lpc/entry/lpc_entry/png/` and
`lpc/expansion/expansion_pack-0.04/png/` as unpacked from the packs. The packs
themselves are not in the repository.
