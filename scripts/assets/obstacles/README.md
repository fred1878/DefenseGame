# Night-road obstacle art

`public/assets/sprites/obstacles/obstacle_{dead_tree,stump,mossy_boulder}.png`
are cut from the front view of Pixor's CC0 64 px sprite sheets and graded to the
field palette with the same OKLab material grade the Fortify structures use.

- Source sheets: `original/` (`dead-tree-selout-64.png`, `stump-selout-64.png`,
  `boulder-selout-64.png`), downloaded from
  <https://pixor.art/library/> (CC0 1.0, no credit required — see
  `../structures/LICENSE-pixor-CC0.txt`).
- Manifest: `manifest.json` is the output name, source sheet and recolour mode.
- Rebuild:

  ```bash
  python3 -m venv .venv
  .venv/bin/pip install -r scripts/requirements.txt
  .venv/bin/python scripts/assets/build-obstacle-art.py
  .venv/bin/python scripts/assets/build-obstacle-art.py --check
  ```

The sheets are 8 rows of 64×64 cells, South (front) first; only row 0 is used.
The script trims the transparent margin, so the crop in
`src/content/assets.ts` is the full PNG. The sprite scale (×2) and the blocker
footprints live in that file too.
