# Town isometric atlases: licence note

These atlases contain cut sprites from third-party itch.io packs (Antahonist terrain, SdavGha
"Pixel Worlds", Kyndrael castle sampler). See `CREDITS.md` at the repo root for authors, links and
licence terms.

- The SdavGha sprites are **AI-generated** (per the author); the Kyndrael sprites are AI-assisted.
- The `traitwright_hall` frame is **ours** (see `CREDITS.md`), not from any of the packs; the
  no-extraction / no-AI-training terms above are about the third-party frames.
- **Do not** extract these files and redistribute them as a standalone asset pack (raw or edited).
- **Do not** use these files to train or fine-tune AI/ML models or build datasets.

Rebuild with `python3 scripts/build-town-iso-assets.py <dir-with-the-original-packs>`. Without the
packs, `python3 scripts/build-town-iso-assets.py --add` re-packs the lit atlas from the art that
lives in this repo (the hall) using the same grading.
