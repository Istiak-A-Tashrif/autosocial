#!/usr/bin/env python3
"""Check a story script. Its form is in .agents/skills/make-video/SKILL.md.

    python tools/script_check.py content/scripts/<id>.json

Checks the objects, the poses, the hook, the sources, and that no price and no call to action is in it.
Exit code 0 when clean, 1 when not.
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THREE = ROOT / "tools" / "threejs-render"
CHANGES = {None, "stream", "shatter", "flip", "rise", "none"}

PRICE_RE = re.compile(r"(?:\$|€|£|₹)\s?\d|(?:\d+\s?(?:usd|dollars|rupees|aed))", re.I)
CTA_RE = re.compile(r"link in bio|buy now|swipe up|click the link|dm me", re.I)


def check_story(path: Path) -> list[str]:
    """Check a story script: known objects and poses, a short hook, sources, no price, no CTA."""
    script = json.loads(path.read_text(encoding="utf-8"))
    if "shots" not in script:
        return [f"{path.name}: no `shots`"]
    board = script.get("layout") == "board"
    if script.get("layout") not in (None, "story", "board"):
        return [f"{path.name}: layout {script['layout']!r} is not known"]
    own = THREE / "scenes" / f"{path.stem}.js"
    code = "".join((THREE / "scenes" / x).read_text(encoding="utf-8") for x in (("board.js", "board3d.js") if board else ("objects.js",))) + (own.read_text(encoding="utf-8") if own.exists() and not board else "")
    objects = set(re.findall(r"^objects\.(\w+) =", code, re.M))
    poses = set(re.findall(r"^  (\w+): *\[\[", (THREE / "copy.html").read_text(encoding="utf-8"), re.M)) | {None}
    fails, said = [], []
    for n, shot in enumerate(script["shots"], 1):
        lines = [x if isinstance(x, dict) else {"text": x} for x in shot.get("lines", [])]
        said += [x["text"].replace("*", "") for x in lines]
        if not lines:
            fails.append(f"{path.name}: shot {n} has no lines")
        if shot.get("object") not in objects:
            fails.append(f"{path.name}: shot {n} object {shot.get('object')!r} is not one of {sorted(objects)}")
        if shot.get("change") not in CHANGES:
            fails.append(f"{path.name}: shot {n} change {shot['change']!r} is not known")
        for pose in [shot.get("pose"), *(x.get("pose") for x in lines)]:
            if pose not in poses:
                fails.append(f"{path.name}: shot {n} pose {pose!r} is not known")
    if said and len(said[0].split()) > 12:
        fails.append(f"{path.name}: the hook has {len(said[0].split())} words. The maximum is 12")
    if not script.get("sources"):
        fails.append(f"{path.name}: no `sources` (rule 1)")
    everything = " ".join(said) + json.dumps([s.get("data") for s in script["shots"]], ensure_ascii=False)
    if PRICE_RE.search(everything):
        fails.append(f"{path.name}: a price appears in the script (rule 2)")
    if CTA_RE.search(everything):
        fails.append(f"{path.name}: a CTA is written into the script (rule 2)")
    words = sum(len(s.split()) for s in said)
    print(f"     {len(script['shots'])} shots, {words} words, about {words / 2.9:.0f}s")
    return fails


def main() -> int:
    args = sys.argv[1:]
    if not args:
        print(__doc__)
        return 2
    all_fails = []
    for a in args:
        p = Path(a)
        if not p.is_absolute():
            p = ROOT / a
        f = check_story(p)
        all_fails += f
        print(f"{'FAIL' if f else 'OK  '} {a}")
        for line in f:
            print(f"     {line}")
    return 1 if all_fails else 0


if __name__ == "__main__":
    raise SystemExit(main())
