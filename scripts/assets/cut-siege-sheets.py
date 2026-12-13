#!/usr/bin/env python3
"""Cut the siege-engine sheets from Pixor's animated catapult and trebuchet.

Every sheet is a 4-facing turret sheet (S / E / N / W) cut from the Pixor side
elevation (row 2, so the arm throws west), with the east row mirrored so the arm
points east. The catapult and trebuchet frames run cocked (or loaded) to arm
forward, the frame the bolt leaves on; the ballista L2 is one still side view.

  python3 scripts/assets/cut-siege-sheets.py ballista_l2 /path/to/ballista-selout-72.png
  python3 scripts/assets/cut-siege-sheets.py catapult /path/to/catapult-selout-80.png
  python3 scripts/assets/cut-siege-sheets.py catapult_l2 /path/to/trebuchet-selout-64.png
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
# Sheet: source cell px, and the source columns cocked .. arm forward.
SHEETS = {
    "ballista_l2": (72, [2]),
    "catapult": (80, [5, 4, 3, 2, 1, 0]),
    "catapult_l2": (64, [0, 1, 2, 3, 4]),
}
SIDE_ROW = 2
FACE_ROWS = 4  # S, E, N, W
MIRROR_ROWS = {1}  # the Pixor side view throws west, so the east row is mirrored


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in SHEETS:
        sys.exit(__doc__)
    sheet, path = sys.argv[1], sys.argv[2]
    cell, order = SHEETS[sheet]
    src = Image.open(path).convert("RGBA")
    out = Image.new("RGBA", (cell * len(order), cell * FACE_ROWS))
    for row in range(FACE_ROWS):
        for i, col in enumerate(order):
            frame = src.crop(
                (col * cell, SIDE_ROW * cell, (col + 1) * cell, (SIDE_ROW + 1) * cell)
            )
            if row in MIRROR_ROWS:
                frame = frame.transpose(Image.FLIP_LEFT_RIGHT)
            out.alpha_composite(frame, (i * cell, row * cell))
    dest = os.path.join(HERE, "structures", "original", f"{sheet}.png")
    out.save(dest)
    print(f"wrote {dest} {out.size[0]}x{out.size[1]}")


if __name__ == "__main__":
    main()
