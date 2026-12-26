#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-or-later
"""Put Ambrotype's effect plugins into trippy.html.

    python3 tools/build-trippy.py ../Ambrotype

Run it again when a plugin, or the Trippy or Glitch task's buttons, change there.
"""
import base64, gzip, json, re, struct, sys
from pathlib import Path

plugins = Path(sys.argv[1]) / "plugins"
page = Path(__file__).resolve().parent.parent / "trippy.html"


def manifest(name):
    return json.loads((plugins / name / "plugin.json").read_text())


groups, seen = [], set()
for task in ("trippy", "glitch-lab"):
    tools = []
    for t in manifest(task)["task"]["tools"]:
        # The commands (Trip me, Back to normal) are the page's own; Glitch repeats some of Trippy's.
        if "effect" in t and t["label"] not in seen:
            seen.add(t["label"])
            tools.append(t)
    groups.append({"label": manifest(task)["task"]["label"], "tools": tools})

used = sorted({t["effect"] for g in groups for t in g["tools"]})
wasm = [(plugins / p / "plugin.wasm").read_bytes() for p in used]
head = json.dumps({
    "groups": groups,
    "plugins": [{"manifest": manifest(p), "size": len(w)} for p, w in zip(used, wasm)],
}).encode()
blob = base64.b64encode(gzip.compress(struct.pack("<I", len(head)) + head + b"".join(wasm), 9, mtime=0)).decode()

html, n = re.subn(r'(id="fxdata">)[^<]*', lambda m: m[1] + blob, page.read_text(encoding="utf-8"))
assert n == 1, "trippy.html has no fxdata script"
page.write_text(html, encoding="utf-8")
print(f"{len(used)} plugins, {len(seen)} effects, {len(blob) // 1024} KB")
