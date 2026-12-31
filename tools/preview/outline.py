import json
import sys
from io import BytesIO
from itertools import groupby

import uharfbuzz as hb
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont


def load(path):
    font = TTFont(path)
    known = set(font.getBestCmap())
    font.flavor = None
    plain = BytesIO()
    font.save(plain)
    return hb.Font(hb.Face(plain.getvalue())), font["head"].unitsPerEm, known


def outline(text, size, baseline, fonts):
    right = 0
    pen = SVGPathPen(None, ntos=lambda value: f"{value:.1f}")
    for font, letters in groupby(
        text, lambda letter: next(i for i, (*_, known) in enumerate(fonts) if ord(letter) in known)
    ):
        shaped, units, _ = fonts[font]
        scale = size / units
        buffer = hb.Buffer()
        buffer.add_str("".join(letters))
        buffer.guess_segment_properties()
        hb.shape(shaped, buffer)
        glyphs = list(zip(buffer.glyph_infos, buffer.glyph_positions, strict=True))
        right -= sum(place.x_advance for _, place in glyphs) * scale
        x = right
        for glyph, place in glyphs:
            at = (scale, 0, 0, -scale, x + place.x_offset * scale, baseline)
            shaped.draw_glyph_with_pen(glyph.codepoint, TransformPen(pen, at))
            x += place.x_advance * scale
    return {"path": pen.getCommands(), "width": -right}


fonts = [load(path) for path in sys.argv[2:]]
print(json.dumps([outline(*line, fonts) for line in json.loads(sys.argv[1])]))
