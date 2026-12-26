"""Put the REFERENCES entries in an IEEE-style two-column section.

The heading stays in a single-column section; the entries that follow are a
continuous two-column section.  The section properties are cloned from the
body section so the page size, margins and header/footer references are kept.
"""
from __future__ import annotations

import copy
import re
import shutil
from pathlib import Path

import docx
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt

BASE = Path(__file__).resolve().parent
DOCX = BASE / "Project_Report.docx"
BACKUP = BASE / "Project_Report_before_twocol.docx"


def clone_section(body_sect, *, keep_page_start: bool, columns: int,
                  start_type: str | None) -> OxmlElement:
    sect = copy.deepcopy(body_sect)
    if not keep_page_start:
        pg = sect.find(qn("w:pgNumType"))
        if pg is not None:
            sect.remove(pg)

    cols = sect.find(qn("w:cols"))
    if cols is None:
        cols = OxmlElement("w:cols")
        sect.append(cols)
    cols.set(qn("w:num"), str(columns))
    cols.set(qn("w:space"), "360")
    if columns == 2:
        cols.set(qn("w:equalWidth"), "1")

    if start_type is not None:
        typ = sect.find(qn("w:type"))
        if typ is None:
            typ = OxmlElement("w:type")
            sect.insert(0, typ)
        typ.set(qn("w:val"), start_type)
    return sect


def put_sect(paragraph, sect: OxmlElement) -> None:
    ppr = paragraph._p.get_or_add_pPr()
    old = ppr.find(qn("w:sectPr"))
    if old is not None:
        ppr.remove(old)
    ppr.append(sect)


def main() -> None:
    if not BACKUP.exists():
        shutil.copy2(DOCX, BACKUP)
        print("backup:", BACKUP.name)

    doc = docx.Document(str(DOCX))
    body = doc.element.body
    body_sect = body.find(qn("w:sectPr"))

    ps = doc.paragraphs
    heading = next(p for p in ps
                   if p.style is not None and p.style.name == "Heading 1"
                   and p.text.strip() == "REFERENCES")
    last_ref = max((p for p in ps if re.match(r"^\[\d+\]", p.text.strip())),
                   key=lambda p: ps.index(p))

    # Section A ends with the heading: body pages keep their page-1 start.
    put_sect(heading, clone_section(body_sect, keep_page_start=True,
                                    columns=1, start_type=None))

    # Section B is the two-column reference list, continuing the numbering.
    put_sect(last_ref, clone_section(body_sect, keep_page_start=False,
                                     columns=2, start_type="continuous"))

    # Section C (papers presented onward) is single column again and continues
    # the page numbering.  The next Heading 1 supplies its own page break.
    pg = body_sect.find(qn("w:pgNumType"))
    if pg is not None:
        body_sect.remove(pg)
    cols = body_sect.find(qn("w:cols"))
    if cols is None:
        cols = OxmlElement("w:cols")
        body_sect.append(cols)
    cols.set(qn("w:num"), "1")
    cols.set(qn("w:space"), "720")
    typ = body_sect.find(qn("w:type"))
    if typ is None:
        typ = OxmlElement("w:type")
        body_sect.insert(0, typ)
    typ.set(qn("w:val"), "continuous")

    # Narrow the hanging indent for the two-column measure.
    for p in ps:
        if re.match(r"^\[\d+\]", p.text.strip()):
            pf = p.paragraph_format
            pf.left_indent = Inches(0.25)
            pf.first_line_indent = Inches(-0.25)
            pf.line_spacing = 1.0
            pf.space_before = Pt(0)
            pf.space_after = Pt(3)
            for run in p.runs:
                run.font.size = Pt(10)

    doc.save(str(DOCX))
    print("saved:", DOCX)


if __name__ == "__main__":
    main()
