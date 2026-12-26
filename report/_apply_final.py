"""Apply the final PRD to Project_Report.docx (circuit diagram, certificates,
Tables 9/12/13/19/21/22, reworded paragraphs, figure renumbering).

Base: Project_Report_before_final.docx (the file as received).
Output: Project_Report.docx
"""
import copy
import re
from pathlib import Path

from docx import Document
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt
from docx.table import Table
from docx.text.paragraph import Paragraph

BASE = Path(__file__).resolve().parent
SRC = BASE / "Project_Report_before_final.docx"
DST = BASE / "Project_Report.docx"
IMG = BASE / "images_new"

BODY_FONT = "Book Antiqua"

FIG_W = 6.27  # text width, inches


# --------------------------------------------------------------------------
# helpers
# --------------------------------------------------------------------------
def set_cell_text(cell, text):
    """Replace a cell's text, keeping the formatting of its first run."""
    for p in cell.paragraphs[1:]:
        p._p.getparent().remove(p._p)
    p = cell.paragraphs[0]
    runs = p.runs
    if runs:
        runs[0].text = text
        for r in runs[1:]:
            r._r.getparent().remove(r._r)
    else:
        r = p.add_run(text)
        r.font.name = BODY_FONT
        r.font.size = Pt(8.5)


def set_cell_text_keep_all(cell, text):
    """Same as set_cell_text but also removes extra runs inside first para."""
    set_cell_text(cell, text)
    p = cell.paragraphs[0]
    for r in p.runs[1:]:
        r._r.getparent().remove(r._r)
    if p.runs:
        p.runs[0].text = text


def replace_para_text(p, text):
    runs = p.runs
    if runs:
        runs[0].text = text
        for r in runs[1:]:
            r._r.getparent().remove(r._r)
    else:
        p.add_run(text)


def insert_after(el, new_el):
    el.addnext(new_el)
    return new_el


def set_col_widths(table, widths):
    tbl = table._tbl
    grid = tbl.tblGrid
    cols = grid.findall(qn("w:gridCol"))
    for col, w in zip(cols, widths):
        col.set(qn("w:w"), str(int(w * 1440)))
    for row in table.rows:
        for cell, w in zip(row.cells, widths):
            cell.width = Inches(w)
    # fixed layout so Word honours the grid
    tblPr = tbl.tblPr
    layout = tblPr.find(qn("w:tblLayout"))
    if layout is None:
        layout = OxmlElement("w:tblLayout")
        tblPr.append(layout)
    layout.set(qn("w:type"), "fixed")


def max_bookmark_id(doc):
    ids = [int(b.get(qn("w:id"))) for b in doc.element.body.iter(qn("w:bookmarkStart"))
           if (b.get(qn("w:id")) or "").isdigit()]
    return max(ids) if ids else 0


def iterate_body_paragraphs(doc):
    """Yield every paragraph in document order, including table cells."""
    body = doc.element.body
    for child in body.iterchildren():
        tag = child.tag.split("}")[-1]
        if tag == "p":
            yield Paragraph(child, doc)
        elif tag == "tbl":
            tbl = Table(child, doc)
            for row in tbl.rows:
                for cell in row.cells:
                    for p in cell.paragraphs:
                        yield p


def caption_paragraphs(doc):
    out = []
    for p in iterate_body_paragraphs(doc):
        if p.style is not None and p.style.name == "FigCaption":
            out.append(p)
    return out


def para_text_no_seq(p):
    """Return the caption text with the SEQ result normalised to '#'."""
    parts = []
    for r in p._p.iter(qn("w:r")):
        # skip instruction runs
        instr = "".join(t.text or "" for t in r.iter(qn("w:instrText")))
        if instr.strip().startswith("SEQ"):
            parts.append("#")
            continue
        txt = "".join(t.text or "" for t in r.iter(qn("w:t")))
        parts.append(txt)
    return "".join(parts)


def set_seq_result(p, value):
    """Set the result text of the first SEQ field in the paragraph."""
    state = "before"
    for r in p._p.iter(qn("w:r")):
        fld = r.find(qn("w:fldChar"))
        if fld is not None:
            t = fld.get(qn("w:fldCharType"))
            if t == "separate":
                state = "result"
                continue
            if t == "end":
                state = "after"
                continue
        if state == "result":
            ts = r.findall(qn("w:t"))
            if ts:
                ts[0].text = str(value)
                for extra in ts[1:]:
                    extra.text = ""
                return True
    return False


def make_caption_element(template_p, text_after_number, bookmark_id, bookmark_name):
    """Deep-copy a caption paragraph, replace text and bookmark."""
    new_p = copy.deepcopy(template_p)
    # drop old bookmark start/end
    for bm in list(new_p.iter(qn("w:bookmarkStart"))):
        bm.getparent().remove(bm)
    for bm in list(new_p.iter(qn("w:bookmarkEnd"))):
        bm.getparent().remove(bm)

    # rebuild: prefix run, SEQ field runs, tail run(s)
    runs = list(new_p.iter(qn("w:r")))
    # find runs
    prefix_r = None
    seq_runs = []
    tail_runs = []
    state = "prefix"
    for r in runs:
        instr = "".join(t.text or "" for t in r.iter(qn("w:instrText")))
        fld = r.find(qn("w:fldChar"))
        if instr.strip().startswith("SEQ"):
            state = "seq"
            seq_runs.append(r)
            continue
        if fld is not None:
            if state in ("seq",):
                seq_runs.append(r)
                if fld.get(qn("w:fldCharType")) == "end":
                    state = "tail"
                continue
        if state == "prefix" and r.find(qn("w:t")) is not None:
            if prefix_r is None:
                prefix_r = r
            continue
        if state == "tail":
            tail_runs.append(r)

    # prefix text
    if prefix_r is not None:
        t = prefix_r.find(qn("w:t"))
        t.text = "Fig. "
        t.set(qn("xml:space"), "preserve")
    # tail text
    if tail_runs:
        t = tail_runs[0].find(qn("w:t"))
        t.text = text_after_number
        t.set(qn("xml:space"), "preserve")
        for extra in tail_runs[1:]:
            extra.getparent().remove(extra)

    # bookmarks
    bm_start = OxmlElement("w:bookmarkStart")
    bm_start.set(qn("w:id"), str(bookmark_id))
    bm_start.set(qn("w:name"), bookmark_name)
    bm_end = OxmlElement("w:bookmarkEnd")
    bm_end.set(qn("w:id"), str(bookmark_id))
    # insert start after pPr
    pPr = new_p.find(qn("w:pPr"))
    if pPr is not None:
        pPr.addnext(bm_start)
    else:
        new_p.insert(0, bm_start)
    new_p.append(bm_end)
    return new_p


def make_image_paragraph(template_el, parent, image_path, width_in, page_break=False):
    new_p = copy.deepcopy(template_el)
    # remove drawings from the copy
    for child in list(new_p.iterchildren()):
        if child.tag != qn("w:pPr"):
            new_p.remove(child)
    # drop bookmarks if any
    for bm in list(new_p.iter(qn("w:bookmarkStart"))):
        bm.getparent().remove(bm)
    for bm in list(new_p.iter(qn("w:bookmarkEnd"))):
        bm.getparent().remove(bm)
    para = Paragraph(new_p, parent)
    run = para.add_run()
    run.add_picture(str(image_path), width=Inches(width_in))
    if page_break:
        para.paragraph_format.page_break_before = True
    return new_p


# --------------------------------------------------------------------------
def main():
    doc = Document(str(SRC))
    next_bm = max_bookmark_id(doc) + 1

    # ================================================================
    # 1. Tables
    # ================================================================
    # ---- Table 9 (index 12): values
    t9 = doc.tables[12]
    assert t9.cell(0, 0).text.strip() == "Quantity"
    values = ["0.5", "0.5", "0.8", "1.0", "5\u201310 (USB) / 25\u201335 (BLE)",
              "12.5", "5.0"]
    for r, val in enumerate(values, start=1):
        set_cell_text(t9.cell(r, 2), val)
    set_col_widths(t9, [2.0, 2.6, 1.1, 0.57])

    # ---- Table 12 (index 15): month-wise progress
    t12 = doc.tables[15]
    assert t12.cell(0, 0).text.strip() == "Month"
    months = {
        "January": ("Initial planning of the robotic arm: component selection and complete "
                    "definition of the functionality.", "Table 1; Table 3"),
        "February": ("Component selection completed; first draft of the 3D model designed.",
                     "Section 5.5; Fig. 3"),
        "March": ("First design completed, 3D printed and assembled with all components to "
                  "check the working of the arm.", "Figs. 14\u201315"),
        "April": ("Second version of the arm designed, larger in size and reach.", ""),
        "May": ("Components added to the second version and its functionality tested.",
                "Table 7; Appendix D.1"),
        "June": ("Forward-kinematics code debugged; work on smoother movement of the arm.",
                 "Section 8.2; Section 5.6"),
        "July": ("Skeleton model started for the third version of the arm, with autonomous "
                 "behaviour.", "Section 8.5; Fig. 7"),
        "August": ("Cheap servos replaced with stepper motors for better and more precise "
                   "movement.", "Section 5.1; Table 3"),
        "September": ("Software side started for complete control and navigation of the arm.",
                      "Sections 8.1\u20138.4; Fig. 6"),
        "October": ("Simulation of the arm created in Webots for simulated control.", ""),
        "November": ("Final design of the arm finished, with forward kinematics, remote "
                     "control and autonomous behaviour.",
                     "Sections 8.2, 8.4, 8.5; Figs. 3 and 7"),
        "December": ("Testing and presentation of the project.", "Table 7; Table 13"),
    }
    for r in range(1, len(t12.rows)):
        month = t12.cell(r, 0).text.strip()
        work, ev = months[month]
        set_cell_text(t12.cell(r, 1), work)
        set_cell_text(t12.cell(r, 2), ev)

    # ---- Table 19 (index 22): indexing only
    t19 = doc.tables[22]
    set_cell_text(t19.cell(1, 6), "Scopus")

    # ---- Table 21 (index 25): row 1 from certificate, delete row 2
    t21 = doc.tables[25]
    set_cell_text(t21.cell(1, 1), 'College Level Project Exhibition "Innovex - 2026"')
    set_cell_text(t21.cell(1, 2), "Department of ISE and R&A, Rajarajeswari College of "
                                  "Engineering, Bengaluru")
    set_cell_text(t21.cell(1, 3), "College Level")
    set_cell_text(t21.cell(1, 4), "First")
    set_cell_text(t21.cell(1, 5), "2026")
    # delete blank second data row
    assert t21.cell(2, 0).text.strip() == ""
    t21._tbl.remove(t21.rows[2]._tr)
    set_col_widths(t21, [0.45, 1.6, 1.75, 0.85, 1.05, 0.57])

    # ---- Table 22 (index 26): funding agency
    t22 = doc.tables[26]
    set_cell_text(t22.cell(1, 1), "MSME backed")

    # ================================================================
    # 2. Paragraph rewrites
    # ================================================================
    rewrites = {
        "The workspace does not contain recorded measurements":
            "Table 9 gives the measurements supplied by the team, with the method used for "
            "each. The test suite verifies logic and configuration, not physical accuracy.",
        "The paper listed in the table (Paper ID ETET-549)":
            "The paper listed in the table (Paper ID ETET-549) was accepted at ETET 2026 and "
            "is to be published in GIJET by the Grenze Scientific Society; the certificate of "
            "presentation and publication describes the conference as Scopus indexed. The "
            "volume, issue, pages and DOI are not printed on the certificate and are left "
            "blank. They should be added once the paper appears.",
        "No record of participation in a competition":
            "The competition participation is recorded in Table 21 and its certificate is "
            "shown below. The funding is recorded in Table 22. The patent table is retained "
            "in the format required by the template and is to be completed before submission.",
    }
    done = set()
    for p in doc.paragraphs:
        for start, new_text in rewrites.items():
            if p.text.strip().startswith(start):
                replace_para_text(p, new_text)
                done.add(start)
        if "unmeasured values are left blank" in p.text:
            replace_para_text(
                p,
                "The third was timing: one loop could not service the radio, the display and "
                "step generation, and the fix was architectural. The fourth was power, "
                "because servo current was invisible in code but obvious on the bench. The "
                "fifth was evidence: only the tests, training output and photographs were "
                "verifiable, so the physical values in Table 9 are those supplied by the team.")
            done.add("outcome")
    assert done == set(rewrites) | {"outcome"}, done

    # ================================================================
    # 3. Table 9 caption (body) - keep the SEQ Table field intact
    # ================================================================
    found_cap = False
    for p in doc.paragraphs:
        if p.style.name == "TableCaption" and p.text.strip().startswith("Table 9:"):
            for r in p.runs:
                if "(to be completed by the team)" in r.text:
                    r.text = r.text.replace(" (to be completed by the team)", "")
                    found_cap = True
    assert found_cap, "Table 9 caption not updated"

    # ================================================================
    # 4. Circuit diagram: remove the old (untrimmed) one, add the rotated one
    # ================================================================
    old_cap = None
    for p in doc.paragraphs:
        if (p.style.name == "FigCaption" and
                "Schematic circuit diagram of the robotic arm controller" in p.text):
            old_cap = p
            break
    assert old_cap is not None, "old circuit caption not found"
    old_img_p = old_cap._p.getprevious()
    old_cap._p.getparent().remove(old_cap._p)
    old_img_p.getparent().remove(old_img_p)

    # insert after the last figure of the chapter (the power tree, Fig. 11)
    anchor = None
    for p in doc.paragraphs:
        if p.text.strip() == "9.4 Pin map":
            anchor = p
            break
    assert anchor is not None, "9.4 heading not found"

    # templates: an image paragraph (Fig 14) and a caption paragraph (Fig 14)
    fig14_cap = None
    for p in doc.paragraphs:
        if p.style.name == "FigCaption" and p.text.startswith("Fig. 14:"):
            fig14_cap = p
            break
    assert fig14_cap is not None
    img_template = fig14_cap._p.getprevious()

    cap_el = make_caption_element(
        fig14_cap._p,
        ": Schematic circuit diagram of the robotic arm controller and driver subsystems.",
        next_bm, "_Toc_final_11")
    next_bm += 1
    img_el = make_image_paragraph(img_template, fig14_cap._parent, IMG / "circuit_diagram.png", FIG_W,
                                  page_break=True)
    anchor._p.addprevious(img_el)
    img_el.addnext(cap_el)

    # ================================================================
    # 5. Publication certificate after Table 19 (before PHOTOGRAPHS heading)
    # ================================================================
    pub_cap_text = (": Certificate of Presentation & Publication, CEMC & ETET 2026 \u2013 "
                    "Aditya P. Bhat (1RR23IC003), Disha G. Bhat (1RR23IC021), Aniket Santosh "
                    "Rajput (1RR23IC009), Naveen Reddy (1RR23IC035) and Dr. Shashidhar V.")
    photo_heading = None
    for p in doc.paragraphs:
        if p.text.strip() == "PHOTOGRAPHS OF THE PROJECT":
            photo_heading = p
            break
    assert photo_heading is not None
    cap_el = make_caption_element(fig14_cap._p, pub_cap_text, next_bm, "_Toc_final_21")
    next_bm += 1
    img_el = make_image_paragraph(img_template, fig14_cap._parent, IMG / "cert_publication.jpg", 5.8)
    photo_heading._p.addprevious(img_el)
    img_el.addnext(cap_el)

    # ================================================================
    # 6. Competition certificates: replace the four old blocks after Table 23
    # ================================================================
    t23 = doc.tables[27]
    assert "Patent" in t23.cell(0, 1).text or "Title" in t23.cell(0, 1).text
    tbl_el = t23._tbl
    # remove everything after the table except sectPr
    body = doc.element.body
    remove = False
    for el in list(body.iterchildren()):
        if el is tbl_el:
            remove = True
            continue
        if remove and el.tag != qn("w:sectPr"):
            body.remove(el)

    # Naveen appreciation certificate stays on the competitions page
    naveen_cap_text = (": Certificate of Appreciation, \u201cInnovex - 2026\u201d \u2013 "
                       "Naveen Reddy (1RR23IC035)")
    cap_el = make_caption_element(fig14_cap._p, naveen_cap_text, next_bm, "_Toc_final_27")
    next_bm += 1
    img_el = make_image_paragraph(img_template, fig14_cap._parent, IMG / "cert_competition_naveen.jpg", 5.19)
    tbl_el.addnext(img_el)
    img_el.addnext(cap_el)
    last = cap_el

    # Aditya appreciation certificate on its own page
    aditya_cap_text = (": Certificate of Appreciation, \u201cInnovex - 2026\u201d \u2013 "
                       "Aditya P. Bhat (1RR23IC003)")
    cap_el2 = make_caption_element(fig14_cap._p, aditya_cap_text, next_bm, "_Toc_final_26")
    next_bm += 1
    img_el2 = make_image_paragraph(img_template, fig14_cap._parent, IMG / "cert_competition_aditya.jpg", 5.36,
                                   page_break=True)
    last.addnext(img_el2)
    img_el2.addnext(cap_el2)

    # ================================================================
    # 7. In-text figure references (old -> new)
    # ================================================================
    p293 = None
    for p in doc.paragraphs:
        if "is shown in Fig. 22" in p.text:
            p293 = p
    assert p293 is not None
    for r in p293.runs:
        r.text = r.text.replace("Fig. 22", "Fig. 23")

    # the power tree keeps its number (Fig. 11); the schematic follows it (Fig. 12)
    p_power = None
    for p in doc.paragraphs:
        if "The power tree is shown in Fig. 12" in p.text:
            p_power = p
    assert p_power is not None
    for r in p_power.runs:
        r.text = r.text.replace("Fig. 12", "Fig. 11")

    # ================================================================
    # 8. SEQ results = final numbers (document order)
    # ================================================================
    caps = caption_paragraphs(doc)
    for i, p in enumerate(caps, start=1):
        set_seq_result(p, i)
    print("captions:", len(caps))

    doc.save(str(DST))
    print("saved", DST)


if __name__ == "__main__":
    main()
