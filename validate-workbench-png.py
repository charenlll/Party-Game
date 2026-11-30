"""Decode and check workbench PNGs before they enter a published revision."""
import io
import sys

try:
    from PIL import Image
except ImportError:
    sys.exit(2)

try:
    data = sys.stdin.buffer.read()
    with Image.open(io.BytesIO(data), formats=["PNG"]) as image:
        image.verify()
    with Image.open(io.BytesIO(data), formats=["PNG"]) as image:
        alpha = image.convert("RGBA").getchannel("A")
    cell = int(sys.argv[1])
    if not alpha.getbbox():
        sys.exit(1)
    if cell:
        width, height = alpha.size
        if width % cell or height % cell:
            sys.exit(1)
        for y in range(0, height, cell):
            for x in range(0, width, cell):
                frame = alpha.crop((x, y, x + cell, y + cell))
                if not frame.getbbox() or frame.getextrema()[0] != 0:
                    sys.exit(1)
except (OSError, ValueError):
    sys.exit(1)
