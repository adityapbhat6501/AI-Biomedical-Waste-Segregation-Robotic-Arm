"""Insert the three new photographs and set the reference list to IEEE layout.

Run from the report directory.  The script edits Project_Report.docx in place
after writing a backup, renumbers every figure caption and in-text Fig. N
reference, and reformats the reference list (left aligned, single spaced,
0.5 inch hanging indent) as IEEE style.
"""
from __future__ import annotations

import copy
import re
import shutil
from pathlib import Path

import docx
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt
from docx.table import Table
from docx.text.paragraph import Paragraph

BASE = Path(__file__).resolve().parent
DOCX = BASE / "Project_Report.docx"
BACKUP = BASE / "Project_Report_before_ieee_images.docx"

# old figure number -> new figure number after inserting three figures at
# positions 2 (Chapter 3), 3 (Chapter 5) and 12 (Chapter 8).
REMAP = {
    1: 1,
    2: 4, 3: 5, 4: 6, 5: 7, 6: 8, 7: 9, 8: 10, 9: 11,
    10: 13, 11: 14, 12: 15, 13: 16, 14: 17, 15: 18, 16: 19,
    17: 20, 18: 21, 19: 22, 20: 23, 21: 24, 22: 25, 23: 26,
    24: 27, 25: 28, 26: 29, 27: 30,
}

FIG_RE = re.compile(r"\bFig\.\s*(\d+)")
FIGS_RANGE_RE = re.compile(r"\bFigs\.\s*(\d+)\s*([\u2013-])\s*(\d+)")
FIGS_AND_RE = re.compile(r"\bFigs\.\s*(\d+)\s+and\s+(\d+)")


def remap_text(text: str) -> str:
    text = FIGS_RANGE_RE.sub(
        lambda m: f"Figs. {REMAP[int(m.group(1))]}{m.group(2)}{REMAP[int(m.group(3))]}",
        text,
    )
    text = FIGS_AND_RE.sub(
        lambda m: f"Figs. {REMAP[int(m.group(1))]} and {REMAP[int(m.group(2))]}",
        text,
    )
    return FIG_RE.sub(lambda m: f"Fig. {REMAP[int(m.group(1))]}", text)


def is_caption(p: Paragraph) -> bool:
    return p.style is not None and p.style.name == "FigCaption"


def remap_paragraph(p: Paragraph) -> None:
    """Replace Fig. N in every text run, keeping run formatting."""
    for run in p.runs:
        if run.text and "Fig" in run.text:
            new = remap_text(run.text)
            if new != run.text:
                run.text = new
    # Captions can contain the number in a field result; those are handled by
    # the sequential renumbering pass, so skip them here.
    if is_caption(p):
        return


def set_caption_number(p: Paragraph, number: int) -> None:
    """Set the cached result of the caption's SEQ Figure field."""
    # Simple field (used by the captions inside the photographs table).
    for fld in p._p.iter(qn("w:fldSimple")):
        instr = fld.get(qn("w:instr")) or ""
        if "SEQ Figure" in instr:
            ts = fld.findall(".//" + qn("w:t"))
            if ts:
                ts[0].text = str(number)
            else:
                r = OxmlElement("w:r")
                t = OxmlElement("w:t")
                t.text = str(number)
                r.append(t)
                fld.append(r)

    # Complex field (begin / instrText / separate / result / end).
    state = None
    for r in p._p.findall(qn("w:r")):
        fc = r.find(qn("w:fldChar"))
        if fc is not None:
            kind = fc.get(qn("w:fldCharType"))
            if kind == "separate":
                state = "result"
            elif kind == "end":
                state = None
            continue
        if state == "result":
            ts = r.findall(qn("w:t"))
            if ts:
                ts[0].text = str(number)
            else:
                t = OxmlElement("w:t")
                t.text = str(number)
                r.append(t)


def make_caption(template: Paragraph, number: int, text: str) -> OxmlElement:
    new = copy.deepcopy(template._p)
    for tag in ("w:bookmarkStart", "w:bookmarkEnd"):
        for el in new.findall(qn(tag)):
            new.remove(el)
    cap = Paragraph(new, template._parent)
    set_caption_number(cap, number)
    # The last text run holds ": <caption>".
    for r in reversed(cap.runs):
        if r.text.startswith(":"):
            r.text = ": " + text
            break
    return new


def insert_figure(anchor: Paragraph, image: Path, width_in: float,
                  number: int, caption: str, template: Paragraph) -> None:
    p = anchor._parent.add_paragraph()
    p.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.keep_with_next = True
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(2)
    p.add_run().add_picture(str(image), width=Inches(width_in))

    cap_xml = make_caption(template, number, caption)
    anchor._p.addnext(p._p)
    p._p.addnext(cap_xml)


def append_sentence(p: Paragraph, sentence: str) -> None:
    run = p.add_run(" " + sentence)
    # Inherit the surrounding run formatting explicitly where it is set.
    if p.runs[:-1]:
        src = p.runs[-2]
        run.bold = src.bold
        run.italic = src.italic
        run.font.size = src.font.size
        run.font.name = src.font.name


def format_references(refs: list[Paragraph]) -> None:
    for p in refs:
        pf = p.paragraph_format
        pf.alignment = WD_ALIGN_PARAGRAPH.LEFT
        pf.left_indent = Inches(0.5)
        pf.first_line_indent = Inches(-0.5)
        pf.line_spacing = 1.0
        pf.space_before = Pt(0)
        pf.space_after = Pt(4)
        for run in p.runs:
            run.font.size = Pt(10)


def main() -> None:
    if not BACKUP.exists():
        shutil.copy2(DOCX, BACKUP)
        print("backup:", BACKUP.name)

    doc = docx.Document(str(DOCX))
    ps = doc.paragraphs

    # Anchors in the original document (indices verified before editing).
    anchor_ch3 = ps[165]      # first paragraph of Chapter 3
    anchor_ch5 = ps[192]      # end of section 5.1
    anchor_ch8 = ps[283]      # end of section 8.5
    caption_template = ps[202]  # a normal body caption with a SEQ field

    # 1. Renumber the existing in-text figure references.
    for p in ps:
        if p.style is not None and p.style.name == "table of figures":
            continue
        if is_caption(p):
            continue
        remap_paragraph(p)
    for table in doc.tables:
        for row in table.rows:
            for cell in row.cells:
                for p in cell.paragraphs:
                    if is_caption(p):
                        continue
                    remap_paragraph(p)

    # 2. Cite the new figures in the surrounding text.
    append_sentence(anchor_ch3,
                    "The three versions of the arm built during the project are "
                    "shown in Fig. 2.")
    append_sentence(anchor_ch5,
                    "The CAD model of the complete assembly is shown in Fig. 3.")
    append_sentence(anchor_ch8,
                    "The camera and gripper assembly is shown in Fig. 12.")

    # 3. Insert the photographs and their captions.
    insert_figure(
        anchor_ch3,
        BASE.parent / "images" / "all_three.jpeg",
        4.2,
        2,
        "Three versions of the arm: the initial servo-only build (left), the "
        "hybrid stepper-servo build (centre) and the compact later build (right).",
        caption_template,
    )
    insert_figure(
        anchor_ch5,
        BASE.parent / "images" / "3D_model.jpeg",
        4.2,
        3,
        "CAD model of the arm assembly developed in Autodesk Fusion 360.",
        caption_template,
    )
    insert_figure(
        anchor_ch8,
        BASE.parent / "images" / "camera_one.jpeg",
        4.0,
        12,
        "Camera and gripper assembly used for the vision-guided pick sequence.",
        caption_template,
    )

    # 4. Renumber every caption in document order (body and table cells).
    n = 0
    for p_el in doc.element.body.iter(qn("w:p")):
        p = Paragraph(p_el, doc)
        if is_caption(p):
            n += 1
            set_caption_number(p, n)
    print("captions numbered:", n)
    if n != 30:
        raise SystemExit(f"expected 30 captions, found {n}")

    # 5. IEEE layout for the reference list only.
    refs = []
    in_refs = False
    for p in doc.paragraphs:
        if p.style is not None and p.style.name == "Heading 1":
            in_refs = p.text.strip() == "REFERENCES"
            continue
        if in_refs and re.match(r"^\[\d+\]", p.text.strip()):
            refs.append(p)
    print("references formatted:", len(refs))
    if len(refs) != 25:
        raise SystemExit(f"expected 25 references, found {len(refs)}")
    format_references(refs)

    doc.save(str(DOCX))
    print("saved:", DOCX)


if __name__ == "__main__":
    main()
