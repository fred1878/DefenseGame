#!/usr/bin/env python3
"""Build packed 8-direction sheets, previews, layout JSON and loop check.

Reads the raw PixelLab export under artifacts/hero-8dir/zip/:
  zip/Idle/rotations/<dir>.png
  zip/Idle/animations/walk/<dir>/frame_000..007.png
  zip/Idle/animations/idle/<dir>/frame_000..002.png
  zip/Sword/rotations/<dir>.png

The sword-swing sheet and previews do not read zip/. They are built from the
approved clips in archive/clips/sword-swing-<label>/ by build_sword_swing_clips.py
(run that script first if the clips are missing).
"""
from __future__ import annotations

import glob
import json
import shutil
from collections import deque
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

from build_sword_swing_clips import build_previews as build_sword_previews
from build_sword_swing_clips import build_sheet as build_sword_sheet
from build_sword_swing_clips import load_clips

from hero_paths import ARTIFACT_ROOT as ROOT, SHEETS_DIR

ORDER = [
    "south",
    "south-east",
    "east",
    "north-east",
    "north",
    "north-west",
    "west",
    "south-west",
]


def frame_paths(state: str, clip: str, direction: str) -> list[str]:
    return sorted(
        glob.glob(str(ROOT / "zip" / state / "animations" / clip / direction / "frame_*.png"))
    )


def rotation_path(state: str, direction: str) -> str:
    return str(ROOT / "zip" / state / "rotations" / f"{direction}.png")


def centered(im: Image.Image, cell: int) -> Image.Image:
    canvas = Image.new("RGBA", (cell, cell), (0, 0, 0, 0))
    canvas.alpha_composite(im, ((cell - im.width) // 2, (cell - im.height) // 2))
    return canvas


def erode_mask(mask: np.ndarray, k: int = 5) -> np.ndarray:
    out = mask.copy()
    r = k // 2
    for dy in range(-r, r + 1):
        for dx in range(-r, r + 1):
            out &= np.roll(np.roll(mask, dy, 0), dx, 1)
    return out


def body_height(path: str) -> int:
    """Height of the largest solid body component (thin sword pixels erode away)."""
    arr = np.array(Image.open(path).convert("RGBA"))
    mask = erode_mask(arr[..., 3] > 0)
    h, w = mask.shape
    seen = np.zeros_like(mask, dtype=bool)
    best: list[tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or seen[y, x]:
                continue
            q = deque([(y, x)])
            seen[y, x] = True
            comp = []
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) > len(best):
                best = comp
    if not best:
        return 0
    ys = [p[0] for p in best]
    return max(ys) - min(ys) + 1


def clean_stray_pixels(im: Image.Image, min_area: int = 6) -> Image.Image:
    """Remove tiny disconnected alpha components (stray dots) from a frame."""
    arr = np.array(im.convert("RGBA"))
    alpha = arr[..., 3] > 0
    h, w = alpha.shape
    seen = np.zeros_like(alpha, dtype=bool)
    keep = np.zeros_like(alpha, dtype=bool)
    for y in range(h):
        for x in range(w):
            if not alpha[y, x] or seen[y, x]:
                continue
            q = deque([(y, x)])
            seen[y, x] = True
            comp = []
            while q:
                cy, cx = q.popleft()
                comp.append((cy, cx))
                for ny, nx in ((cy - 1, cx), (cy + 1, cx), (cy, cx - 1), (cy, cx + 1)):
                    if 0 <= ny < h and 0 <= nx < w and alpha[ny, nx] and not seen[ny, nx]:
                        seen[ny, nx] = True
                        q.append((ny, nx))
            if len(comp) >= min_area:
                for cy, cx in comp:
                    keep[cy, cx] = True
    out = arr.copy()
    out[~keep] = 0
    return Image.fromarray(out, "RGBA")


def build_sheet(
    state: str,
    clip: str,
    out_name: str,
    cell: int | None = None,
    clean: bool = False,
) -> dict:
    frames = {d: frame_paths(state, clip, d) for d in ORDER}
    missing = [d for d, fs in frames.items() if not fs]
    if missing:
        raise SystemExit(f"{state}/{clip}: missing frames for {missing}")
    # Rows can have different frame counts (e.g. west sword-swing has 7).
    # The sheet is as wide as the longest row; each row reports its own count.
    counts = {d: len(fs) for d, fs in frames.items()}
    cols = max(counts.values())
    sizes = [Image.open(f).size for d in ORDER for f in frames[d]]
    if cell is None:
        cell = max(max(w, h) for w, h in sizes)
    sheet = Image.new("RGBA", (cols * cell, len(ORDER) * cell), (0, 0, 0, 0))
    for r, d in enumerate(ORDER):
        for c, f in enumerate(frames[d]):
            im = centered(Image.open(f).convert("RGBA"), cell)
            if clean:
                im = clean_stray_pixels(im)
            sheet.alpha_composite(im, (c * cell, r * cell))
    sheet.save(SHEETS_DIR / out_name)
    return {
        "file": out_name,
        "cellSize": {"width": cell, "height": cell},
        "columns": cols,
        "rows": [
            {"row": r, "direction": d, "frames": counts[d]} for r, d in enumerate(ORDER)
        ],
        "nativeSizes": sorted({f"{w}x{h}" for w, h in sizes}),
        "cleanedStrayPixels": clean,
    }


def build_rotations(state: str, out_name: str, cell: int) -> dict:
    sheet = Image.new("RGBA", (cell * len(ORDER), cell), (0, 0, 0, 0))
    for c, d in enumerate(ORDER):
        im = centered(Image.open(rotation_path(state, d)).convert("RGBA"), cell)
        sheet.alpha_composite(im, (c * cell, 0))
    sheet.save(SHEETS_DIR / out_name)
    return {
        "file": out_name,
        "cellSize": {"width": cell, "height": cell},
        "columns": len(ORDER),
        "rows": [{"row": 0, "directions": ORDER}],
    }


def load_native(paths: list[str]) -> list[np.ndarray]:
    return [np.asarray(Image.open(p).convert("RGBA")).astype(np.int16) for p in paths]


def change_pct(a: np.ndarray, b: np.ndarray) -> float:
    mask = (a[..., 3] > 0) | (b[..., 3] > 0)
    diff = np.abs(a - b).sum(axis=2)
    return float(((diff > 24) & mask).sum()) / max(1, int(mask.sum())) * 100.0


def centroid(a: np.ndarray) -> tuple[float, float]:
    al = a[..., 3].astype(float)
    ys, xs = np.indices(al.shape)
    s = al.sum()
    return float((xs * al).sum() / s), float((ys * al).sum() / s)


def loop_metrics(state: str, clip: str) -> list[dict]:
    rows = []
    for d in ORDER:
        frames = load_native(frame_paths(state, clip, d))
        n = len(frames)
        changes = [change_pct(frames[i], frames[(i + 1) % n]) for i in range(n)]
        cents = [centroid(f) for f in frames]
        shifts = [
            ((cents[(i + 1) % n][0] - cents[i][0]) ** 2 + (cents[(i + 1) % n][1] - cents[i][1]) ** 2) ** 0.5
            for i in range(n)
        ]
        median = float(np.median(changes))
        seam = changes[-1]
        jumps = [
            i
            for i in range(n)
            if changes[i] > max(25.0, median * 1.6) or shifts[i] > 2.5
        ]
        rows.append(
            {
                "direction": d,
                "frames": n,
                "changes": [round(x, 1) for x in changes],
                "shifts": [round(x, 2) for x in shifts],
                "median": round(median, 1),
                "seam": round(seam, 1),
                "jumps": jumps,
            }
        )
    return rows


def build_dir_gifs(
    state: str,
    clip: str,
    out_dir: str,
    cell: int,
    ms: int,
    scale: int = 2,
    clean: bool = False,
    scales: dict[str, float] | None = None,
) -> dict[str, str]:
    """Write one preview GIF per direction into out_dir."""
    frames = {d: frame_paths(state, clip, d) for d in ORDER}
    folder = ROOT / out_dir
    folder.mkdir(parents=True, exist_ok=True)
    out = {}
    for d in ORDER:
        gif_frames = []
        k = (scales or {}).get(d, 1.0)
        for f in frames[d]:
            raw = Image.open(f).convert("RGBA")
            if clean:
                raw = clean_stray_pixels(raw)
            if k != 1.0:
                raw = raw.resize((max(1, round(raw.width * k)), max(1, round(raw.height * k))), Image.NEAREST)
            if raw.width > cell or raw.height > cell:
                raise SystemExit(f"preview {state}/{clip}/{d}: {raw.size} exceeds cell {cell}")
            im = centered(raw, cell)
            canvas = Image.new("RGBA", (cell, cell), (24, 26, 38, 255))
            canvas.alpha_composite(im)
            gif_frames.append(
                canvas.resize((cell * scale, cell * scale), Image.NEAREST).convert("P", palette=Image.ADAPTIVE)
            )
        path = folder / f"{d}.gif"
        gif_frames[0].save(
            path,
            save_all=True,
            append_images=gif_frames[1:],
            duration=ms,
            loop=0,
            disposal=2,
        )
        out[d] = f"{out_dir}/{d}.gif"
    return out


def main() -> None:
    sword_built = load_clips()
    sheets = {}
    sheets["hero-rotations_8dir.png"] = build_rotations("Idle", "hero-rotations_8dir.png", 92)
    sheets["hero-walk_8dir.png"] = build_sheet("Idle", "walk", "hero-walk_8dir.png", cell=92)
    sheets["hero-idle_8dir.png"] = build_sheet("Idle", "idle", "hero-idle_8dir.png", cell=96)
    sheets["hero-sword-rotations_8dir.png"] = build_rotations("Sword", "hero-sword-rotations_8dir.png", 88)
    # Sword-swing comes from the approved clips in archive/clips, not zip/,
    # so west keeps its 7 frames. Same builder as build_sword_swing_clips.py.
    sheets["hero-sword-swing_8dir.png"] = build_sword_sheet(sword_built)

    previews_root = ROOT / "previews"
    if previews_root.exists():
        shutil.rmtree(previews_root)
    for old_gif in ("preview-walk.gif", "preview-idle.gif", "preview-sword-swing.gif"):
        (ROOT / old_gif).unlink(missing_ok=True)

    # All previews share one cell and one art scale. Walk is the size reference.
    # Idle and sword-swing frames come out larger or smaller from PixelLab, so
    # scale each direction so the standing hero body height matches the walk hero.
    preview_cell = 132
    preview_scale = 2
    preview_ms = {"walk": 130, "idle": 500, "sword-swing": 100}
    walk_targets = {
        d: float(np.median([body_height(p) for p in frame_paths("Idle", "walk", d)])) for d in ORDER
    }
    idle_scales = {}
    sword_scales = {}
    for d in ORDER:
        idle_h = float(np.median([body_height(p) for p in frame_paths("Idle", "idle", d)]))
        idle_scales[d] = round(walk_targets[d] / idle_h, 4)
        # Standing sword rotation is the height reference for the sword clip.
        sword_scales[d] = round(walk_targets[d] / body_height(rotation_path("Sword", d)), 4)
    previews = {
        "walk": build_dir_gifs(
            "Idle", "walk", "previews/walk", cell=preview_cell, ms=preview_ms["walk"], scale=preview_scale
        ),
        "idle": build_dir_gifs(
            "Idle", "idle", "previews/idle", cell=preview_cell, ms=preview_ms["idle"], scale=preview_scale,
            scales=idle_scales,
        ),
        # Sword-swing previews also come from the approved clips, not zip/.
        "sword-swing": build_sword_previews(sword_built, scales=sword_scales),
    }

    # The gallery page lives in pipeline-src so the previews/ rebuild keeps it.
    gallery = Path(__file__).resolve().parent / "gallery.html"
    if gallery.exists():
        previews_root.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(gallery, previews_root / "index.html")

    layout = {
        "directionOrder": ORDER,
        "pivot": "cell-center",
        "sheets": sheets,
        "previews": previews,
        "previewCell": preview_cell,
        "previewGifSize": preview_cell * preview_scale,
        "previewFrameMs": preview_ms,
        "previewFormat": "one GIF per animation per direction; same cell and 2x nearest-neighbor scale for all; dark background; idle and sword-swing scaled per direction to the walk hero size",
        "previewScales": {
            "walk": {d: 1.0 for d in ORDER},
            "idle": idle_scales,
            "sword-swing": sword_scales,
        },
        "sourceZip": "zip/<state>/animations/<clip>/<direction>/frame_NNN.png",
    }
    (ROOT / "hero_8dir_layout.json").write_text(json.dumps(layout, indent=2) + "\n")

    walk = loop_metrics("Idle", "walk")
    idle = loop_metrics("Idle", "idle")
    walk_frames = len(frame_paths("Idle", "walk", ORDER[0]))
    idle_frames = len(frame_paths("Idle", "idle", ORDER[0]))
    idle_last = idle_frames - 1
    lines = [
        "# Hero 8-direction loop check",
        "",
        "Metric: percent of visible pixels that change between consecutive frames (RGBA diff > 24).",
        "The last value in each list is the loop seam (last frame -> frame 0).",
        "A frame is flagged as a jump when its change is > max(25%, 1.6 x median) or its centroid moves > 2.5 px.",
        "",
        f"## Walk ({walk_frames} frames, 92x92 cells)",
        "",
        "| Direction | Change % (0->1 ... last->0) | Centroid shift px | Median | Seam | Flags |",
        "|---|---|---|---|---|---|",
    ]
    for r in walk:
        lines.append(
            f"| {r['direction']} | {', '.join(map(str, r['changes']))} | {', '.join(map(str, r['shifts']))} | {r['median']} | {r['seam']} | {r['jumps'] or 'none'} |"
        )
    lines += [
        "",
        f"## Idle ({idle_frames} frames, 96x96 cells)",
        "",
        f"| Direction | Change % (0->1 ... {idle_last}->0) | Centroid shift px | Median | Seam | Flags |",
        "|---|---|---|---|---|---|",
    ]
    for r in idle:
        lines.append(
            f"| {r['direction']} | {', '.join(map(str, r['changes']))} | {', '.join(map(str, r['shifts']))} | {r['median']} | {r['seam']} | {r['jumps'] or 'none'} |"
        )
    lines += [
        "",
        "## Notes",
        "",
        "- Walk: reverted to the old 8-frame v3 walk (`archive/raw-v1/walk/`) at the original 130 ms per frame. The 6-frame template walk was not wanted for the walk (the fewer frames and slower timing were meant for idle).",
        f"- Idle: 1 frame cut from the 4-frame `breathing-idle` clip per direction, keeping the 3 frames with the calmest loop (smallest total change). No new generations, no interpolation, no new frames. {idle_frames} frames per direction remain. Preview timing stays at 500 ms per frame (was 200 ms).",
        "- Sword swing: one-shot attack clip (not a loop). The packed sheet is built from the approved clips in `archive/clips/` (west has 7 frames; the other directions have 8). Stray 1-5 px dots are removed when packing the sheet. Run `build_sword_swing_clips.py` first to build the clips.",
        "",
    ]
    (ROOT / "loop-check.md").write_text("\n".join(lines))
    print("built sheets, previews, layout and loop-check.md")


if __name__ == "__main__":
    main()
