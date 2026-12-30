---
name: make-video
description: Make a short vertical video from one prompt, with spoken words at the top, moving 3D objects and a presenter. Use when the user asks to make, create or render a video, reel or short, or to change one. Steps are facts, script, check, frame sheet, approval, render, checks.
---

# Make a video

Read `AGENTS.md` first. Its rules apply. Write all text in Simplified Technical English.

The result is a vertical video, 1080x1920. You write one script file. There are two layouts:

- `story`: the words at the top, one 3D object in the center, and a presenter at the bottom. It moves a lot.
- `board`: flat motion graphics on a dark board, and the words at the bottom. It is calm. Use it for numbers, lists,
  business stories and Substack posts. Put `"layout": "board"` in the script.

The tools make the voice, the times, the pictures and the music on this computer. The video has drawings, not real footage. Tell the user before you start.

## 0. Set up (one time on each computer)

The computer needs Python 3, Node.js, ffmpeg and Google Chrome.

```
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
(cd tools/threejs-render && npm ci)
```

On Windows, use `.venv\Scripts\python` in place of `.venv/bin/python`.
The standard voice is Kokoro. It runs on this computer. It needs Python 3.10 or later:

```
python3.11 -m venv .venv/kokoro
.venv/kokoro/bin/pip install kokoro-onnx soundfile faster-whisper
```

Put `kokoro-v1.0.onnx` and `voices-v1.0.bin` in `~/.cache/kokoro-onnx`.
Get them from https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0.
If Chrome is not in its usual place, put its path in `CHROME_PATH`.

## 1. Get the subject

Get the subject from the prompt. If there is none, ask one question.

For a Substack post, list the posts and read one:

```
.venv/bin/python tools/substack.py https://<publication>
.venv/bin/python tools/substack.py https://<publication>/p/<post>
```

Use only a free post. The post gives the idea. Do not copy its words. Name the publication when you use its opinion.

This skill makes a draft. Do not upload, schedule or post it. Do not add a call to action. Tell the user that it is a draft.

## 2. Get the facts

Find the facts before you write. Write each fact and its source in `research/<subject>-facts.md`.
Use the first source: the official page, the paper or the code. Do not use a fact with no source.
Do not copy the words of a different video.
Check each fact of a newsletter at its first source. If there is no first source, do not use it, or say whose opinion it is.

## 3. Write the script

Write `content/scripts/<id>.json`. Copy the form of `content/scripts/story-example-001.json`.
Do not write times. The tool measures them from the voice.

```json
{
  "about": "One sentence. Who the video is for.",
  "label": "story master",
  "voice": "am_michael",
  "sources": ["research/<subject>-facts.md", "https://..."],
  "shots": [
    {"object": "chart", "change": "rise", "pose": "left",
     "data": {"title": "Score", "bars": [["Tool A", 98, "98%"], ["Tool B", 85, "85%"]]},
     "lines": ["Tool A got the *highest score."]}
  ]
}
```

### How to write the story

1. **Hook**, shot 1. Say the surprise. 12 words maximum. The object must show it with no sound.
2. **What it is.** One line.
3. **Proof.** A number, a comparison or a test.
4. **How it works.** 3 to 5 shots. Show one step in each shot.
5. **The turn.** A limit, a risk or a result that the viewer does not expect.
6. **What the viewer can use.** One idea. Then stop.

- Use one idea in each line, and 14 words maximum.
- Change the object each 2 to 4 seconds. Do not use the same object in two shots that touch.
- 60 seconds is about 175 words and 20 shots.
- The object must show what the line says. Do not use an object as decoration.

### Lines

- Put `*` before the one word that matters. The video puts a box on it.
- A line can be text, or `{"text": "102 of 104", "say": "one hundred and two of one hundred and four", "pose": "up"}`.
- Use `say` for a number, a short form or a name that the voice can say incorrectly.

### Objects of the story layout

| object | data | use it for |
|---|---|---|
| `terminal` | `title`, `lines` (a line with `>` is typed) | a tool that works |
| `browser` | `url`, `heading`, `rows`, `button` | a page, a product |
| `code` | `title`, `lines`, `marks: [{line, text}]` | a file, a fault |
| `chat` | `title`, `messages: [{from: "me" or "them", text}]` | a talk, a question |
| `chart` | `title`, `bars: [[name, value, label]]`, `max` | 3 to 8 values |
| `versus` | `left` and `right`: `{name, value, label}` | two values |
| `number` | `value`, `prefix`, `suffix`, `label`, `from` | one large number |
| `grid` | `total`, `done`, `label` | "102 of 104" |
| `cards` | `items: [{text, note}]` | a ranked list |
| `checklist` | `title`, `items` | steps |
| `map` | `center`, `nodes` (3 to 6) | parts that work together |
| `quote` | `text`, `source` | exact words with a source |
| `word` | `text` (1 to 3 short words) | one strong idea |

- `accent` sets the main color: `red`, `blue`, `green`, `gold`, `orange`, `purple`.
- A row can wait for a spoken word: `{"text": "Sources", "on": "sources"}`. The word must be in the lines of that shot.
  `number`, and each side of `versus`, can also have `on`. A value must not show before the voice says it.
  Do not use the last word of a shot. The object leaves before the viewer can read the row.
- `change` is how the object comes: `stream`, `shatter`, `flip`, `rise` or `none`. Use `shatter` one or two times only. `streak` sets the color of a `stream`.
- `pose` is a name from `POSES` in `tools/threejs-render/copy.html`. With no pose, the presenter still moves at each line.

The camera moves by itself. It goes to each row when the row comes, and the object never holds still.
So keep each row short: a long row makes a small zoom. Check on the sheet that no named text is cut.

If no object fits, write one in `tools/threejs-render/scenes/<id>.js`:
`export const objects = {};` and then `objects.<name> = (data) => (font) => ({ group, update(local, length, t) {} })`.
Compute each value from the time. Do not use `Math.random` or a clock. If two videos need it, move it to `scenes/objects.js`.

### Objects of the board layout

Copy the form of `content/scripts/tractordata-001.json`. `hud` holds two short texts for the top. There is no `pose`.

| object | data | use it for |
|---|---|---|
| `counter` | `value`, `from`, `prefix`, `suffix`, `label` | one large number |
| `title` | `lines: [{text, accent, strike}]` | a strong idea, or an old idea that you strike out |
| `table` | `title`, `note`, `rows: [{name, value, accent}]` | the facts of one thing |
| `quote` | `text`, `by` | exact words with a source |
| `path` | `nodes: [{text, note, accent}]` (2 to 4) | steps, cause and effect |
| `dots` | `stages: [{value, note, accent}]`, values that grow | growth. It draws one dot for each thing, 20,000 maximum |
| `cards` | `items: [{text, note}]` (2 to 4) | a list |
| `search` | `query`, `results: [{text, note}]`, `verdict: {text, accent}` | a test, a search |
| `bars` | `bars: [{name, value, label, accent}]` (2 to 4), `max` | values side by side |
| `matrix` | `cols`, `rows` (2 names each), `cells: [{value, note, accent}]` (4) | a 2 x 2 choice |
| `tollbooth` (3D) | `you`, `gate`, `pass`: `{text, on}` | a rule or a test that a person must pass. The arm opens on the word of `pass` |

- Each object can have `tag` (a small title), `accent` and `source` (a line below the object). Give `source` for each number and quote.
- `on` works as in the story layout. Each part with `on` also gets a short sound.
- `change` has the same names. `shatter` adds a flash and a low sound. Use it two or three times only.
- For a new object, add `objects.<name>` to `tools/threejs-render/scenes/board.js`.
  A 3D object goes in `scenes/board3d.js`. Use one or two 3D objects in a video, at the key moments.

## 4. Check the script and the frames

```
.venv/bin/python tools/script_check.py content/scripts/<id>.json
.venv/bin/python tools/timed_film.py content/scripts/<id>.json --stills
```

The second command makes the beat map: `work/<date>/<id> - sheet.png`. It has one frame of each shot, with its time and its words.
Look at it yourself.
Correct each of these before you show it:

- An object is empty, cut off or behind the words.
- Text is too small to read on a phone.
- The object does not show what the line says.

For one moment, give the seconds: `--stills 2,10.5,25`.

## 5. Get the approval

Show the user the script and the beat map. Ask for approval. Stop here until the user approves.
If the user asks for a change, make it and show the sheet again.

## 6. Make the video

```
.venv/bin/python tools/timed_film.py content/scripts/<id>.json
```

The result is `renders/<date>/<id> - <label>.mp4`. The render needs Google Chrome.

## 7. Check and report

```
.venv/bin/python tools/grade.py "renders/<date>/<id> - <label>.mp4" --grade <the grade the user picked>
```

Look at frames from the video, also in the middle of a change. Report the measured grade. Do not relabel it.

Tell the user the file path, the length, the grade and that it is a draft.
You cannot hear the voice. Ask the user to play the video and to listen for names and numbers.
