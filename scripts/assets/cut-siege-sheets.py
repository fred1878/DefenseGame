#!/usr/bin/env python3
"""Cut the siege-engine sheets from Pixor's animated catapult and trebuchet.

Every sheet is a 4-facing turret sheet (S / E / N / W) cut from the Pixor 8-side
render of the same 3D model (South first, so row 0 is the front, row 4 the back
and row 2 the side). The side row throws west, so the east row is mirrored from
it. The catapult's and trebuchet's frames run cocked (or loaded) to arm forward,
the frame the bolt leaves on; the ballista L2 is one still side view.

The front and back drawings are taller than the side elevation (the arm ends up
over the engine), so the siege sheets are cut in taller cells than the sheet they
come from: the side art is padded and every row is shifted so the wheels stand on
one ground line (`ground`). `structureAssets.ts` stretches the taller frame to
the footprint, and `structureArtScale` puts the engine back at the size it had.

The back row carries the loaded bucket, which hangs below the wheels, so the
lowest pixel of that row is the bucket and not the feet. Cutting the row to that
pixel lifts the whole engine `hang` px off the ground line; `hang` puts the feet
back on it and lets the bucket read as hanging.

  python3 scripts/assets/cut-siege-sheets.py ballista_l2 /path/to/ballista-selout-72.png
  python3 scripts/assets/cut-siege-sheets.py catapult /path/to/catapult-selout-80.png
  python3 scripts/assets/cut-siege-sheets.py catapult_l2 /path/to/trebuchet-selout-64.png
"""
import os
import sys

from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
# cell: source cell px. out: cell px of the cut sheet. ground: y of the wheel
# contact line in the cut cell (None keeps the source placement). cols: source
# columns cocked .. arm forward. rows: source row per game row (S, E, N, W).
# reverse: rows that read those columns backwards - the back render shows the
# arm swinging away from the camera, so its columns run the throw the other way.
# hang: px that row's art reaches below its wheels (the loaded bucket of the back
# row), so the row is shifted that much further to stand its wheels on `ground`.
SHEETS = {
    "ballista_l2": dict(
        cell=72, out=72, ground=None, cols=[2], rows={0: 2, 1: 2, 2: 2, 3: 2}, reverse=set()
    ),
    "catapult": dict(
        cell=80, out=96, ground=74, cols=[5, 4, 3, 2, 1, 0],
        rows={0: 0, 1: 2, 2: 4, 3: 2}, reverse={2}, hang={2: 4},
    ),
    "catapult_l2": dict(
        cell=64, out=72, ground=57, cols=[0, 1, 2, 3, 4],
        rows={0: 0, 1: 2, 2: 4, 3: 2}, reverse={2}, hang={2: 4},
    ),
}
FACE_ROWS = 4  # S, E, N, W
MIRROR_ROWS = {1}  # the Pixor side view throws west, so the east row is mirrored


def main():
    if len(sys.argv) != 3 or sys.argv[1] not in SHEETS:
        sys.exit(__doc__)
    sheet, path = sys.argv[1], sys.argv[2]
    spec = SHEETS[sheet]
    cell, out, ground = spec["cell"], spec["out"], spec["ground"]
    src = Image.open(path).convert("RGBA")
    dx = (out - cell) // 2
    dest_img = Image.new("RGBA", (out * len(spec["cols"]), out * FACE_ROWS))
    for row in range(FACE_ROWS):
        src_row = spec["rows"][row]
        order = list(reversed(spec["cols"])) if row in spec["reverse"] else spec["cols"]
        frames = [
            src.crop((col * cell, src_row * cell, (col + 1) * cell, (src_row + 1) * cell))
            for col in order
        ]
        dy = 0
        if ground is not None:
            # The source rows are centred on their silhouette, so the wheels land
            # on a different line in each one. Put them all on `ground`, then let
            # art that hangs below its wheels (the back row's bucket) hang there.
            bottoms = [f.split()[3].getbbox()[3] for f in frames if f.split()[3].getbbox()]
            dy = ground - max(bottoms) + spec.get("hang", {}).get(row, 0)
            boxes = [f.split()[3].getbbox() for f in frames]
            if any(b[1] + dy < 0 or b[3] + dy > out for b in boxes if b):
                sys.exit(f"{sheet} row {row}: art does not fit a {out} px cell")
        for i, frame in enumerate(frames):
            if row in MIRROR_ROWS:
                frame = frame.transpose(Image.FLIP_LEFT_RIGHT)
            dest_img.alpha_composite(frame, (i * out + dx, row * out + dy))
    dest = os.path.join(HERE, "structures", "original", f"{sheet}.png")
    dest_img.save(dest)
    print(f"wrote {dest} {dest_img.size[0]}x{dest_img.size[1]}")


if __name__ == "__main__":
    main()
