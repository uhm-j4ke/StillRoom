"""Validate generated Office packages with independent parsers."""
import collections.abc
from pathlib import Path
import sys
from zipfile import ZipFile

from docx import Document
from pptx import Presentation

work = Path(sys.argv[1])
word = Document(work / "output.docx")
assert any(p.text == "Edited in Stillroom" for p in word.paragraphs)
assert len(word.tables) == 1
assert len(word.inline_shapes) == 1
assert any(r.target_ref == "https://example.com" for r in word.part.rels.values())
slides = Presentation(work / "output.pptx")
assert len(slides.slides) == 1
assert len(slides.slides[0].shapes) == 4
assert any(s.has_text_frame and "edited in Stillroom" in s.text for s in slides.slides[0].shapes)
assert slides.slides[0].notes_slide.notes_text_frame.text == "Editable speaker notes"
with ZipFile(work / "output.pptx") as archive:
    assert b"<p:fade/>" in archive.read("ppt/slides/slide1.xml")
print("Independent DOCX and PPTX parsers reopened the exports, including edits, assets, tables, and notes.")
