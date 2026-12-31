import sys

from PIL import Image

with Image.open(sys.argv[1]) as picture:
    flat = picture.convert("RGB").quantize(128, kmeans=2, dither=Image.Dither.NONE)
flat.save(sys.argv[1], optimize=True)
