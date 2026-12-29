"""Speak a story script with the local Kokoro model and measure all times from the voice.

Use: .venv/kokoro/bin/python tools/story_voice.py <script.json> <voice.wav> <film.json>
The script gives no times. Its form is in .agents/skills/make-video/SKILL.md.
tools/timed_film.py runs this tool.
"""
import hashlib
import html
import json
import re
import sys
from pathlib import Path

import numpy as np
import soundfile
from kokoro_onnx import Kokoro

from align_words import align, clean

RATE, LEAD, LINE_GAP, SHOT_GAP, TAIL = 24000, 0.15, 0.14, 0.22, 0.9
# The host changes pose at each line. These poses are used when the script gives none.
POSES = ["left", "open", "up", "think", "five", "temple", "pinch", "shrug", "upR", "type"]


def speak(kokoro, cache, voice, speed, words):
    """Return the audio of one line with no silence at its ends. Old results are used again."""
    file = cache / (hashlib.sha1(f"story {voice} {speed} {words}".encode()).hexdigest()[:12] + ".wav")
    if not file.exists():
        samples, _ = kokoro.create(words, voice=voice, speed=speed, lang="en-us")
        loud = np.flatnonzero(np.abs(samples) > 0.012)
        soundfile.write(file, samples[loud[0]: loud[-1] + 1], RATE, subtype="PCM_16")
    return soundfile.read(file, dtype="float32")[0]


def split(words):
    """Cut a line into caption groups: about 5 words or 26 letters. A comma or a stop ends a group."""
    groups, now = [], []
    for w in words:
        if now and (len(now) == 5 or len(" ".join(x["text"] for x in [*now, w])) > 26):
            groups.append(now)
            now = []
        now.append(w)
        if len(now) > 1 and re.search(r"[.,:;!?]$", w["text"]):
            groups.append(now)
            now = []
    if now:
        # One last word stays with the group before it.
        if groups and len(now) == 1 and not re.search(r"[.!?]$", groups[-1][-1]["text"]):
            groups[-1] += now
        else:
            groups.append(now)
    return groups


def cue(data, spoken, shot):
    """Change each "on": "<word>" into "at": <video time of that word in this shot>."""
    if isinstance(data, list):
        return [cue(x, spoken, shot) for x in data]
    if not isinstance(data, dict):
        return data
    data = {k: cue(v, spoken, shot) for k, v in data.items()}
    if "on" in data:
        want = clean(data.pop("on"))
        data["at"] = next((w["start"] for w in spoken if clean(w["text"]) == want), None)
        if data["at"] is None:
            raise SystemExit(f"Shot {shot}: the word '{want}' is not in the lines of this shot.")
    return data


def main():
    script = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))
    voice, speed = script.get("voice", "am_michael"), script.get("speed", 1.12)
    models = Path.home() / ".cache" / "kokoro-onnx"
    cache = Path(sys.argv[2]).parent / "timed-voice"
    cache.mkdir(parents=True, exist_ok=True)
    kokoro = Kokoro(str(models / "kokoro-v1.0.onnx"), str(models / "voices-v1.0.bin"))

    pieces, lines, at = [np.zeros(int(LEAD * RATE), dtype=np.float32)], [], LEAD
    for n, shot in enumerate(script["shots"]):
        for i, line in enumerate(shot["lines"]):
            line = line if isinstance(line, dict) else {"text": line}
            audio = speak(kokoro, cache, voice, speed, line.get("say") or line["text"].replace("*", ""))
            gap = np.zeros(int((LINE_GAP if i < len(shot["lines"]) - 1 else SHOT_GAP) * RATE), dtype=np.float32)
            lines.append({**line, "shot": n, "first": i == 0, "start": at, "end": at + len(audio) / RATE})
            pieces += [audio, gap]
            at += (len(audio) + len(gap)) / RATE
    pieces.append(np.zeros(int(TAIL * RATE), dtype=np.float32))
    track = np.concatenate(pieces)
    soundfile.write(sys.argv[2], track, RATE, subtype="PCM_16")

    starts = iter(align(sys.argv[2], [w.strip("*") for x in lines for w in x["text"].split()]))
    groups, poses, spoken = [], [], [[] for _ in script["shots"]]
    for i, line in enumerate(lines):
        words, floor = [], line["start"]
        for w in line["text"].split():
            # A word stays inside the time of its own line.
            floor = min(max(next(starts), floor), line["end"] - 0.05)
            words.append({"text": html.escape(w.lstrip("*")), "key": w.startswith("*"), "start": round(floor, 3)})
        words[0]["start"] = round(line["start"], 3)
        spoken[line["shot"]] += [{**w, "text": html.unescape(w["text"])} for w in words]
        groups += split(words)
        shot = script["shots"][line["shot"]]
        poses.append([round(line["start"], 3), line.get("pose") or (shot.get("pose") if line["first"] else None) or POSES[i % len(POSES)]])
    shots = [{"start": round(spoken[n][0]["start"], 3) if n else 0, "object": s["object"], "data": cue(s.get("data", {}), spoken[n], n + 1),
              "change": s.get("change"), "streak": s.get("streak")} for n, s in enumerate(script["shots"])]
    seconds = round(len(track) / RATE, 2)
    Path(sys.argv[3]).write_text(json.dumps({"groups": groups, "seconds": seconds, "poses": poses, "shots": shots}), encoding="utf-8")
    print(f"{len(lines)} lines, {len(shots)} shots, {seconds:.1f}s")


if __name__ == "__main__":
    main()
