"""Make a video in the story layout: words, 3D objects, presenter.

Use: .venv/bin/python tools/timed_film.py content/scripts/<id>.json
     .venv/bin/python tools/timed_film.py content/scripts/<id>.json --stills
     .venv/bin/python tools/timed_film.py content/scripts/<id>.json --stills 1.5,40,88
--stills makes one frame of each shot, or frames at those seconds, and puts them on one sheet.
A story script has "shots" and no times. The times come from the voice.
All work stays on this computer.
"""
import json
import shutil
import subprocess
import sys
from datetime import date
from pathlib import Path

from PIL import Image

from film_audio import KOKORO_PYTHON, ROOT, THREE, mouth_levels, score

WORKERS = 4


def sheet(folder, count, out):
    """Put the frames on one sheet, 6 in each row."""
    wide, high = 360, 640
    page = Image.new("RGB", (min(count, 6) * wide, -(-count // 6) * high))
    for i in range(count):
        with Image.open(folder / f"frame_{i:04}.png") as frame:
            page.paste(frame.convert("RGB").resize((wide, high)), (i % 6 * wide, i // 6 * high))
    page.save(out)
    print(out)


def main():
    source = Path(sys.argv[1])
    script, name, today = json.loads(source.read_text(encoding="utf-8")), source.stem, date.today().isoformat()
    work = ROOT / "work" / today
    work.mkdir(parents=True, exist_ok=True)
    (THREE / "film").mkdir(exist_ok=True)
    subprocess.run([sys.executable, str(ROOT / "tools" / "make_typeface.py")], check=True)
    voice, groups = work / f"{name}-voice.wav", work / f"{name}-groups.json"
    subprocess.run([str(KOKORO_PYTHON), str(ROOT / "tools" / "story_voice.py"), str(source), str(voice), str(groups)], check=True)
    data = json.loads(groups.read_text(encoding="utf-8"))
    (THREE / "film" / f"{name}.json").write_text(json.dumps({**data, "mouth": mouth_levels(voice), "own": (THREE / "scenes" / f"{name}.js").exists()}), encoding="utf-8")
    render = ["node", "render.mjs", "--page", f"copy.html?id={name}", "--workers", str(WORKERS)]
    if "--stills" in sys.argv:
        given = sys.argv[sys.argv.index("--stills") + 1:]
        if given:
            times = [float(s) for s in given[0].split(",")]
        else:
            starts = [s["start"] for s in data["shots"]] + [data["seconds"]]
            times = [a + (b - a) * 0.75 for a, b in zip(starts, starts[1:])]
        frames = ",".join(str(round(s * 30)) for s in times)
        subprocess.run([*render, "--list", frames, "--frames-dir", str(work / f"{name}-stills")], cwd=THREE, check=True)
        sheet(work / f"{name}-stills", len(times), work / f"{name} - sheet.png")
        return
    silent, music = work / f"{name}.mp4", work / f"{name}-score.wav"
    out = ROOT / "renders" / today / f"{name} - {script.get('label', 'story master')}.mp4"
    out.parent.mkdir(parents=True, exist_ok=True)
    # The music is made at the same time as the pictures.
    pictures = subprocess.Popen([*render, "--frames", str(round(data["seconds"] * 30)), "--out", str(silent), "--frames-dir", str(work / f"{name}-frames")], cwd=THREE)
    score(data["shots"], data["seconds"], music)
    if pictures.wait():
        raise SystemExit("The render failed.")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", str(silent), "-i", str(voice), "-i", str(music), "-filter_complex",
                    "[1:a]aresample=48000[v];[2:a]volume=0.55[m];[v][m]amix=inputs=2:duration=first:normalize=0,loudnorm=I=-14:TP=-1.5,aresample=48000[a]",
                    "-map", "0:v", "-map", "[a]", "-c:v", "copy", "-c:a", "aac", "-ac", "2", "-b:a", "192k", "-shortest", str(out)], check=True)
    # The video is done. Its single frames use a lot of disk space.
    shutil.rmtree(work / f"{name}-frames")
    print(out)


if __name__ == "__main__":
    main()
