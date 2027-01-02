#!/usr/bin/env python3
"""DefenseGame shell guard for Cursor beforeShellExecution hooks."""

from __future__ import annotations

import json
import re
import sys
from typing import Any

DENY_PATTERNS: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"(?<!\w)npm\s+ci\b", re.I), "npm ci is blocked — use `npm run setup -- --with-tsc-biome`."),
    (
        re.compile(r"(?<!\w)npm\s+install\b", re.I),
        "npm install is blocked — use `npm run setup -- --with-tsc-biome` (never npm ci/install in agent sessions).",
    ),
    (
        re.compile(r"(?<!\w)npm\s+run\s+knip\b", re.I),
        "npm run knip is CI-only in this repo; the verify job runs it on GitHub runners.",
    ),
]

SIM_ASK_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"(?<!\w)npm\s+run\s+test:sim\b", re.I),
    re.compile(r"(?<!\w)npm\s+run\s+sim:", re.I),
    re.compile(r"(?<!\w)npm\s+run\s+sim\b", re.I),
]


def respond(payload: dict[str, Any]) -> None:
    sys.stdout.write(json.dumps(payload))
    sys.stdout.flush()


def main() -> int:
    raw = sys.stdin.read()
    try:
        data = json.loads(raw or "{}")
    except json.JSONDecodeError:
        respond(
            {
                "permission": "deny",
                "user_message": "Hook could not parse shell input.",
                "agent_message": "beforeShellExecution guard failed to parse stdin JSON.",
            }
        )
        return 0

    command = str(data.get("command") or "")

    for pattern, message in DENY_PATTERNS:
        if pattern.search(command):
            respond(
                {
                    "permission": "deny",
                    "user_message": message,
                    "agent_message": message,
                }
            )
            return 0

    for pattern in SIM_ASK_PATTERNS:
        if pattern.search(command):
            respond(
                {
                    "permission": "ask",
                    "user_message": "Economy sim commands are opt-in. Allow this run?",
                    "agent_message": (
                        "DefenseGame sim scripts (test:sim, sim:economy, sim:bands, sim:fights, "
                        "sim:structures) only when the user asked. Confirm before running."
                    ),
                }
            )
            return 0

    respond({"permission": "allow"})
    return 0


if __name__ == "__main__":
    raise SystemExit(main())