import sys

from fontTools.ttLib import TTFont

path = sys.argv[1]
font = TTFont(path, recalcBBoxes=False, recalcTimestamp=False)
names = font["name"]
for record in names.names:
    text = record.toUnicode()
    record.string = text.replace("IBM Plex Sans Hebrew", "Rehov Sans").replace(
        "IBMPlexSansHebrew", "RehovSans"
    )
names.setName("A modified subset of IBM Plex Sans Hebrew.", 10, 3, 1, 0x409)
font.save(path)
