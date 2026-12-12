"""Report re-exported names that nothing outside the entry imports.

Usage: python3 dead_reexports.py <entry file>
"""

import pathlib
import re
import subprocess
import sys

START = re.compile(r'^export (?:type )?\{ ?(.*)$')
NAME = re.compile(r"[A-Za-z0-9_]+")


def blocks(text):
    current = None
    for line in text.split("\n"):
        stripped = line.strip()
        if current is None:
            m = START.match(stripped)
            if m:
                current = {"names": [], "mod": None}
                body = m.group(1)
                if "}" in body:
                    names = body[: body.index("}")]
                    mod = re.search(r'from "(\./[^"]+)"', body)
                    current["names"] = [
                        n for n in NAME.findall(names) if n != "type"
                    ]
                    current["mod"] = mod.group(1) if mod else None
                    yield current
                    current = None
                else:
                    current["names"] = [n for n in NAME.findall(body) if n != "type"]
            continue
        if "}" in stripped:
            names = stripped[: stripped.index("}")]
            current["names"] += [n for n in NAME.findall(names) if n != "type"]
            mod = re.search(r'from "(\./[^"]+)"', stripped)
            current["mod"] = mod.group(1) if mod else None
            yield current
            current = None
        else:
            current["names"] += [n for n in NAME.findall(stripped) if n != "type"]


def grep(name):
    out = subprocess.run(
        ["git", "grep", "-l", "-w", name, "--", "src"], capture_output=True, text=True
    ).stdout
    return [p for p in out.split("\n") if p]


entry = sys.argv[1]
text = pathlib.Path(entry).read_text()
checked = 0
for block in blocks(text):
    if not block["mod"]:
        continue
    module = block["mod"][2:] + ".ts"
    for name in block["names"]:
        checked += 1
        files = [
            p
            for p in grep(name)
            if not p.startswith(entry + ":") and not p.endswith("/" + module)
        ]
        if not files:
            print(f"  DEAD {name} (from {block['mod']})")
print(f"{entry}: {checked} re-exported names checked")
