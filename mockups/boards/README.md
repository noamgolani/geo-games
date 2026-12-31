# Boards mock-ups

Mock-up for NOA-185, not for merging. The PNG files are drawn at twice the size of a 412 px phone from the game's own colours and fonts, without a browser. All names and scores are made up.

Draw them again from the root of the repository (needs `uv` and `rsvg-convert`):

```
uv run --no-project --with fonttools==4.69.1 --with brotli==1.2.1 --with uharfbuzz==0.57.0 --with python-bidi==0.7.0 --with pillow==12.0.0 mockups/boards/draw.py
```
