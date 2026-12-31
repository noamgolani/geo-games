import base64
import re
import subprocess
from io import BytesIO
from itertools import groupby
from pathlib import Path

import uharfbuzz as hb
from bidi import get_display
from fontTools.pens.svgPathPen import SVGPathPen
from fontTools.pens.transformPen import TransformPen
from fontTools.ttLib import TTFont
from PIL import Image

WIDTH, HEIGHT, SIDE = 412, 839, 16
TOKENS = dict(
    re.findall(r"--([\w-]+): (#\w{6});", Path("src/lib/tokens.css").read_text())
)
SHEET, PAPER, INK = TOKENS["sheet"], TOKENS["paper"], TOKENS["ink"]
MUTED, DANGER, LINE = TOKENS["ink-muted"], TOKENS["danger"], TOKENS["street-unnamed"]
AWAKE = TOKENS["awake"]
PACKAGE = "node_modules/@fontsource/{0}/files/{0}-hebrew-{1}-normal.woff2"
OWN = "src/lib/fonts/{0}-latin-{1}.woff2"


def load(path):
    font = TTFont(path)
    known, head, hhea = set(font.getBestCmap()), font["head"], font["hhea"]
    font.flavor = None
    plain = BytesIO()
    font.save(plain)
    face = hb.Font(hb.Face(plain.getvalue()))
    return face, head.unitsPerEm, known, hhea.ascent, -hhea.descent


def family(hebrew, latin, weight):
    return [load(OWN.format(latin, weight)), load(PACKAGE.format(hebrew, weight))]


SERIF = family("frank-ruhl-libre", "frank-ruhl-libre", 500)
SANS = family("ibm-plex-sans-hebrew", "rehov-sans", 400)
BOLD = family("ibm-plex-sans-hebrew", "rehov-sans", 600)
TITLE, HEADING, FIGURE = (SERIF, 19, 23), (SERIF, 24, 29), (SERIF, 28, 29)
BODY, STATUS, UNIT = (SANS, 15, 24), (SANS, 14, 20), (SANS, 13, 17)
BUTTON, STRONG, FIELD, CREDIT = (
    (BOLD, 14, 14),
    (BOLD, 15, 21),
    (SANS, 18, 22),
    (SANS, 12, 17),
)


def shaped(text, fonts, size):
    x, out = 0, []
    for index, letters in groupby(
        text,
        lambda c: next((i for i, font in enumerate(fonts) if ord(c) in font[2]), 0),
    ):
        face, units = fonts[index][:2]
        buffer = hb.Buffer()
        buffer.add_str("".join(letters))
        buffer.direction, buffer.script = "ltr", "Latn"
        hb.shape(face, buffer, {"tnum": True, "kern": index == 0})
        for glyph, place in zip(
            buffer.glyph_infos, buffer.glyph_positions, strict=True
        ):
            if glyph.codepoint == 0:
                raise ValueError(f"No letter for {text}")
            out.append((face, glyph.codepoint, x, size / units))
            x += place.x_advance * size / units
    return out, x


def width(text, style):
    return shaped(text, style[0], style[1])[1]


class Screen:
    def __init__(self, rtl=True):
        self.rtl, self.parts = rtl, []

    def rect(self, start, y, wide, high, fill="none", stroke=None, thick=1.5, radius=0):
        x = WIDTH - start - wide if self.rtl else start
        inset = thick / 2 if stroke else 0
        self.parts.append(
            f'<rect x="{x + inset:.2f}" y="{y + inset:.2f}" width="{wide - 2 * inset:.2f}" '
            f'height="{high - 2 * inset:.2f}" rx="{radius}" fill="{fill}"'
            + (f' stroke="{stroke}" stroke-width="{thick}"/>' if stroke else "/>")
        )

    def icon(self, start, y, path, size=20, color=INK, mirror=True, thick=1.6):
        x = WIDTH - start - size if self.rtl else start
        scale = size / 24
        flip = f"translate({x + size} {y}) scale({-scale} {scale})"
        plain = f"translate({x} {y}) scale({scale})"
        self.parts.append(
            f'<path transform="{flip if self.rtl and mirror else plain}" d="{path}" fill="none" '
            f'stroke="{color}" stroke-width="{thick}" stroke-linecap="round"/>'
        )

    def text(self, start, y, words, style, color=INK, align="start", underline=False):
        fonts, size, line = style
        glyphs, wide = shaped(
            get_display(words, base_dir="R" if self.rtl else "L"), fonts, size
        )
        ascent, descent = (fonts[0][i] * size / fonts[0][1] for i in (3, 4))
        base = y + (line - ascent - descent) / 2 + ascent
        shift = {"start": 0, "end": wide, "center": wide / 2}[align]
        x = WIDTH - start - wide + shift if self.rtl else start - shift
        pen = SVGPathPen(None, ntos=lambda value: f"{value:.2f}")
        for face, glyph, at, scale in glyphs:
            face.draw_glyph_with_pen(
                glyph, TransformPen(pen, (scale, 0, 0, -scale, x + at, base))
            )
        self.parts.append(f'<path d="{pen.getCommands()}" fill="{color}"/>')
        if underline:
            self.parts.append(
                f'<rect x="{x:.2f}" y="{base + 4:.2f}" width="{wide:.2f}" height="1" fill="{color}"/>'
            )
        return wide

    def lines(self, words, style, room):
        out = [""]
        for word in words.split(" "):
            longer = f"{out[-1]} {word}".strip()
            if width(longer, style) <= room:
                out[-1] = longer
            else:
                out.append(word)
        return out

    def button(self, start, y, wide, words, kind=""):
        fill, color = {"primary": (INK, SHEET), "danger": (DANGER, SHEET)}.get(
            kind, (SHEET, INK)
        )
        self.rect(
            start, y, wide, 48, fill, DANGER if kind == "danger" else INK, radius=2
        )
        self.text(start + wide / 2, y + 17, words, BUTTON, color, "center")


class Sheet(Screen):
    def __init__(self, rtl=True, pad=0):
        super().__init__(rtl)
        self.y = pad

    def top(self, title, close):
        self.text(SIDE, 21.5, title, HEADING)
        self.text(WIDTH - SIDE, 29, close, BUTTON, align="end", underline=True)
        self.y = 64

    def heading(self, words):
        self.text(SIDE, self.y, words, HEADING)
        self.y += 37

    def para(self, words, after=16, color=INK, style=BODY):
        for line in self.lines(words, style, WIDTH - 2 * SIDE):
            self.text(SIDE, self.y, line, style, color)
            self.y += style[2]
        self.y += after

    def field(self, label, value, note="", wrong=False, focus=False):
        self.text(SIDE, self.y, label, STRONG)
        self.y += 25
        edge = DANGER if wrong else INK
        thick = 2 if wrong or focus else 1.5
        self.rect(SIDE, self.y, WIDTH - 2 * SIDE, 52, SHEET, edge, thick, 2)
        wide = self.text(SIDE + 16, self.y + 15, value, FIELD) if value else 0
        if focus:
            self.rect(SIDE + 17 + wide, self.y + 14, 1.5, 24, INK)
        self.y += 56
        if note:
            style = (BOLD, 14, 20) if wrong else STATUS
            self.text(SIDE, self.y, note, style, DANGER if wrong else MUTED)
            self.y += 20
        self.y += 12

    def details(self, title, body=(), opened=False):
        arrow = "M6 9L12 15L18 9" if opened else "M9 6L15 12L9 18"
        self.icon(SIDE - 3, self.y + 16, arrow, 16, thick=2.4)
        self.text(SIDE + 20, self.y + 17, title, BUTTON, underline=True)
        self.y += 48
        if opened:
            for part in body:
                self.para(part, 10)
            self.y += 6

    def buttons(self, *rows):
        for row in rows:
            wide = (WIDTH - 2 * SIDE - 8 * (len(row) - 1)) / len(row)
            for index, (words, kind) in enumerate(row):
                self.button(SIDE + index * (wide + 8), self.y, wide, words, kind)
            self.y += 56
        self.y -= 8

    def link(self, words):
        self.text(WIDTH / 2, self.y + 17, words, BUTTON, align="center", underline=True)
        self.y += 48


def save(name, body, high=HEIGHT):
    target = f"mockups/boards/{name}.png"
    svg = (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{2 * WIDTH}" height="{2 * high}" '
        f'viewBox="0 0 {WIDTH} {high}">{body}</svg>'
    )
    drawn = subprocess.run(
        ["rsvg-convert"], input=svg.encode(), check=True, capture_output=True
    )
    with Image.open(BytesIO(drawn.stdout)) as image:
        image.convert("RGB").quantize(128, dither=Image.Dither.NONE).save(
            target, optimize=True
        )


def picture(path):
    data = base64.b64encode(Path(path).read_bytes()).decode()
    return f'<image width="{WIDTH}" height="{HEIGHT}" href="data:image/png;base64,{data}"/>'


def over(name, game, sheet, scrolled=0, pinned=None, bottom=24):
    high = min(sheet.y + bottom, HEIGHT - 38)
    top = HEIGHT - high
    parts = "".join(sheet.parts)
    kept = (
        f'<rect width="{WIDTH}" height="{pinned.y}" fill="{SHEET}"/>{"".join(pinned.parts)}'
        if pinned
        else ""
    )
    save(
        name,
        f'<defs><clipPath id="sheet"><rect width="{WIDTH}" height="{high}"/></clipPath></defs>'
        f'{game}<rect width="{WIDTH}" height="{HEIGHT}" fill="{PAPER}" fill-opacity=".78"/>'
        f'<g transform="translate(0 {top})"><rect width="{WIDTH}" height="{high}" fill="{SHEET}"/>'
        f'<g clip-path="url(#sheet)"><g transform="translate(0 {-scrolled})">{parts}</g></g>'
        f'{kept}<rect width="{WIDTH}" height="1.5" fill="{INK}"/></g>',
    )
