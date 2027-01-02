#!/usr/bin/env python3
"""
Deterministic local composer for Cinderford Pass-4 tessellated 3/4 rooftops.
Uses ONLY existing repo facade sprites (zero external/API calls).
Run with --place-chimneys to align the current maps' chimneys to the roof ridges.

Sources (all under public/assets/adventure/landmarks/):
  - terrace_facade_gable.webp  (weathered teal-slate shingles + brick/stone chimney)
  - terrace_facade_timber.webp (dark plum-slate shingles + brick chimney + ridge cap)
  - terrace_facade_inn.webp    (deep charcoal-indigo shingles)
  - terrace_facade_stone.webp  (weathered ashlar grey ridge cap)

Outputs under public/assets/adventure/landmarks/:
  - roof_ew_{teal,plum,slate,grey}.webp  (96x96 seamless E-W double-pitched roof bay)
  - roof_ns_{teal,plum,slate,grey}.webp  (64x96 seamless N-S double-pitched roof bay)
  - roof_chimney_{a,b}.webp              (36x36 frames, roof-grounded chimneys)
"""

import json
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageEnhance, ImageOps

REPO = Path(__file__).resolve().parent.parent
LANDMARKS = REPO / "public" / "assets" / "adventure" / "landmarks"
MAPS = REPO / "public" / "data" / "adventure-maps.json"
CHIMNEY_SOURCE = REPO / "scripts" / "assets" / "cinderford-chimney-source.webp"
RIDGE_H = 6
EW_SIZE = (96, 96)
NS_SOURCE_SIZE = (96, 64)  # rotated 90 degrees counter-clockwise for N-S roofs


def ridge_y_for(height: int) -> int:
    return int(height * 0.44)


def load_rgba(name: str) -> Image.Image:
    return Image.open(LANDMARKS / name).convert("RGBA")


def normalize_luma(img: Image.Image, target_mean: float) -> Image.Image:
    """Normalize an RGB image's average brightness to target_mean so all 4 roof tones
    share a cohesive dark-medieval value range (no pitch-black blocks, no glowing stripes)."""
    rgb = img.convert("RGB")
    px = rgb.load()
    w, h = rgb.size
    total = 0.0
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            total += 0.299 * r + 0.587 * g + 0.114 * b
    mean = max(1.0, total / (w * h))
    scale = target_mean / mean
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            px[x, y] = (
                max(0, min(255, int(r * scale))),
                max(0, min(255, int(g * scale))),
                max(0, min(255, int(b * scale))),
            )
    rgba = rgb.convert("RGBA")
    rgba.putalpha(img.getchannel("A"))
    return rgba


def tile_seamless_patch(patch: Image.Image, target_w: int, target_h: int) -> Image.Image:
    """Tile a shingle band horizontally and vertically with prime horizontal staggers
    and soft 5px seam cross-fading so there is no visible grid or mirror symmetry."""
    pw, ph = patch.size
    mirrored = ImageOps.mirror(patch)
    strip = Image.new("RGBA", (pw * 2, ph))
    strip.paste(patch, (0, 0))
    strip.paste(mirrored, (pw, 0))

    sp = strip.load()
    fade = min(5, pw // 4)
    for dy in range(ph):
        for i in range(fade):
            t = (i + 1) / (fade + 1)
            x1 = pw - fade + i
            x2 = pw + fade - 1 - i
            r1, g1, b1, _ = sp[x1, dy]
            r2, g2, b2, _ = sp[x2, dy]
            sp[x1, dy] = (
                int(r1 * (1 - t * 0.5) + r2 * (t * 0.5)),
                int(g1 * (1 - t * 0.5) + g2 * (t * 0.5)),
                int(b1 * (1 - t * 0.5) + b2 * (t * 0.5)),
                255,
            )

    out = Image.new("RGBA", (target_w, target_h))
    staggers = [0, 23, 47, 13, 37, 59, 17, 41, 7, 29]
    y = 0
    row_idx = 0
    while y < target_h:
        offset_x = staggers[row_idx % len(staggers)] % (pw * 2)
        src = ImageOps.mirror(strip) if (row_idx % 2 == 1) else strip
        for x in range(-offset_x, target_w, pw * 2):
            out.paste(src, (x, y))
        y += ph
        row_idx += 1
    return out


def tint_sat(img: Image.Image, tint=(1.0, 1.0, 1.0), sat=1.0, contrast=1.0) -> Image.Image:
    rgb = img.convert("RGB")
    if sat != 1.0:
        rgb = ImageEnhance.Color(rgb).enhance(sat)
    if contrast != 1.0:
        rgb = ImageEnhance.Contrast(rgb).enhance(contrast)
    px = rgb.load()
    w, h = rgb.size
    tr, tg, tb = tint
    for y in range(h):
        for x in range(w):
            r, g, b = px[x, y]
            px[x, y] = (
                max(0, min(255, int(r * tr))),
                max(0, min(255, int(g * tg))),
                max(0, min(255, int(b * tb))),
            )
    rgba = rgb.convert("RGBA")
    rgba.putalpha(img.getchannel("A"))
    return rgba


def build_pitched_roof(
    shingle_patch: Image.Image,
    ridge_patch: Image.Image,
    W: int,
    H: int,
    tone_cfg: dict,
) -> Image.Image:
    """Build a 3/4 double-pitched roof bay (ridge running horizontally across W):
    - Top (north) eave lip + shadow
    - North-facing back slope (~42% of H, shaded ~74% brightness, flipped shingles)
    - Unified weathered stone/slate ridge cap (~6px tall, harmonized across all tones!)
    - South-facing front slope (~50% of H, full brightness, crisp shingle courses)
    - Bottom (south) eave trim
    - Subtle 1-2px stone party-wall / roof-bay verge at x=0 and x=W-1
    """
    ridge_y = ridge_y_for(H)
    ridge_h = RIDGE_H
    back_h = ridge_y - 3
    front_y = ridge_y + ridge_h
    front_h = H - front_y - 3

    # Harmonize base shingle brightness across all 4 tones (target luma ~52 on lit slope, ~37 on back slope)
    base_norm = normalize_luma(shingle_patch, 52.0)
    lit_tex = tint_sat(
        tile_seamless_patch(base_norm, W, front_h + 4),
        tone_cfg["tint"],
        tone_cfg["sat"],
        tone_cfg["contrast"],
    )
    back_norm = normalize_luma(shingle_patch, 37.0)
    back_tex = tint_sat(
        ImageOps.flip(tile_seamless_patch(back_norm, W, back_h + 4)),
        (tone_cfg["tint"][0] * 0.94, tone_cfg["tint"][1] * 0.96, tone_cfg["tint"][2] * 1.03),
        tone_cfg["sat"] * 0.85,
        tone_cfg["contrast"] * 0.95,
    )

    # Unified weathered slate ridge cap (target luma ~70 so it reads crisply on ALL 4 tones without looking like a silver bar)
    ridge_norm = normalize_luma(ridge_patch, 68.0)
    ridge_tex = tint_sat(
        tile_seamless_patch(ridge_norm, W, ridge_h),
        (
            0.5 + 0.5 * tone_cfg["tint"][0],
            0.5 + 0.5 * tone_cfg["tint"][1],
            0.5 + 0.5 * tone_cfg["tint"][2],
        ),
        0.38,
        1.05,
    )

    out = Image.new("RGBA", (W, H), (14, 15, 20, 255))
    out.paste(back_tex.crop((0, 0, W, back_h)), (0, 3))
    out.paste(ridge_tex.crop((0, 0, W, ridge_h)), (0, ridge_y))
    out.paste(lit_tex.crop((0, 0, W, front_h)), (0, front_y))

    px = out.load()
    for y in range(H):
        for x in range(W):
            r, g, b, _ = px[x, y]
            if y == 0:
                px[x, y] = (13, 14, 19, 255)
            elif y in (1, 2):
                px[x, y] = (int(r * 0.58), int(g * 0.58), int(b * 0.62), 255)
            elif 3 <= y < ridge_y:
                t = (y - 3) / max(1, back_h)
                f = 0.84 + 0.16 * t
                px[x, y] = (int(r * f), int(g * f), int(b * f), 255)
            elif y == ridge_y:
                px[x, y] = (int(r * 0.58), int(g * 0.58), int(b * 0.62), 255)
            elif y in (ridge_y + 2, ridge_y + 3):
                px[x, y] = (min(255, int(r * 1.14 + 4)), min(255, int(g * 1.14 + 4)), min(255, int(b * 1.14 + 4)), 255)
            elif y == ridge_y + ridge_h - 1:
                px[x, y] = (int(r * 0.66), int(g * 0.66), int(b * 0.70), 255)
            elif front_y <= y < H - 3:
                t = (y - front_y) / max(1, front_h)
                f = 1.05 - 0.15 * t
                px[x, y] = (min(255, int(r * f)), min(255, int(g * f)), min(255, int(b * f)), 255)
            elif y in (H - 3, H - 2):
                px[x, y] = (int(r * 0.60), int(g * 0.60), int(b * 0.64), 255)
            else:
                px[x, y] = (13, 14, 19, 255)

            # Subtle stone party-wall / gable-verge edge on x=0..1 and x=W-2..W-1
            if x == 0 or x == W - 1:
                r2, g2, b2, _ = px[x, y]
                px[x, y] = (int(r2 * 0.55), int(g2 * 0.55), int(b2 * 0.58), 255)
            elif x == 1 or x == W - 2:
                r2, g2, b2, _ = px[x, y]
                px[x, y] = (int(r2 * 0.80), int(g2 * 0.80), int(b2 * 0.82), 255)

    return out


def build_chimney_native_a(source: Image.Image) -> Image.Image:
    rows = [0, 1, 2, 3, 4, 4, 3, 4, 4]
    native = Image.new("RGBA", (11, len(rows)), (0, 0, 0, 0))
    for i, y in enumerate(rows):
        native.paste(source.crop((0, y, 11, y + 1)), (0, i))
    return native


def build_chimney(source: Image.Image, variant: str) -> Image.Image:
    """Use only the masonry cropped from the original facade chimneys, extend the
    shaft with the same brick courses, upscale by an integer factor and add a
    contact shadow."""
    native = build_chimney_native_a(source)
    if variant == "b":
        # Darker variant with the timber chimney's brick colours and capped shape.
        def luma(px):
            return 0.299 * px[0] + 0.587 * px[1] + 0.114 * px[2]

        palette = sorted(
            {
                source.getpixel((x, y))
                for y in range(0, 4)
                for x in range(11, 17)
                if source.getpixel((x, y))[3]
            },
            key=luma,
        )
        for y in range(native.height):
            for x in range(native.width):
                px = native.getpixel((x, y))
                if px[3] and luma(px) >= 35:
                    t = max(0.0, min(1.0, (luma(px) - 35) / 105))
                    # Avoid the darkest timber shade for the brick faces.
                    idx = 1 + round(t * (len(palette) - 2))
                    native.putpixel((x, y), palette[idx])

    scale = 3
    scaled = native.resize(
        (native.width * scale, native.height * scale), Image.Resampling.NEAREST
    )
    # Square frame; placement uses the actual masonry bounds inside it.
    size = 36
    out = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    ox = (size - scaled.width) // 2
    oy = (size - scaled.height) // 2 - 1
    shadow = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    draw = ImageDraw.Draw(shadow)
    inset = 3
    draw.rectangle(
        (
            max(0, ox + inset - 1),
            oy + scaled.height - 2,
            min(size - 1, ox + scaled.width - inset + 1),
            min(size - 1, oy + scaled.height + 2),
        ),
        fill=(10, 11, 16, 175),
    )
    out.alpha_composite(shadow)
    out.alpha_composite(scaled, (ox, oy))
    return out


def remove_facade_chimneys() -> None:
    """Remove chimneys painted on the front eaves of the facade sprites.
    Chimneys are placed only as separate landmarks on the roof ridges."""
    gable = load_rgba("terrace_facade_gable.webp")
    original = gable.copy()
    for y in range(0, 8):
        for x in range(11, 24):
            gable.putpixel((x, y), (0, 0, 0, 0))
    for x in range(13, 22):
        gable.putpixel((x, 8), original.getpixel((x + 20, 8)))
    gable.save(
        LANDMARKS / "terrace_facade_gable.webp", "WEBP", lossless=True, exact=True
    )
    ImageOps.mirror(gable).save(
        LANDMARKS / "terrace_facade_gable_flip.webp", "WEBP", lossless=True, exact=True
    )

    timber = load_rgba("terrace_facade_timber.webp")
    for y in range(0, 7):
        for x in range(74, 83):
            timber.putpixel((x, y), (0, 0, 0, 0))
    for y in range(7, 11):
        p = timber.getpixel((80, y))
        if p[3] and p[0] > 80 and p[0] > p[2] + 20:
            timber.putpixel((80, y), timber.getpixel((79, y)))
    timber.save(
        LANDMARKS / "terrace_facade_timber.webp", "WEBP", lossless=True, exact=True
    )


def write_chimneys() -> None:
    source = Image.open(CHIMNEY_SOURCE).convert("RGBA")
    for variant in ("a", "b"):
        build_chimney(source, variant).save(
            LANDMARKS / f"roof_chimney_{variant}.webp", "WEBP", lossless=True, exact=True
        )


Rect = tuple[float, float, float, float]


def landmark_rect(l: dict, width: int, height: int) -> Rect:
    cx, cy = l["x"] * width, l["y"] * height
    return cx - l["w"] / 2, cy - l["h"] / 2, cx + l["w"] / 2, cy + l["h"] / 2


def visible_rect(l: dict, width: int, height: int) -> Rect:
    sprite = load_rgba(l["sprite"].split("/")[-1])
    b = sprite.getbbox()
    left, top, _, _ = landmark_rect(l, width, height)
    return (
        left + b[0] * l["w"] / sprite.width,
        top + b[1] * l["h"] / sprite.height,
        left + b[2] * l["w"] / sprite.width,
        top + b[3] * l["h"] / sprite.height,
    )


def overlaps(a: Rect, b: Rect) -> bool:
    return a[0] < b[2] and b[0] < a[2] and a[1] < b[3] and b[1] < a[3]


def roof_ridge(roof: dict, width: int, height: int) -> tuple[float, float]:
    """Return the ridge band in map pixels, using the coordinates that draw the roof."""
    left, top, _, _ = landmark_rect(roof, width, height)
    if "/roof_ew_" in roof["sprite"]:
        texture = EW_SIZE[1]
        start = ridge_y_for(texture)
        return (
            top + start / texture * roof["h"],
            top + (start + RIDGE_H) / texture * roof["h"],
        )
    # Counter-clockwise rotation maps the source y coordinate to sprite x.
    texture = NS_SOURCE_SIZE[1]
    start = ridge_y_for(texture)
    return (
        left + start / texture * roof["w"],
        left + (start + RIDGE_H) / texture * roof["w"],
    )


def chimney_position(
    roof: dict, chimney: dict, width: int, height: int, straddle: bool = False
) -> dict:
    left, top, right, bottom = landmark_rect(roof, width, height)
    sprite = load_rgba(chimney["sprite"].split("/")[-1])
    sw, sh = sprite.size
    body = sprite.getchannel("A").point(lambda a: 255 if a == 255 else 0).getbbox()
    vis = sprite.getbbox()
    out = dict(chimney)
    out["w"], out["h"] = sw, sh
    ridge_a, ridge_b = roof_ridge(roof, width, height)
    ridge = (ridge_a + ridge_b) / 2

    if "/roof_ew_" in roof["sprite"]:
        # Keep the existing horizontal variation along the ridge.
        x = chimney["x"] * width - sw / 2
        x = max(max(left, 0) - vis[0] + 3, min(x, min(right, width) - vis[2] - 3))
        # The masonry base meets the lower edge of the ridge; the stack rises
        # over the back (north) slope.
        y = ridge_b - body[3]
        min_y = max(top, 0) - vis[1] + 2
        if straddle or y < min_y:
            # Shallow roof: let the chimney straddle the ridge instead.
            y = ridge - (body[1] + body[3]) / 2
    else:
        x = ridge - (body[0] + body[2]) / 2
        y = chimney["y"] * height - sh / 2
        y = max(max(top, 0) - vis[1] + 3, min(y, min(bottom, height) - vis[3] - 3))

    out["x"] = round((x + sw / 2) / width, 4)
    out["y"] = round((y + sh / 2) / height, 4)
    return out


def place_chimneys() -> None:
    raw = json.loads(MAPS.read_text())
    total = 0
    for m in raw["maps"]:
        if m["id"] not in ("adv-hamlet-gate", "adv-lost-hamlet", "adv-hamlet-reliquary"):
            continue
        width, height = m["size"]["cols"] * 32, m["size"]["rows"] * 32
        landmarks = m.get("landmarks", [])
        roofs = [
            l
            for l in landmarks
            if "/roof_ew_" in l["sprite"] or "/roof_ns_" in l["sprite"]
        ]
        fronts = [
            visible_rect(l, width, height)
            for l in landmarks
            if "/terrace_" in l["sprite"]
        ]
        occupied: set[int] = set()
        placed: list[Rect] = []

        for index, l in enumerate(landmarks):
            if "/roof_chimney_" not in l["sprite"]:
                continue
            cx, cy = l["x"] * width, l["y"] * height

            def distance(i: int, cx: float = cx, cy: float = cy) -> float:
                a, b, c, d = landmark_rect(roofs[i], width, height)
                dx = max(a - cx, 0, cx - c)
                dy = max(b - cy, 0, cy - d)
                return (dx * dx + dy * dy) ** 0.5

            chosen = None
            for i in sorted(range(len(roofs)), key=distance):
                if i in occupied:
                    continue
                roof = roofs[i]
                modes = (False, True) if "/roof_ew_" in roof["sprite"] else (False,)
                for straddle in modes:
                    candidate = dict(l)
                    if distance(i) > 0:
                        candidate["x"], candidate["y"] = roof["x"], roof["y"]
                    candidate = chimney_position(roof, candidate, width, height, straddle)
                    vis = visible_rect(candidate, width, height)
                    a, b, c, d = landmark_rect(roof, width, height)
                    if (
                        vis[0] < max(a, 0) - 0.5
                        or vis[1] < max(b, 0) - 0.5
                        or vis[2] > min(c, width) + 0.5
                        or vis[3] > min(d, height) + 0.5
                    ):
                        continue
                    if "/roof_ew_" in roof["sprite"]:
                        _, ridge_end = roof_ridge(roof, width, height)
                        if not straddle and vis[3] > ridge_end + 5:
                            continue
                    if any(overlaps(vis, f) for f in fronts + placed):
                        continue
                    chosen = (i, candidate, vis)
                    break
                if chosen is not None:
                    break
            if chosen is None:
                raise ValueError(f"No ridge position for chimney on {m['id']}")
            i, candidate, vis = chosen
            occupied.add(i)
            placed.append(vis)
            landmarks[index] = candidate
            total += 1
        print(f"{m['id']}: placed {len(placed)} chimneys on roof ridges")
    MAPS.write_text(json.dumps(raw, indent=2, ensure_ascii=False) + "\n")
    print(f"Total chimneys: {total}")


def main() -> None:
    gable = load_rgba("terrace_facade_gable.webp")
    timber = load_rgba("terrace_facade_timber.webp")
    inn = load_rgba("terrace_facade_inn.webp")
    stone = load_rgba("terrace_facade_stone.webp")

    gable_shingles = gable.crop((24, 11, 74, 23))     # weathered teal-slate shingles
    timber_shingles = timber.crop((12, 10, 68, 21))   # dark plum-slate shingles
    inn_shingles = inn.crop((12, 9, 72, 20))          # deep indigo-slate shingles
    stone_ridge = stone.crop((14, 3, 76, 8))          # cool stone ridge cap

    # Cohesive dark-medieval slate palette (all normalized to matching luma, subtle hue differences)
    tones = {
        "teal": {
            "shingles": gable_shingles,
            "tint": (0.92, 1.01, 1.03),
            "sat": 0.54,
            "contrast": 1.06,
        },
        "plum": {
            "shingles": timber_shingles,
            "tint": (1.03, 0.96, 0.96),
            "sat": 0.40,
            "contrast": 1.08,
        },
        "slate": {
            "shingles": inn_shingles,
            "tint": (0.94, 0.97, 1.05),
            "sat": 0.48,
            "contrast": 1.08,
        },
        "grey": {
            "shingles": gable_shingles,
            "tint": (1.00, 1.00, 1.01),
            "sat": 0.18,
            "contrast": 1.06,
        },
    }

    for name, cfg in tones.items():
        ew = build_pitched_roof(cfg["shingles"], stone_ridge, *EW_SIZE, cfg)
        ns = build_pitched_roof(cfg["shingles"], stone_ridge, *NS_SOURCE_SIZE, cfg)
        ns = ns.rotate(90, expand=True)
        ew.save(LANDMARKS / f"roof_ew_{name}.webp", "WEBP", lossless=True)
        ns.save(LANDMARKS / f"roof_ns_{name}.webp", "WEBP", lossless=True)
        print(f"Wrote roof_ew_{name}.webp ({ew.size}) and roof_ns_{name}.webp ({ns.size})")
    remove_facade_chimneys()
    write_chimneys()


if __name__ == "__main__":
    if "--place-chimneys" in sys.argv:
        place_chimneys()
    else:
        main()
