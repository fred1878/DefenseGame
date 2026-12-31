"""Shared path roots for the hero 8-direction sheet pipeline.

Source exports, archives and review images stay outside git under
``artifacts/hero-8dir/`` by default. Set ``HERO_ARTIFACT_ROOT`` to use another
source tree. Final packed sheets are written to ``public/assets/sprites/hero/``.
"""
from __future__ import annotations

import os
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[3]
ARTIFACT_ROOT = Path(
    os.environ.get("HERO_ARTIFACT_ROOT", REPO_ROOT / "artifacts" / "hero-8dir")
).expanduser().resolve()
SHEETS_DIR = REPO_ROOT / "public" / "assets" / "sprites" / "hero"
