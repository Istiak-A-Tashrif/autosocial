#!/usr/bin/env python3
"""Measure a render and score it against a grade in config/grades.yaml.

    python tools/grade.py "renders/<date>/<id> - story master.mp4"
    python tools/grade.py <file> --grade A          # pass/fail against grade A
    python tools/grade.py <file> --json             # machine-readable

A grade is a contract, not an opinion. This prints the measured value, the band, and the gap.
Exit code 0 when the file matches the requested grade (or any grade), 1 when it does not.
"""
from __future__ import annotations

import argparse
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

import imageio_ffmpeg
import yaml
from PIL import Image, ImageChops, ImageStat

ROOT = Path(__file__).resolve().parent.parent
FF = imageio_ffmpeg.get_ffmpeg_exe()
GRADES = ROOT / "config" / "grades.yaml"


def run(args: list[str]) -> str:
    p = subprocess.run(args, capture_output=True, text=True, errors="replace")
    return p.stdout + p.stderr


def probe(path: Path) -> dict:
    out = run([FF, "-hide_banner", "-i", str(path)])
    dur = re.search(r"Duration: (\d+):(\d+):(\d+\.\d+)", out)
    vid = re.search(r"Stream #0:0.*?(\d{2,5})x(\d{2,5}).*?([\d.]+) fps", out)
    br = re.search(r"bitrate: (\d+) kb/s", out)
    if not (dur and vid):
        return {}
    h, m, s = (float(x) for x in dur.groups())
    return {
        "duration_s": round(h * 3600 + m * 60 + s, 2),
        "width": int(vid.group(1)), "height": int(vid.group(2)),
        "fps": float(vid.group(3)),
        "bitrate_kbps": int(br.group(1)) if br else None,
    }


def motion_energy(path: Path, fps_sample: int = 4) -> float | None:
    """Mean absolute delta between frames 0.25s apart on a 64x64 grey proxy."""
    with tempfile.TemporaryDirectory() as tmp:
        run([FF, "-hide_banner", "-loglevel", "error", "-i", str(path),
             "-vf", f"fps={fps_sample},scale=64:64,format=gray", "-y", f"{tmp}/m%04d.png"])
        files = sorted(Path(tmp).glob("m*.png"))
        if len(files) < 2:
            return None
        deltas, prev = [], Image.open(files[0]).convert("L")
        for f in files[1:]:
            cur = Image.open(f).convert("L")
            deltas.append(ImageStat.Stat(ImageChops.difference(prev, cur)).mean[0])
            prev = cur
    return round(sum(deltas) / len(deltas), 3)


def scene_cuts(path: Path, threshold: float = 0.30) -> int:
    out = run([FF, "-hide_banner", "-i", str(path), "-vf",
               f"select='gt(scene,{threshold})',showinfo", "-an", "-f", "null", "-"])
    return len(re.findall(r"pts_time:([\d.]+)", out))


def in_band(value, band: dict) -> bool:
    if value is None:
        return False
    lo, hi = band.get("min"), band.get("max")
    if lo is not None and value < lo:
        return False
    if hi is not None and value > hi:
        return False
    return True


def score(measured: dict, grade: dict) -> dict:
    rows, gaps = [], 0
    for dim, band in (grade.get("measured_bands") or {}).items():
        value = measured.get(dim)
        if value is None:
            # Not measured. Neutral, not a gap.
            rows.append({"dimension": dim, "measured": None,
                         "band": f"{band.get('min', '-')} .. {band.get('max', '-')}", "pass": None})
            continue
        ok = in_band(value, band)
        if not ok:
            gaps += 1
        rows.append({"dimension": dim, "measured": value,
                     "band": f"{band.get('min', '-')} .. {band.get('max', '-')}", "pass": ok})
    return {"grade": grade["id"], "label": grade.get("label"), "rows": rows, "gaps": gaps}


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("file")
    ap.add_argument("--grade", choices=["A", "B", "C"], help="require this grade")
    ap.add_argument("--json", action="store_true")
    args = ap.parse_args()

    path = Path(args.file)
    if not path.exists():
        print(f"no such file: {path}", file=sys.stderr)
        return 1

    cfg = yaml.safe_load(GRADES.read_text(encoding="utf-8"))
    grades = {g["id"]: g for g in cfg["grades"]}

    measured = probe(path)
    if not measured:
        print("could not read the container", file=sys.stderr)
        return 1
    measured["motion_energy"] = motion_energy(path)
    measured["cuts"] = scene_cuts(path)

    results = [score(measured, g) for g in grades.values()]
    results.sort(key=lambda r: r["gaps"])
    best = results[0]
    consistent = [r["grade"] for r in results if r["gaps"] == 0]

    if args.json:
        print(json.dumps({"measured": measured, "scores": results, "consistent": consistent}, indent=1))
        if args.grade:
            return 0 if next(r for r in results if r["grade"] == args.grade)["gaps"] == 0 else 1
        return 0 if consistent else 1
    else:
        print(f"{path.name}")
        print(f"  {measured['duration_s']}s  {measured['width']}x{measured['height']}  "
              f"{measured['fps']}fps  {measured['bitrate_kbps']}kbps  "
              f"motion {measured['motion_energy']}  cuts {measured['cuts']}")
        print()
        for r in results:
            mark = "consistent" if r["gaps"] == 0 else f"{r['gaps']} gap(s)"
            print(f"  grade {r['grade']} ({r['label']}): {mark}")
            if r["gaps"] or args.grade == r["grade"]:
                for row in r["rows"]:
                    flag = "n/a " if row["pass"] is None else ("ok  " if row["pass"] else "MISS")
                    print(f"    {flag} {row['dimension']:<20} {str(row['measured']):>8}   band {row['band']}")

    if args.grade:
        target = next(r for r in results if r["grade"] == args.grade)
        if target["gaps"]:
            print(f"\nnot grade {args.grade}. {target['gaps']} dimension(s) out of band.")
            return 1
        if len(consistent) > 1:
            print(f"\nconsistent with {', '.join(consistent)}. The declared framing decides: "
                  f"full-bleed is A, nested is C.")
        else:
            print(f"\nis grade {args.grade}.")
        return 0
    if not consistent:
        print(f"\nmatches no grade. nearest is {best['grade']} with {best['gaps']} gap(s).")
        return 1
    print(f"\nconsistent with {', '.join(consistent)}.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
