"""Draw the companion's original checklist glyph. Requires Pillow 13.0.0.

Usage from the repository root:
    python tools/draw-icons.py extension/icons
"""
import argparse
from pathlib import Path

from PIL import Image, ImageDraw


def draw_icons(output: Path) -> None:
    output.mkdir(parents=True, exist_ok=True)
    image = Image.new("RGBA", (512, 512))
    pen = ImageDraw.Draw(image)
    pen.rounded_rectangle((14, 14, 498, 498), radius=112, fill="#0b263c")
    pen.rounded_rectangle((87, 102, 426, 414), radius=57, fill="#144a61")
    for row in (173, 258, 343):
        pen.line(
            [(117, row), (137, row + 18), (178, row - 21)],
            fill="#61e9bc",
            width=20,
            joint="curve",
        )
        pen.rounded_rectangle(
            (212, row - 10, 386, row + 10), radius=10, fill="#e0f7fa"
        )
    for size in (16, 32, 48, 128):
        if size == 128:
            # Store icon artwork is 96 px, centered with a 16 px clear margin.
            art = image.crop(image.getbbox()).resize((96, 96), Image.Resampling.LANCZOS)
            rendered = Image.new("RGBA", (128, 128))
            rendered.paste(art, (16, 16))
        else:
            rendered = image.resize((size, size), Image.Resampling.LANCZOS)
        rendered.save(output / f"icon{size}.png")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("output", type=Path)
    draw_icons(parser.parse_args().output)
