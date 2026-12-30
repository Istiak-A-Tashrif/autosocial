# autosocial

Make a short vertical video from one script file. There are two layouts:

- **story**: the words at the top, a moving 3D object in the center, and a presenter at the bottom.
- **board**: flat motion graphics on a dark board, and the words at the bottom.

The result is an mp4, 1080x1920, 30 fps.

This is a local tool. The voice, the word times, the pictures and the music are made on your computer.
It needs no API key. The set up downloads the packages and the voice models.

## Set up

You need Python 3, Python 3.10 or later for the voice, Node.js, ffmpeg and Google Chrome.

```
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
(cd tools/threejs-render && npm ci)
python3.11 -m venv .venv/kokoro
.venv/kokoro/bin/pip install kokoro-onnx soundfile faster-whisper
```

Put `kokoro-v1.0.onnx` and `voices-v1.0.bin` in `~/.cache/kokoro-onnx`. Get them from the
[kokoro-onnx release](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0).
The first run also downloads the faster-whisper model. The tool is tested on macOS only.

## Make a video

With Claude Code, open this folder and type `/make-video <subject>`.

Without it, write `content/scripts/<id>.json` and run:

```
.venv/bin/python tools/script_check.py content/scripts/<id>.json           # check the script
.venv/bin/python tools/timed_film.py content/scripts/<id>.json --stills    # one frame of each shot
.venv/bin/python tools/timed_film.py content/scripts/<id>.json             # the video, in renders/<date>/
```

`--stills` makes the beat map: one frame of each shot, with its time and its words.
For a video from a Substack post, `tools/substack.py` lists the posts and reads a free one.
For the board layout, start with `content/scripts/tractordata-001.json`. For the story layout, start with `content/scripts/story-example-001.json`. It uses each of the 13 objects one time.
The script form is in [SKILL.md](.agents/skills/make-video/SKILL.md).

## How it works

| step | file |
|---|---|
| Speak each line, then measure the time of each word | `tools/story_voice.py`, `tools/align_words.py` |
| Draw each frame in headless Chrome, with three.js or HTML | `tools/threejs-render/` |
| Make the music, then join picture and sound | `tools/film_audio.py`, `tools/timed_film.py` |
| Measure how much the video moves | `tools/grade.py`, `config/grades.yaml` |

Git does not hold the videos. Make a backup of each video that you want to keep.

## Licence

The code in this repo has the [MIT licence](LICENSE). The packages, the voice models and the fonts have
their own licences. The fonts in `tools/threejs-render/fonts` are Space Grotesk, Inter and JetBrains Mono (SIL Open Font License).
