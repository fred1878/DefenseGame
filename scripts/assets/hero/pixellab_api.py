#!/usr/bin/env python3
"""Small PixelLab v2 API helper (stdlib only) for animation tests and repairs."""
from __future__ import annotations

import json
import os
import time
import urllib.error
import urllib.request
from pathlib import Path

API = "https://api.pixellab.ai/v2"
HERO_ID = "f4ddffee-7f94-4773-9158-5d4296d49627"
SWORD_ID = "bad12954-f419-48d9-b294-7c6f77e479d1"
WALK_GROUP = "279ae90d-a870-48ff-a2d1-0fbd2b1fb3cb"
SWING_GROUP = "00d98ff9-784e-40ff-ab95-fff80bea5fd5"
DIRECTIONS = ["south", "south-east", "east", "north-east", "north", "north-west", "west", "south-west"]


def token() -> str:
    tok = os.environ.get("PIXELLAB_API_TOKEN")
    if tok:
        return tok
    env = Path(__file__).resolve().parents[3] / ".env.local"
    for line in env.read_text().splitlines():
        if line.startswith("PIXELLAB_API_TOKEN="):
            return line.split("=", 1)[1].strip().strip('"').strip("'")
    raise SystemExit("PIXELLAB_API_TOKEN not found")


def request(method: str, path: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    req = urllib.request.Request(
        f"{API}{path}",
        data=data,
        method=method,
        headers={
            "Authorization": f"Bearer {token()}",
            "Accept": "application/json",
            **({"Content-Type": "application/json"} if data is not None else {}),
        },
    )
    try:
        with urllib.request.urlopen(req, timeout=120) as r:
            text = r.read().decode()
            return json.loads(text) if text else {}
    except urllib.error.HTTPError as e:
        detail = e.read().decode()[:1500]
        raise SystemExit(f"{method} {path} -> HTTP {e.code}: {detail}") from e


def balance() -> float:
    d = request("GET", "/balance")
    return float(d.get("subscription", {}).get("generations", 0))


def create_animation(body: dict) -> dict:
    return request("POST", "/characters/animations", {"async_mode": True, **body})


def get_job(job_id: str) -> dict:
    return request("GET", f"/background-jobs/{job_id}")


def wait_jobs(job_ids: list[str], label: str = "job", timeout_s: int = 900) -> list[dict]:
    start = time.time()
    jobs: list[dict] = []
    while True:
        jobs = [get_job(j) for j in job_ids]
        statuses = [(j.get("status") or "").lower() for j in jobs]
        if all(s == "completed" for s in statuses):
            return jobs
        failed = [j for j in jobs if (j.get("status") or "").lower() in ("failed", "cancelled", "canceled")]
        if failed:
            raise SystemExit(f"{label} failed: {json.dumps(failed[0].get('last_response'))[:800]}")
        if time.time() - start > timeout_s:
            raise SystemExit(f"{label} timed out: {statuses}")
        print(f"[{label}] {sum(s == 'completed' for s in statuses)}/{len(jobs)} complete", flush=True)
        time.sleep(5)


def get_character(character_id: str) -> dict:
    return request("GET", f"/characters/{character_id}")


def delete_direction(character_id: str, group_id: str, direction: str) -> dict:
    return request("DELETE", f"/characters/{character_id}/animations/{group_id}/directions/{direction}")


def find_animation(character_id: str, group_id: str) -> dict | None:
    detail = get_character(character_id)
    for anim in detail.get("animations") or []:
        if anim.get("animation_group_id") == group_id:
            return anim
    return None


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    req = urllib.request.Request(
        url, headers={"Authorization": f"Bearer {token()}", "Accept": "*/*"}
    )
    with urllib.request.urlopen(req, timeout=120) as r:
        dest.write_bytes(r.read())


def export_animation(
    character_id: str,
    group_id: str,
    out_dir: Path,
    directions: list[str] | None = None,
) -> dict[str, int]:
    """Download frames of one animation group to out_dir/<dir>/frame_NNN.png."""
    anim = find_animation(character_id, group_id)
    if not anim:
        raise SystemExit(f"animation group {group_id} not found on {character_id}")
    counts: dict[str, int] = {}
    for d in anim.get("directions") or []:
        name = d["direction"]
        if directions and name not in directions:
            continue
        for i, url in enumerate(d["frames"]):
            download(url, out_dir / name / f"frame_{i:03d}.png")
        counts[name] = len(d["frames"])
    return counts
