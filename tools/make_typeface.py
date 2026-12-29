"""Make a three.js typeface file from a bold font of this computer, for 3D text.

Use: .venv/bin/python tools/make_typeface.py
The output is not in git, because the font license belongs to the computer.
"""
import json
from pathlib import Path

from fontTools.pens.basePen import BasePen
from fontTools.ttLib import TTFont

OUT = Path(__file__).resolve().parent / "threejs-render" / "film" / "font.json"
FONTS = ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "C:/Windows/Fonts/arialbd.ttf",
         "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"]
CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,!?'-"


class Outline(BasePen):
    """Collect one glyph in the three.js order: the end point is before the control points."""

    def __init__(self, glyphs):
        super().__init__(glyphs)
        self.parts = []

    def add(self, key, *points):
        self.parts.append(key + " " + " ".join(f"{round(x)} {round(y)}" for x, y in points))

    def _moveTo(self, p):
        self.add("m", p)

    def _lineTo(self, p):
        self.add("l", p)

    def _qCurveToOne(self, c, p):
        self.add("q", p, c)

    def _curveToOne(self, c1, c2, p):
        self.add("b", p, c1, c2)


def main():
    path = next((f for f in FONTS if Path(f).exists()), None)
    if not path:
        raise SystemExit("No bold font found for 3D text.")
    font = TTFont(path)
    glyphs, names, scale = font.getGlyphSet(), font.getBestCmap(), font["head"].unitsPerEm
    out = {}
    for ch in CHARS:
        pen = Outline(glyphs)
        glyphs[names[ord(ch)]].draw(pen)
        out[ch] = {"ha": glyphs[names[ord(ch)]].width, "o": " ".join(pen.parts)}
    head = font["head"]
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(json.dumps({"glyphs": out, "resolution": scale, "underlineThickness": 50,
                               "boundingBox": {"xMin": head.xMin, "yMin": head.yMin, "xMax": head.xMax, "yMax": head.yMax}}),
                   encoding="utf-8")


if __name__ == "__main__":
    main()
