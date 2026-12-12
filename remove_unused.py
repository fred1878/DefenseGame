"""Drop re-exported names that nothing imports from the entry module.

Usage: python3 remove_unused.py <entry file> <module:Name,Name> [<module:Name,...>]
"""

import pathlib
import re
import sys

HEAD = re.compile(r'^export (type )?\{(.*)$')
NAME = re.compile(r"[A-Za-z0-9_]+")
FROM = re.compile(r'from "(\./[A-Za-z0-9_]+)";$')


def main() -> None:
    entry = pathlib.Path(sys.argv[1])
    drop = {}
    for spec in sys.argv[2:]:
        module, names = spec.split(":")
        drop.setdefault("./" + module, set()).update(
            n for n in names.split(",") if n
        )

    lines = entry.read_text().split("\n")
    out = []
    removed = set()
    i = 0
    while i < len(lines):
        line = lines[i]
        m = HEAD.match(line)
        if not m:
            out.append(line)
            i += 1
            continue
        is_type = bool(m.group(1))
        names = [n for n in NAME.findall(m.group(2)) if n != "type"]
        i += 1
        while i < len(lines) and "}" not in lines[i]:
            names += [n for n in NAME.findall(lines[i]) if n != "type"]
            i += 1
        tail = lines[i]
        module = FROM.search(tail.split("from")[-1] if "from" in tail else tail)
        mod = "./" + FROM.search(tail).group(1)[2:] if FROM.search(tail) else None
        i += 1
        keep = [n for n in names if not (mod in drop and n in drop[mod])]
        removed |= {n for n in names if n not in keep}
        if not keep:
            continue
        shown = ", ".join(keep)
        prefix = "export type" if is_type else "export"
        out.append(f'{prefix} {{ {shown} }} from "{mod}";')

    text = "\n".join(out).rstrip("\n") + "\n"
    entry.write_text(text)
    print(entry, "dropped:", ", ".join(sorted(removed)) or "none")


main()
