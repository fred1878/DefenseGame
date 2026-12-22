#!/usr/bin/env python3
"""Generate the wall-defense SFX one-shots as 22.05 kHz mono 16-bit WAV.

Each cue is synthesized from sine partials and seeded noise, then written to
public/assets/audio/sfx/. The clips are original work for this project (CC0).
Run from the repo root:

    python3 tools/wall-defense-art/audio-sfx/generate_sfx.py
"""
from __future__ import annotations

import math
import random
import struct
import wave
from pathlib import Path

RATE = 22050
OUT = Path("public/assets/audio/sfx")


def zero(seconds: float) -> list[float]:
    return [0.0] * int(RATE * seconds)


def envelope(i: int, n: int, attack: float, release: float) -> float:
    a = max(1, int(RATE * attack))
    r = max(1, int(RATE * release))
    if i < a:
        return i / a
    if i > n - r:
        return max(0.0, (n - i) / r)
    return 1.0


def add_tone(
    buf: list[float],
    start: float,
    seconds: float,
    f0: float,
    f1: float,
    amp: float,
    attack: float = 0.004,
    release: float = 0.04,
    harmonic: float = 0.0,
) -> None:
    n = int(RATE * seconds)
    off = int(RATE * start)
    for i in range(n):
        p = i / n
        t = i / RATE
        f = f0 + (f1 - f0) * p
        phase = 2 * math.pi * (f0 * t + (f1 - f0) * t * p * 0.5)
        v = math.sin(phase) + harmonic * math.sin(2 * phase)
        buf[off + i] += v * amp * envelope(i, n, attack, release)


def add_noise(
    buf: list[float],
    start: float,
    seconds: float,
    amp: float,
    attack: float,
    release: float,
    smooth: float = 0.0,
    seed: int = 1,
) -> None:
    rng = random.Random(seed)
    n = int(RATE * seconds)
    off = int(RATE * start)
    carry = 0.0
    for i in range(n):
        white = rng.uniform(-1.0, 1.0)
        carry = carry * smooth + white * (1.0 - smooth)
        buf[off + i] += carry * amp * envelope(i, n, attack, release)


def write_wav(name: str, buf: list[float], peak: float = 0.72) -> None:
    top = max(1e-9, max(abs(v) for v in buf))
    gain = peak / top
    frames = b"".join(
        struct.pack("<h", int(max(-1.0, min(1.0, v * gain)) * 32767)) for v in buf
    )
    path = OUT / name
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(frames)


def sentry_shot() -> list[float]:
    buf = zero(0.16)
    add_noise(buf, 0.0, 0.05, 0.5, 0.001, 0.04, smooth=0.2, seed=11)
    add_tone(buf, 0.0, 0.14, 1100, 320, 0.8, attack=0.002, release=0.09)
    add_tone(buf, 0.0, 0.05, 2400, 1800, 0.25, attack=0.001, release=0.03)
    return buf


def pitch_spray() -> list[float]:
    buf = zero(0.5)
    add_noise(buf, 0.0, 0.46, 0.7, 0.05, 0.3, smooth=0.55, seed=23)
    add_noise(buf, 0.02, 0.34, 0.35, 0.03, 0.26, smooth=0.15, seed=29)
    add_tone(buf, 0.02, 0.2, 520, 260, 0.18, attack=0.02, release=0.14)
    return buf


def scorpion_fire() -> list[float]:
    buf = zero(0.32)
    add_noise(buf, 0.0, 0.035, 0.55, 0.001, 0.03, smooth=0.1, seed=31)
    add_tone(buf, 0.0, 0.3, 220, 65, 0.95, attack=0.002, release=0.16, harmonic=0.35)
    add_tone(buf, 0.015, 0.16, 760, 180, 0.35, attack=0.002, release=0.1)
    return buf


def ward_proc() -> list[float]:
    buf = zero(0.42)
    add_tone(buf, 0.0, 0.4, 1320, 1290, 0.55, attack=0.004, release=0.3)
    add_tone(buf, 0.01, 0.36, 1980, 1940, 0.4, attack=0.004, release=0.28)
    add_tone(buf, 0.0, 0.24, 2640, 2600, 0.22, attack=0.002, release=0.2)
    add_noise(buf, 0.0, 0.12, 0.12, 0.001, 0.1, smooth=0.4, seed=37)
    return buf


def brazier_burst() -> list[float]:
    buf = zero(0.55)
    add_noise(buf, 0.0, 0.5, 0.8, 0.02, 0.34, smooth=0.8, seed=41)
    add_noise(buf, 0.0, 0.3, 0.3, 0.005, 0.22, smooth=0.2, seed=43)
    add_tone(buf, 0.02, 0.38, 160, 90, 0.4, attack=0.03, release=0.25, harmonic=0.2)
    rng = random.Random(47)
    for _ in range(6):
        t = rng.uniform(0.06, 0.38)
        add_noise(buf, t, 0.02, 0.35, 0.001, 0.015, smooth=0.1, seed=rng.randint(1, 999))
    return buf


def rally_cry() -> list[float]:
    buf = zero(0.62)
    add_tone(buf, 0.0, 0.22, 294, 330, 0.65, attack=0.02, release=0.05, harmonic=0.45)
    add_tone(buf, 0.2, 0.4, 392, 440, 0.75, attack=0.015, release=0.2, harmonic=0.45)
    add_tone(buf, 0.2, 0.4, 587, 660, 0.2, attack=0.015, release=0.2)
    return buf


def beacon_flare() -> list[float]:
    buf = zero(0.7)
    add_tone(buf, 0.0, 0.66, 880, 900, 0.45, attack=0.01, release=0.5)
    add_tone(buf, 0.03, 0.6, 1320, 1350, 0.35, attack=0.01, release=0.45)
    add_tone(buf, 0.07, 0.55, 1760, 1800, 0.28, attack=0.01, release=0.42)
    add_noise(buf, 0.0, 0.3, 0.14, 0.01, 0.24, smooth=0.5, seed=53)
    return buf


CLIPS = {
    "wall_sentry_shot_01.wav": sentry_shot,
    "pitch_spray_01.wav": pitch_spray,
    "wall_scorpion_fire_01.wav": scorpion_fire,
    "ward_proc_01.wav": ward_proc,
    "brazier_burst_01.wav": brazier_burst,
    "rally_cry_01.wav": rally_cry,
    "beacon_flare_01.wav": beacon_flare,
}


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for name, make in CLIPS.items():
        write_wav(name, make())
        print(f"wrote {OUT / name}")


if __name__ == "__main__":
    main()
