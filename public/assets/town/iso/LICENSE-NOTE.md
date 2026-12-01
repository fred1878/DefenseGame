# Town isometric atlases: licence note

These atlases contain cut sprites from third-party itch.io packs (Antahonist terrain, SdavGha
"Pixel Worlds", Kyndrael castle sampler). See `CREDITS.md` at the repo root for authors, links and
licence terms.

- The SdavGha sprites are **AI-generated** (per the author); the Kyndrael sprites are AI-assisted.
- The `traitwright_hall` frame is **ours** (see `CREDITS.md`), not from any of the packs; the
  no-extraction / no-AI-training terms above are about the third-party frames.
- **Do not** extract these files and redistribute them as a standalone asset pack (raw or edited).
- **Do not** use these files to train or fine-tune AI/ML models or build datasets.

Rebuild with `python3 scripts/build-town-iso-assets.py <dir-with-the-original-packs>` (deps:
`pip install -r scripts/requirements.txt`; full pipeline in `docs/TOWN_ART.md`).

Use `python3 scripts/build-town-iso-assets.py --add` instead of a full rebuild when the change is
art that lives in this repo (`project/` sources in `scripts/town-iso/sprites.json`, currently the
Traitwright's Hall) or when the packs are not available: it needs only the committed atlas. It
re-packs the sheet, so every frame's `x`/`y` in `town-iso-lit.json` can move; the frames' own pixels
are preserved and only the new sprites are graded. Entries in `townIsoStageData.ts` refer to a
frame by name, so a re-pack needs no code change.

CI runs `python3 scripts/build-town-iso-assets.py --check`, which fails when the committed lit atlas
is not what `--add` would write.
