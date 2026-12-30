"""Paths and sound helpers for tools/timed_film.py: the music bed and the mouth movement."""
import bisect
import math
import random
import struct
import sys
import wave
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
THREE = ROOT / "tools" / "threejs-render"
# Kokoro needs Python 3.10 or later, so it has its own environment.
KOKORO_PYTHON = ROOT / ".venv" / "kokoro" / ("Scripts/python.exe" if sys.platform == "win32" else "bin/python")
RATE = 48000


def cue_sounds(shots):
    """Return (time, kind) for each part that comes on a spoken word, and for each hard cut."""
    def times(data):
        if isinstance(data, dict):
            return ([data["at"]] if "at" in data else []) + [t for v in data.values() for t in times(v)]
        return [t for v in data for t in times(v)] if isinstance(data, list) else []
    hits = [(s["start"], "thump") for s in shots if s.get("change") == "shatter"]
    for s in shots:
        hits += [(t, "thump" if s["object"] in ("counter", "dots") else "tick") for t in times(s["data"])]
    return hits


def score(beats, seconds, out, hits=()):
    """Write a quiet music bed with a soft sweep at each cut. Made here, so it has no license.

    hits adds short sounds: a tick for a small part, a thump for a large one."""
    rng = random.Random(3)
    chords = [(110, 164.8, 220, 261.6), (87.3, 130.8, 174.6, 220), (130.8, 196, 261.6, 329.6), (98, 146.8, 196, 246.9)]
    cuts = [b["start"] for b in beats[1:]]
    data, low = bytearray(), 0.0
    extra = [0.0] * (int(seconds * RATE) + 1)
    for at, kind in hits:
        for i in range(min(int(0.35 * RATE), len(extra) - int(at * RATE))):
            s = i / RATE
            if kind == "thump":
                v = math.sin(2 * math.pi * (48 * s + 4 * (1 - math.exp(-s * 25)))) * math.exp(-s * 11) * 0.55
            else:
                v = (math.sin(2 * math.pi * 1760 * s) + 0.5 * math.sin(2 * math.pi * 2640 * s)) * math.exp(-s * 45) * 0.16
            extra[int(at * RATE) + i] += v * min(1.0, s / 0.002)
    for n in range(int(seconds * RATE)):
        t = n / RATE
        chord = chords[int(t // 4) % len(chords)]
        swell = min(1.0, (t % 4) / 0.6, (4 - t % 4) / 0.6)
        v = sum(math.sin(2 * math.pi * f * t) for f in chord) * 0.045 * swell
        pulse = t % 0.6
        v += math.sin(2 * math.pi * 55 * pulse) * math.exp(-pulse * 18) * 0.22
        low += 0.12 * (rng.uniform(-1, 1) - low)
        near = bisect.bisect(cuts, t + 0.35)
        if near:
            d = t - cuts[near - 1]
            if -0.35 < d < 0.3:
                v += low * 0.9 * (1 - abs(d) / (0.35 if d < 0 else 0.3)) ** 2
        v += extra[n]
        v *= min(1.0, t / 0.4, (seconds - t) / 0.8)
        data += struct.pack("<h", int(max(-1, min(1, v)) * 32767))
    with wave.open(str(out), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(bytes(data))


def mouth_levels(voice):
    """Return how far the mouth opens (0 to 1) for each video frame, from the voice volume."""
    with wave.open(str(voice)) as w:
        step = w.getframerate() // 30
        levels = []
        while chunk := w.readframes(step):
            samples = struct.unpack(f"<{len(chunk) // 2}h", chunk)
            levels.append(math.sqrt(sum(v * v for v in samples) / len(samples)))
    peak = sorted(levels)[int(len(levels) * 0.95)] or 1
    return [round(min(1.0, v / peak), 2) for v in levels]
