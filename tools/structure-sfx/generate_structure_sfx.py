#!/usr/bin/env python3
"""Generate the structure material hit / destruction SFX as 22.05 kHz mono 16-bit WAV.

Stone thud, wood knock/crack and metal clang for hits, a heavier variant of
each for a hit that drops a wear stage, and a destruction cue per material
(stone rubble collapse, wood planks breaking, metal plates crashing).
Synthesized from sine / inharmonic partials and seeded noise, written to
public/assets/audio/sfx/. Original work for this project (CC0).
Run from the repo root:

    python3 tools/structure-sfx/generate_structure_sfx.py
"""
from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path("public/assets/audio/sfx")


def buf(seconds: float) -> list[float]:
    return [0.0] * int(RATE * seconds)


def tone(b, start, seconds, f0, f1, amp, decay, attack=0.002):
    off = int(RATE * start)
    n = int(RATE * seconds)
    phase = 0.0
    for i in range(n):
        if off + i >= len(b):
            break
        t = i / RATE
        p = i / n
        f = f0 + (f1 - f0) * p
        phase += 2 * math.pi * f / RATE
        a = min(1.0, i / max(1, int(RATE * attack)))
        b[off + i] += math.sin(phase) * amp * a * math.exp(-t / decay)


def noise(b, start, seconds, amp, decay, rng, low=0.0, high=1.0):
    """Filtered noise burst: low/high are one-pole coefficients (0..1)."""
    off = int(RATE * start)
    n = int(RATE * seconds)
    lp = 0.0
    hp_prev_in = 0.0
    hp = 0.0
    for i in range(n):
        if off + i >= len(b):
            break
        t = i / RATE
        x = rng.uniform(-1, 1)
        lp += high * (x - lp)
        hp = low * (hp + lp - hp_prev_in)
        hp_prev_in = lp
        y = hp if low > 0 else lp
        b[off + i] += y * amp * math.exp(-t / decay)


def finish(b, peak=0.85):
    m = max(1e-9, max(abs(v) for v in b))
    g = peak / m
    n = len(b)
    fade = int(RATE * 0.01)
    out = []
    for i, v in enumerate(b):
        v *= g
        if i > n - fade:
            v *= (n - i) / fade
        out.append(int(max(-1, min(1, v)) * 32767))
    return out


def write(name, b, peak=0.85):
    OUT.mkdir(parents=True, exist_ok=True)
    with wave.open(str(OUT / name), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(struct.pack("<%dh" % len(b), *finish(b, peak)))


def stone_hit(heavy=False):
    rng = random.Random(11 if not heavy else 12)
    b = buf(0.16 if not heavy else 0.30)
    tone(b, 0, len(b) / RATE, 120 if not heavy else 85, 55 if not heavy else 40, 1.0, 0.05 if not heavy else 0.11)
    noise(b, 0, 0.06, 0.7, 0.015, rng, high=0.35)
    if heavy:
        noise(b, 0.03, 0.2, 0.5, 0.06, rng, high=0.25)
        tone(b, 0.02, 0.25, 60, 38, 0.6, 0.12)
    return b


def wood_hit(heavy=False):
    rng = random.Random(21 if not heavy else 22)
    b = buf(0.14 if not heavy else 0.28)
    # hollow knock
    tone(b, 0, 0.12, 330, 250, 0.8, 0.035)
    tone(b, 0, 0.10, 610, 520, 0.35, 0.02)
    noise(b, 0, 0.03, 0.9, 0.006, rng, high=0.8)
    if heavy:
        # crack: sharp splintering snaps after the knock
        for k, s in enumerate((0.035, 0.07, 0.11, 0.15)):
            noise(b, s, 0.05, 0.9 - k * 0.15, 0.008, rng, low=0.6, high=1.0)
        tone(b, 0.03, 0.22, 210, 150, 0.6, 0.08)
    return b


def metal_hit(heavy=False):
    b = buf(0.26 if not heavy else 0.45)
    base = 740 if not heavy else 520
    parts = ((1.0, 1.0), (2.76, 0.55), (5.40, 0.35), (8.93, 0.2))
    d = 0.07 if not heavy else 0.14
    for ratio, amp in parts:
        tone(b, 0, len(b) / RATE, base * ratio, base * ratio, amp, d / ratio ** 0.5)
    if heavy:
        for ratio, amp in parts:
            tone(b, 0.05, 0.38, base * 1.5 * ratio, base * 1.5 * ratio, amp * 0.5, d / ratio ** 0.5)
    return b


def stone_destroy():
    rng = random.Random(31)
    b = buf(0.75)
    tone(b, 0, 0.5, 80, 35, 1.0, 0.2)
    noise(b, 0, 0.7, 0.8, 0.22, rng, high=0.2)
    for k in range(9):
        s = 0.08 + k * 0.06 + rng.uniform(0, 0.03)
        noise(b, s, 0.06, 0.6 * (1 - k / 12), 0.012, rng, high=0.5)
        tone(b, s, 0.08, rng.uniform(90, 160), 60, 0.4, 0.025)
    return b


def wood_destroy():
    rng = random.Random(41)
    b = buf(0.65)
    # splitting crack then clattering planks
    noise(b, 0, 0.12, 1.0, 0.02, rng, low=0.5)
    tone(b, 0, 0.2, 260, 140, 0.8, 0.06)
    for k, s in enumerate((0.05, 0.09, 0.16, 0.2, 0.27, 0.33, 0.41, 0.48)):
        f = rng.uniform(240, 420)
        tone(b, s, 0.12, f, f * 0.8, 0.6 * (1 - k / 10), 0.03)
        noise(b, s, 0.03, 0.5, 0.006, rng, high=0.8)
    return b


def metal_destroy():
    rng = random.Random(51)
    b = buf(0.8)
    for start, base, amp in ((0, 420, 1.0), (0.09, 610, 0.7), (0.2, 350, 0.6), (0.33, 520, 0.4)):
        for ratio, a in ((1.0, 1.0), (2.76, 0.55), (5.40, 0.3)):
            tone(b, start, 0.45, base * ratio, base * ratio * 0.98, amp * a, 0.16 / ratio ** 0.5)
    noise(b, 0, 0.1, 0.5, 0.02, rng, low=0.7)
    return b


def main():
    write("structure_stone_hit_01.wav", stone_hit())
    write("structure_stone_stage_01.wav", stone_hit(True), 0.92)
    write("structure_stone_destroy_01.wav", stone_destroy(), 0.95)
    write("structure_wood_hit_01.wav", wood_hit())
    write("structure_wood_stage_01.wav", wood_hit(True), 0.92)
    write("structure_wood_destroy_01.wav", wood_destroy(), 0.95)
    write("structure_metal_hit_01.wav", metal_hit())
    write("structure_metal_stage_01.wav", metal_hit(True), 0.92)
    write("structure_metal_destroy_01.wav", metal_destroy(), 0.95)


if __name__ == "__main__":
    main()
