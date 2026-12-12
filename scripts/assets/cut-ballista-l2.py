#!/usr/bin/env python3
"""Cut the ballista L2 attack sheet from Pixor's 80 px catapult.

The Pixor sheet is 6 attack frames across and 8 rotations down (480 x 640). The
game's 4 facing rows (S / E / N / W) all take the side elevation (source row 2,
cols c5..c0 = cocked .. arm forward); the W row is mirrored so the arm points
west. Output: 6 x 4 cells of 80 px -> 480 x 320, cut source for
scripts/assets/structures/manifest.json.

  python3 scripts/assets/cut-ballista-l2.py /path/to/catapult-selout-80.png
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
DEST = os.path.join(HERE, "structures", "original", "ballista_l2.png")

SRC_CELL = 80
SIDE_ROW = 2
ORDER = [5, 4, 3, 2, 1, 0]
FACE_ROWS = 4  # S, E, N, W
MIRROR_ROWS = {1}  # the Pixor side view throws west, so the east row is mirrored


def main():
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    src = Image.open(sys.argv[1]).convert("RGBA")
    out = Image.new("RGBA", (SRC_CELL * len(ORDER), SRC_CELL * FACE_ROWS))
    for row in range(FACE_ROWS):
        for i, col in enumerate(ORDER):
            cell = src.crop(
                (col * SRC_CELL, SIDE_ROW * SRC_CELL, (col + 1) * SRC_CELL, (SIDE_ROW + 1) * SRC_CELL)
            )
            if row in MIRROR_ROWS:
                cell = cell.transpose(Image.FLIP_LEFT_RIGHT)
            out.alpha_composite(cell, (i * SRC_CELL, row * SRC_CELL))
    out.save(DEST)
    print(f"wrote {DEST} {out.size[0]}x{out.size[1]}")


if __name__ == "__main__":
    main()
