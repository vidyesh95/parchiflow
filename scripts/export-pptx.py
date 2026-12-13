#!/usr/bin/env python3
# /// script
# requires-python = ">=3.10"
# dependencies = ["python-pptx", "pymupdf"]
# ///
"""Convert docs/ParchiFlow-Deck.pdf into docs/ParchiFlow-Deck.pptx.

Each PDF page (1280x720 px slide) becomes one full-bleed 16:9 slide holding a
rendered PNG. Clickable PDF links become transparent hyperlink shapes, and the
page text goes into the speaker notes so it stays searchable.

Usage:
  uv run --with python-pptx --with pymupdf scripts/export-pptx.py [in.pdf] [out.pptx]
"""

import io
import sys
from pathlib import Path

import pymupdf
from pptx import Presentation
from pptx.util import Emu, Inches

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_IN = ROOT / "docs" / "ParchiFlow-Deck.pdf"
DEFAULT_OUT = ROOT / "docs" / "ParchiFlow-Deck.pptx"

ZOOM = 2.5
SLIDE_W = Inches(13.333)
SLIDE_H = Inches(7.5)


def main() -> int:
    src = Path(sys.argv[1]) if len(sys.argv) > 1 else DEFAULT_IN
    dst = Path(sys.argv[2]) if len(sys.argv) > 2 else DEFAULT_OUT

    if not src.is_file():
        print(f"PDF not found: {src}", file=sys.stderr)
        return 1

    prs = Presentation()
    prs.slide_width = SLIDE_W
    prs.slide_height = SLIDE_H
    blank = prs.slide_layouts[6]

    doc = pymupdf.open(src)
    for page in doc:
        slide = prs.slides.add_slide(blank)

        pix = page.get_pixmap(matrix=pymupdf.Matrix(ZOOM, ZOOM), alpha=False)
        slide.shapes.add_picture(
            io.BytesIO(pix.tobytes("png")), 0, 0, width=SLIDE_W, height=SLIDE_H
        )

        # PDF points -> slide EMU
        sx = SLIDE_W / page.rect.width
        sy = SLIDE_H / page.rect.height
        for link in page.get_links():
            uri = link.get("uri")
            if not uri:
                continue
            r = link["from"]
            shape = slide.shapes.add_shape(
                1,  # MSO_SHAPE.RECTANGLE
                Emu(int(r.x0 * sx)),
                Emu(int(r.y0 * sy)),
                Emu(int((r.x1 - r.x0) * sx)),
                Emu(int((r.y1 - r.y0) * sy)),
            )
            shape.fill.background()
            shape.line.fill.background()
            shape.shadow.inherit = False
            shape.click_action.hyperlink.address = uri

        slide.notes_slide.notes_text_frame.text = page.get_text().strip()

    dst.parent.mkdir(parents=True, exist_ok=True)
    prs.save(dst)
    print(f"Slides: {len(prs.slides)}")
    print(f"Wrote:  {dst}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
