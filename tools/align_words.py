"""Find the time of each script word in a voice file, with a local speech-to-text model.

Use: .venv/kokoro/bin/python tools/align_words.py <voice.wav> <text.json> <out.json>
<text.json> holds the list of script words. The output holds one start time for each word.
"""
import difflib
import json
import re
import sys
from pathlib import Path

from faster_whisper import WhisperModel


def clean(word):
    return re.sub(r"[^a-z0-9]", "", word.lower())


def align(voice, script):
    """Return the start time of each word in the list script."""
    model = WhisperModel("small.en", compute_type="int8")
    segments, _ = model.transcribe(voice, word_timestamps=True, initial_prompt=" ".join(script))
    heard = [w for s in segments for w in s.words]
    starts = [None] * len(script)
    match = difflib.SequenceMatcher(None, [clean(w) for w in script], [clean(w.word) for w in heard], autojunk=False)
    for block in match.get_matching_blocks():
        for n in range(block.size):
            starts[block.a + n] = heard[block.b + n].start
    found = sum(s is not None for s in starts)
    # A word with no match gets a time between its neighbors.
    known = [(-1, 0.0)] + [(i, s) for i, s in enumerate(starts) if s is not None] + [(len(script), heard[-1].end)]
    for (i, a), (j, b) in zip(known, known[1:]):
        for n in range(i + 1, j):
            starts[n] = a + (b - a) * (n - i) / (j - i)
    print(f"word times: {found} of {len(script)} words measured")
    return [round(s, 3) for s in starts]


def main():
    voice, text, out = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
    out.write_text(json.dumps(align(voice, json.loads(text.read_text(encoding="utf-8")))), encoding="utf-8")


if __name__ == "__main__":
    main()
