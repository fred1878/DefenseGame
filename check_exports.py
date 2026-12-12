"""Flag exported names in new modules that nothing outside the module mentions.

Usage: python3 check_exports.py <branch>...
"""

import re
import subprocess
import sys

DECL = re.compile(r"^export (?:async )?(?:function|const|type|class|interface) ([A-Za-z0-9_]+)")


def git(*args):
    return subprocess.run(["git", *args], capture_output=True, text=True).stdout


for branch in sys.argv[1:]:
    changed = [
        p
        for p in git("diff", "--name-only", "origin/main", branch).split("\n")
        if p.startswith("src/") and p.endswith(".ts")
    ]
    new_files = [p for p in changed if not git("cat-file", "-e", f"origin/main:{p}") and False]
    added = subprocess.run(
        ["git", "diff", "--diff-filter=A", "--name-only", "origin/main", branch],
        capture_output=True,
        text=True,
    ).stdout.split("\n")
    added = [p for p in added if p.startswith("src/") and p.endswith(".ts")]
    print(f"== {branch}: {len(added)} new modules")
    for path in added:
        text = git("show", f"{branch}:{path}")
        for line in text.split("\n"):
            m = DECL.match(line)
            if not m:
                continue
            name = m.group(1)
            hits = git("grep", "-l", "-w", name, branch, "--", "src").split("\n")
            others = [h for h in hits if h and not h.endswith(path)]
            if not others:
                print(f"  UNUSED {path}:{name}")
