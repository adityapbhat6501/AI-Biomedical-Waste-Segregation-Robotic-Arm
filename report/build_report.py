"""Build the project report DOCX from the Markdown sources.

The script is intentionally self-contained: it reads report_config.json, the
chapter sources in content/, figures_manifest.json and references.json, and
writes report/Project_Report.docx. Field-based numbering (SEQ, TOC, PAGE) is
used so that Word can refresh everything after the build.
"""
import json
import re
import sys
from pathlib import Path

from docx import Document
from docx.enum.section import WD_SECTION
from docx.enum.table import WD_TABLE_ALIGNMENT
from docx.enum.text import WD_ALIGN_PARAGRAPH, WD_TAB_ALIGNMENT
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from docx.shared import Inches, Pt, RGBColor

BASE = Path(__file__).resolve().parent
CFG = json.loads((BASE / "report_config.json").read_text(encoding="utf-8"))
FIGS = {f["key"]: f for f in json.loads((BASE / "figures_manifest.json").read_text(encoding="utf-8"))["figures"]}
REFS = json.loads((BASE / "references.json").read_text(encoding="utf-8"))

BODY_FONT = CFG["fonts"]["body"]
CODE_FONT = CFG["fonts"]["code"]
S = CFG["sizes_pt"]
TEXT_WIDTH = 6.27  # A4 width minus two 1-inch margins, inches


# ----------------------------------------------------------------- helpers
def set_run_font(run, name=BODY_FONT, size=None, bold=None, italic=None, color=None):
    run.font.name = name
    rpr = run._element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.append(rfonts)
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rfonts.set(qn(attr), name)
    if size is not None:
        run.font.size = Pt(size)
    if bold is not None:
        run.font.bold = bold
    if italic is not None:
        run.font.italic = italic
    if color is not None:
        run.font.color.rgb = color


def add_field(paragraph, instr, placeholder="1"):
    run = paragraph.add_run()
    fld_begin = OxmlElement("w:fldChar")
    fld_begin.set(qn("w:fldCharType"), "begin")
    instr_el = OxmlElement("w:instrText")
    instr_el.set(qn("xml:space"), "preserve")
    instr_el.text = instr
    fld_sep = OxmlElement("w:fldChar")
    fld_sep.set(qn("w:fldCharType"), "separate")
    text_el = OxmlElement("w:t")
    text_el.text = placeholder
    fld_end = OxmlElement("w:fldChar")
    fld_end.set(qn("w:fldCharType"), "end")
    for el in (fld_begin, instr_el, fld_sep, text_el, fld_end):
        run._r.append(el)
    return run


def shade(element, fill):
    pr = element.get_or_add_tcPr() if element.tag.endswith("tc") else element.get_or_add_pPr()
    shd = OxmlElement("w:shd")
    shd.set(qn("w:val"), "clear")
    shd.set(qn("w:color"), "auto")
    shd.set(qn("w:fill"), fill)
    pr.append(shd)


def para_border(paragraph, color="BFBFBF", sz="4"):
    ppr = paragraph._p.get_or_add_pPr()
    pbdr = OxmlElement("w:pBdr")
    for edge in ("top", "left", "bottom", "right"):
        el = OxmlElement(f"w:{edge}")
        el.set(qn("w:val"), "single")
        el.set(qn("w:sz"), sz)
        el.set(qn("w:space"), "4")
        el.set(qn("w:color"), color)
        pbdr.append(el)
    ppr.append(pbdr)


def clean(text):
    """Remove control characters that Word cannot store."""
    return "".join(ch if (ord(ch) >= 32 or ch == "\t") and ord(ch) != 127 else " " for ch in str(text))


def inline_runs(paragraph, text, size=None, bold=False, italic=False):
    """Add text with **bold**, *italic* and `code` spans."""
    text = clean(text)
    tokens = re.split(r"(\*\*.+?\*\*|\*[^*]+?\*|`[^`]+?`)", text)
    for tok in tokens:
        if not tok:
            continue
        if tok.startswith("**") and tok.endswith("**") and len(tok) > 4:
            r = paragraph.add_run(tok[2:-2])
            set_run_font(r, size=size, bold=True, italic=italic)
        elif tok.startswith("*") and tok.endswith("*") and len(tok) > 2:
            r = paragraph.add_run(tok[1:-1])
            set_run_font(r, size=size, bold=bold, italic=True)
        elif tok.startswith("`") and tok.endswith("`") and len(tok) > 2:
            r = paragraph.add_run(tok[1:-1])
            set_run_font(r, size=size, bold=bold, italic=True)
        else:
            r = paragraph.add_run(tok)
            set_run_font(r, size=size, bold=bold, italic=italic)


# ----------------------------------------------------------------- document
doc = Document()
doc.core_properties.title = CFG["title"]
doc.core_properties.subject = CFG["subtitle"]
doc.core_properties.author = CFG["students"][0]["name"]

styles = doc.styles
normal = styles["Normal"]


def force_style_font(style, name=BODY_FONT):
    """Set an explicit font on a style and drop any theme-font reference.

    Word's built-in heading and TOC styles point at the theme fonts
    (majorHAnsi/minorHAnsi), and a theme reference wins over a plain
    w:ascii value. Removing the theme attributes is what makes Book Antiqua
    stick through a Word save and PDF export.
    """
    rpr = style.element.get_or_add_rPr()
    rfonts = rpr.find(qn("w:rFonts"))
    if rfonts is None:
        rfonts = OxmlElement("w:rFonts")
        rpr.insert(0, rfonts)
    for attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
        if rfonts.get(qn(attr)) is not None:
            del rfonts.attrib[qn(attr)]
    for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
        rfonts.set(qn(attr), name)


for _style in styles:
    try:
        force_style_font(_style)
    except Exception:
        pass

# The document defaults must be explicit as well.
_docdefaults = styles.element.find(qn("w:docDefaults"))
if _docdefaults is not None:
    _rpr = _docdefaults.find(qn("w:rPrDefault"))
    if _rpr is not None:
        _rpr = _rpr.find(qn("w:rPr"))
        if _rpr is not None:
            _rf = _rpr.find(qn("w:rFonts"))
            if _rf is None:
                _rf = OxmlElement("w:rFonts")
                _rpr.insert(0, _rf)
            for attr in ("w:asciiTheme", "w:hAnsiTheme", "w:eastAsiaTheme", "w:cstheme"):
                if _rf.get(qn(attr)) is not None:
                    del _rf.attrib[qn(attr)]
            for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
                _rf.set(qn(attr), BODY_FONT)

# Point the theme fonts at Book Antiqua too, so nothing falls back to Calibri.
try:
    from docx.opc.constants import RELATIONSHIP_TYPE as RT
    theme_part = doc.part.part_related_by(RT.THEME)
    theme_xml = theme_part.blob.decode("utf-8")
    import re as _re
    theme_xml = _re.sub(r'(<a:latin typeface=")[^"]*(")', r"\g<1>" + BODY_FONT + r"\g<2>", theme_xml)
    theme_part._blob = theme_xml.encode("utf-8")
except Exception as exc:  # pragma: no cover - theme is optional
    print("theme font patch skipped:", exc)

normal.font.name = BODY_FONT
normal.font.name = BODY_FONT
normal.font.size = Pt(S["body"])
normal.element.get_or_add_rPr()
rfonts = normal.element.rPr.find(qn("w:rFonts"))
if rfonts is None:
    rfonts = OxmlElement("w:rFonts")
    normal.element.rPr.append(rfonts)
for attr in ("w:ascii", "w:hAnsi", "w:cs", "w:eastAsia"):
    rfonts.set(qn(attr), BODY_FONT)
npf = normal.paragraph_format
npf.line_spacing = CFG["line_spacing"]
npf.space_before = Pt(0)
npf.space_after = Pt(0)
npf.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY

h1 = styles["Heading 1"]
h1.font.name = BODY_FONT
h1.font.size = Pt(S["chapter"])
h1.font.bold = True
h1.font.italic = False
h1.font.color.rgb = RGBColor(0, 0, 0)
h1.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
h1.paragraph_format.space_before = Pt(0)
h1.paragraph_format.space_after = Pt(12)
h1.paragraph_format.page_break_before = True
h1.paragraph_format.keep_with_next = True
h1.paragraph_format.line_spacing = 1.15

h2 = styles["Heading 2"]
h2.font.name = BODY_FONT
h2.font.size = Pt(S["h2"])
h2.font.bold = True
h2.font.italic = False
h2.font.color.rgb = RGBColor(0, 0, 0)
h2.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
h2.paragraph_format.space_before = Pt(10)
h2.paragraph_format.space_after = Pt(3)
h2.paragraph_format.keep_with_next = True
h2.paragraph_format.line_spacing = 1.15

h3 = styles["Heading 3"]
h3.font.name = BODY_FONT
h3.font.size = Pt(S["h3"])
h3.font.bold = True
h3.font.italic = False
h3.font.color.rgb = RGBColor(0, 0, 0)
h3.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
h3.paragraph_format.space_before = Pt(10)
h3.paragraph_format.space_after = Pt(4)
h3.paragraph_format.keep_with_next = True

front_heading = styles.add_style("FrontHeading", 1)
front_heading.base_style = styles["Normal"]
front_heading.font.name = BODY_FONT
front_heading.font.size = Pt(S["h2"])
front_heading.font.bold = True
front_heading.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
front_heading.paragraph_format.space_before = Pt(0)
front_heading.paragraph_format.space_after = Pt(18)
front_heading.paragraph_format.page_break_before = True

fig_cap = styles.add_style("FigCaption", 1)
fig_cap.base_style = styles["Normal"]
fig_cap.font.size = Pt(S["caption"])
fig_cap.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
fig_cap.paragraph_format.first_line_indent = Inches(0)
fig_cap.paragraph_format.line_spacing = 1.0
fig_cap.paragraph_format.space_before = Pt(2)
fig_cap.paragraph_format.space_after = Pt(6)

tab_cap = styles.add_style("TableCaption", 1)
tab_cap.base_style = styles["Normal"]
tab_cap.font.size = Pt(S["caption"])
tab_cap.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
tab_cap.paragraph_format.first_line_indent = Inches(0)
tab_cap.paragraph_format.line_spacing = 1.0
tab_cap.paragraph_format.space_before = Pt(6)
tab_cap.paragraph_format.space_after = Pt(2)
tab_cap.paragraph_format.keep_with_next = True


def page_setup(section):
    section.page_width = Inches(8.27)
    section.page_height = Inches(11.69)
    section.top_margin = Inches(1)
    section.bottom_margin = Inches(1)
    section.left_margin = Inches(1)
    section.right_margin = Inches(1)
    section.header_distance = Inches(0.5)
    section.footer_distance = Inches(0.5)


page_setup(doc.sections[0])


# ----------------------------------------------------------------- title page
def title_line(text, size, bold=False, italic=False, space_after=6, caps=False):
    p = doc.add_paragraph()
    p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.space_before = Pt(0)
    p.paragraph_format.space_after = Pt(space_after)
    r = p.add_run(text.upper() if caps else text)
    set_run_font(r, size=size, bold=bold, italic=italic)
    return p


title_line("VISVESVARAYA TECHNOLOGICAL UNIVERSITY", 14, True, space_after=2)
title_line("BELAGAVI", 12, True, space_after=28)
title_line("A PROJECT REPORT ON", 11, True, space_after=14)
title_line(CFG["title"].upper(), 22, True, space_after=8)
title_line(CFG["subtitle"], 10.5, False, True, space_after=30)
title_line("Submitted in partial fulfilment of the requirements for the degree of", 10.5, space_after=6)
title_line("BACHELOR OF ENGINEERING", 13, True, space_after=2)
title_line("in", 10.5, space_after=2)
title_line(CFG["branch"], 11.5, True, space_after=26)
title_line("Submitted by", 10.5, True, space_after=8)

for student in CFG["students"]:
    p = doc.add_paragraph()
    p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.space_after = Pt(3)
    r = p.add_run(f"{student['name']}    (USN: {student['usn']})")
    set_run_font(r, size=10.5)

p = doc.add_paragraph()
p.paragraph_format.space_after = Pt(22)
title_line("Under the guidance of", 10.5, space_after=4)
title_line(CFG["guide"]["name"], 12, True, space_after=2)
title_line(CFG["guide"]["designation"], 10.5, space_after=26)
title_line(CFG["department"].upper(), 10.5, True, space_after=4)
title_line(CFG["college"].upper(), 12, True, space_after=2)
title_line(CFG["place"].upper(), 10.5, space_after=2)
title_line("ACADEMIC YEAR " + CFG["academic_year"], 10.5, True, space_after=0)


# ----------------------------------------------------------------- section 2
sec2 = doc.add_section(WD_SECTION.NEW_PAGE)
page_setup(sec2)


def front_page(heading, body_blocks):
    h = doc.add_paragraph(heading, style="FrontHeading")
    if not front_page.__dict__.get("seen"):
        h.paragraph_format.page_break_before = False
        front_page.seen = True
    for r in h.runs:
        set_run_font(r, size=S["h2"], bold=True)
    for kind, payload in body_blocks:
        if kind == "p":
            p = doc.add_paragraph()
            p.paragraph_format.first_line_indent = Inches(0)
            p.paragraph_format.space_after = Pt(8)
            inline_runs(p, payload, size=S["body"])
        elif kind == "left":
            p = doc.add_paragraph()
            p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
            p.paragraph_format.first_line_indent = Inches(0)
            p.paragraph_format.space_after = Pt(6)
            inline_runs(p, payload, size=S["body"])
        elif kind == "center":
            p = doc.add_paragraph()
            p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
            p.paragraph_format.first_line_indent = Inches(0)
            p.paragraph_format.space_after = Pt(4)
            inline_runs(p, payload, size=S["body"])
        elif kind == "gap":
            doc.add_paragraph()


students_join = ", ".join(s["name"] for s in CFG["students"][:1])
student_lines = "; ".join(f"{s['name']} ({s['usn']})" for s in CFG["students"])

front_page("CERTIFICATE", [
    ("center", CFG["college"].upper()),
    ("center", "(" + CFG["affiliation"] + ")"),
    ("gap", None),
    ("p", "This is to certify that the project report entitled \u201c" + CFG["title"] + "\u201d is a bonafide record of the project work carried out by " + student_lines + ", in partial fulfilment of the requirements for the award of the degree of Bachelor of Engineering in " + CFG["branch"] + " of Visvesvaraya Technological University, Belagavi, during the academic year " + CFG["academic_year"] + "."),
    ("p", "The work was carried out under our supervision. The report has been approved as it satisfies the academic requirements prescribed for the project work."),
    ("gap", None),
    ("gap", None),
    ("gap", None),
    ("left", "____________________________                    ____________________________"),
    ("left", "Signature of the Guide                                      Signature of the Head of the Department"),
    ("gap", None),
    ("gap", None),
    ("left", "____________________________                    ____________________________"),
    ("left", "Signature of the Principal                                  Signature of the External Examiner"),
    ("gap", None),
    ("left", "Name of the examiners: 1. ____________________   2. ____________________"),
])

front_page("DECLARATION", [
    ("p", "We hereby declare that the project report entitled \u201c" + CFG["title"] + "\u201d, submitted to Visvesvaraya Technological University, Belagavi, in partial fulfilment of the requirements for the award of the degree of Bachelor of Engineering in " + CFG["branch"] + ", is a record of original work carried out by us under the guidance of " + CFG["guide"]["name"] + ", " + CFG["guide"]["designation"] + ", " + CFG["department"] + ", " + CFG["college"] + "."),
    ("p", "We further declare that no part of this report has been plagiarised, and that this work has not been submitted to any other university or institution for the award of any degree or diploma."),
    ("gap", None),
    ("gap", None),
    ("p", "Place: " + CFG["place"]),
    ("p", "Date: __________"),
    ("gap", None),
    ("p", "Name and signature of the students:"),
    ("gap", None),
])
for student in CFG["students"]:
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.space_after = Pt(10)
    r = p.add_run(f"{student['name']}  ({student['usn']})          ____________________________")
    set_run_font(r, size=S["body"])

front_page("ACKNOWLEDGEMENT", [
    ("p", "We express our sincere gratitude to " + CFG["guide"]["name"] + ", " + CFG["guide"]["designation"] + ", " + CFG["department"] + ", for the guidance, the reviews and the freedom to choose the direction of this work. The suggestions made during the reviews changed both the architecture and the way the results are reported."),
    ("p", "We thank the Head of the Department and the Principal, " + CFG["principal"] + ", for the facilities and the support extended to the project. We also thank the faculty members of the department and the laboratory staff for their help during the assembly and testing of the prototype."),
    ("p", "We thank our classmates and friends who operated the dashboard during the trials and who reported faults that were not visible in the code. Finally, we thank our families for their patience and encouragement throughout the project."),
    ("gap", None),
    ("p", "The project team"),
])

front_page("ABSTRACT", [
    ("p", "This report describes the design, implementation and verification of a hybrid stepper-servo six-degree-of-freedom robotic arm built from low-cost modules. Five joints are actuated. The base yaw and the shoulder pitch use NEMA17 stepper motors driven by DRV8825 modules under a dedicated ESP32 controller, while the elbow, wrist and gripper use hobby servos driven by a PCA9685 board under a second ESP32 that also serves as the host bridge. The two controllers communicate over UART2 at 115200 baud with a line-oriented ASCII protocol."),
    ("p", "A Node.js server exposes REST and WebSocket interfaces and serves a browser dashboard that provides joint control, a forward-kinematics view, saved positions and a sequence runner. A shared limit switch on GPIO 25 provides the origin for both stepper axes. The homing routine searches for the switch, pauses for three seconds, backs off until the switch releases and zeroes both counters. A six-state machine, together with gates in the browser, the server and both controllers, prevents stepper motion until homing has completed. An ESP32-C3 remote with two joysticks provides a second control path over ESP-NOW on channel 1, and a host vision process provides HSV colour tracking and a YOLO cap detector. The unified test suite passed 48 assertions and the live mode test passed five cases. The report also states the limitations: open-loop stepper positioning, a single shared home switch, a small vision dataset and the absence of measured accuracy data."),
    ("p", "Keywords: robotic arm, stepper motor, DRV8825, PCA9685, ESP32, ESP-NOW, homing, visual servoing, YOLO."),
])


# ----------------------------------------------------------------- section 3
sec3 = doc.add_section(WD_SECTION.NEW_PAGE)
page_setup(sec3)
sec3.header.is_linked_to_previous = False
sec3.footer.is_linked_to_previous = False

hp = sec3.header.paragraphs[0]
hp.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
hp.paragraph_format.first_line_indent = Inches(0)
hr = hp.add_run(CFG["title"])
set_run_font(hr, size=S["header"], italic=True)
pbr = OxmlElement("w:pBdr")
bottom = OxmlElement("w:bottom")
bottom.set(qn("w:val"), "single")
bottom.set(qn("w:sz"), "4")
bottom.set(qn("w:space"), "1")
bottom.set(qn("w:color"), "808080")
pbr.append(bottom)
hp._p.get_or_add_pPr().append(pbr)

fp = sec3.footer.paragraphs[0]
fp.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
fp.paragraph_format.first_line_indent = Inches(0)
add_field(fp, "PAGE")

sectPr = sec3._sectPr
pg_num = OxmlElement("w:pgNumType")
pg_num.set(qn("w:start"), "1")
cols = sectPr.find(qn("w:cols"))
if cols is not None:
    cols.addprevious(pg_num)
else:
    sectPr.append(pg_num)


# ----------------------------------------------------------------- TOC etc.
def front_heading_para(text, first=False):
    p = doc.add_paragraph(text, style="FrontHeading")
    if first:
        p.paragraph_format.page_break_before = False
    for r in p.runs:
        set_run_font(r, size=S["h2"], bold=True)


front_heading_para("TABLE OF CONTENTS", first=True)
p = doc.add_paragraph()
p.paragraph_format.first_line_indent = Inches(0)
p.paragraph_format.line_spacing = 1.15
add_field(p, 'TOC \\o "1-1" \\h \\z \\u', "Right-click and choose Update Field.")

front_heading_para("LIST OF FIGURES")
p = doc.add_paragraph()
p.paragraph_format.first_line_indent = Inches(0)
p.paragraph_format.line_spacing = 1.15
add_field(p, 'TOC \\h \\z \\c "Figure"', "Right-click and choose Update Field.")

front_heading_para("LIST OF TABLES")
p = doc.add_paragraph()
p.paragraph_format.first_line_indent = Inches(0)
p.paragraph_format.line_spacing = 1.15
add_field(p, 'TOC \\h \\z \\c "Table"', "Right-click and choose Update Field.")

front_heading_para("LIST OF ABBREVIATIONS")
abbr = [
    ("API", "Application Programming Interface"),
    ("DFD", "Data-Flow Diagram"),
    ("DOF", "Degree of Freedom"),
    ("DRV8825", "Stepper motor driver integrated circuit"),
    ("ESP-NOW", "Espressif peer-to-peer wireless protocol"),
    ("FK", "Forward Kinematics"),
    ("GPIO", "General-Purpose Input/Output"),
    ("HSV", "Hue, Saturation, Value colour space"),
    ("I2C", "Inter-Integrated Circuit bus"),
    ("JSON", "JavaScript Object Notation"),
    ("mAP", "Mean Average Precision"),
    ("PCA9685", "16-channel PWM controller"),
    ("PWM", "Pulse-Width Modulation"),
    ("REST", "Representational State Transfer"),
    ("SPP", "Serial Port Profile (Bluetooth)"),
    ("UART", "Universal Asynchronous Receiver-Transmitter"),
    ("USN", "University Seat Number"),
    ("YOLO", "You Only Look Once object detector"),
]
t = doc.add_table(rows=len(abbr), cols=2)
t.style = "Table Grid"
t.alignment = WD_TABLE_ALIGNMENT.CENTER
t.autofit = False
for i, (a, b) in enumerate(abbr):
    for j, val in enumerate((a, b)):
        cell = t.cell(i, j)
        cell.width = Inches(1.4 if j == 0 else 4.7)
        cp = cell.paragraphs[0]
        cp.paragraph_format.line_spacing = 1.0
        cp.paragraph_format.first_line_indent = Inches(0)
        cp.paragraph_format.space_before = Pt(2)
        cp.paragraph_format.space_after = Pt(2)
        r = cp.add_run(val)
        set_run_font(r, size=9, bold=(j == 0))


# ----------------------------------------------------------------- numbering
def ordered_files():
    for item in CFG["chapters"]:
        yield BASE / item["file"]
    for item in CFG["backmatter"]:
        yield BASE / item["file"]


FIG_NUM = {}
TAB_NUM = {}
fig_counter = 0
tab_counter = 0
for path in ordered_files():
    text = path.read_text(encoding="utf-8")
    for m in re.finditer(r"\[\[FIG:([a-z0-9_]+)\]\]", text):
        key = m.group(1)
        if key not in FIG_NUM:
            fig_counter += 1
            FIG_NUM[key] = fig_counter
    for line in text.splitlines():
        if line.startswith("TABLE:"):
            tab_counter += 1
            TAB_NUM.setdefault(line[6:].strip(), tab_counter)

print("figures:", fig_counter, "tables:", tab_counter)


def resolve_refs(text):
    def fig(m):
        key = m.group(1)
        if key not in FIG_NUM:
            raise KeyError(f"figure not placed before reference: {key}")
        return str(FIG_NUM[key])

    return re.sub(r"\[\[FIGREF:([a-z0-9_]+)\]\]", fig, text)


# ----------------------------------------------------------------- renderer
def add_heading(text, level, page_break=True):
    p = doc.add_paragraph(text, style=f"Heading {level}")
    if level == 1 and not page_break:
        p.paragraph_format.page_break_before = False
    size = {1: S["chapter"], 2: S["h2"], 3: S["h3"]}[level]
    for r in p.runs:
        set_run_font(r, size=size, bold=True)
    return p


def add_body(text):
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Inches(CFG["first_line_indent_in"])
    p.paragraph_format.space_after = Pt(0)
    inline_runs(p, resolve_refs(text), size=S["body"])
    return p


def add_bullet(text):
    p = doc.add_paragraph(style="List Bullet")
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.line_spacing = CFG["line_spacing"]
    p.paragraph_format.space_after = Pt(2)
    inline_runs(p, resolve_refs(text), size=S["body"])
    return p


def add_figure(key):
    meta = FIGS[key]
    img = BASE / meta["file"]
    p = doc.add_paragraph()
    p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.CENTER
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.space_before = Pt(3)
    p.paragraph_format.space_after = Pt(0)
    p.paragraph_format.keep_with_next = True
    run = p.add_run()
    run.add_picture(str(img), width=Inches(min(meta["width_in"], CFG["max_figure_width_in"])))
    cap = doc.add_paragraph(style="FigCaption")
    r = cap.add_run("Fig. ")
    set_run_font(r, size=S["caption"])
    add_field(cap, "SEQ Figure \\* ARABIC")
    r = cap.add_run(f": {meta['caption']}")
    set_run_font(r, size=S["caption"])


def add_table(caption, rows):
    cap = doc.add_paragraph(style="TableCaption")
    r = cap.add_run("Table ")
    set_run_font(r, size=S["caption"])
    add_field(cap, "SEQ Table \\* ARABIC")
    r = cap.add_run(f": {caption}")
    set_run_font(r, size=S["caption"])

    ncols = len(rows[0])
    table = doc.add_table(rows=len(rows), cols=ncols)
    table.style = "Table Grid"
    table.alignment = WD_TABLE_ALIGNMENT.CENTER
    table.autofit = False
    tblPr = table._tbl.tblPr
    layout = OxmlElement("w:tblLayout")
    layout.set(qn("w:type"), "fixed")
    tblPr.append(layout)
    tblW = OxmlElement("w:tblW")
    tblW.set(qn("w:w"), str(int(TEXT_WIDTH * 1440)))
    tblW.set(qn("w:type"), "dxa")
    tblPr.append(tblW)

    lengths = [max(len(str(row[c])) for row in rows) for c in range(ncols)]
    total = sum(lengths)
    widths = [max(0.55, TEXT_WIDTH * l / total) for l in lengths]
    scale = TEXT_WIDTH / sum(widths)
    widths = [w * scale for w in widths]

    for i, row in enumerate(rows):
        tr = table.rows[i]
        trPr = tr._tr.get_or_add_trPr()
        cant = OxmlElement("w:cantSplit")
        trPr.append(cant)
        if i == 0:
            hdr = OxmlElement("w:tblHeader")
            trPr.append(hdr)
        for j, val in enumerate(row):
            cell = table.cell(i, j)
            cell.width = Inches(widths[j])
            cp = cell.paragraphs[0]
            cp.paragraph_format.line_spacing = 1.0
            cp.paragraph_format.first_line_indent = Inches(0)
            cp.paragraph_format.space_before = Pt(1)
            cp.paragraph_format.space_after = Pt(1)
            cp.paragraph_format.alignment = (
                WD_ALIGN_PARAGRAPH.CENTER if i == 0 else WD_ALIGN_PARAGRAPH.LEFT
            )
            inline_runs(cp, str(val), size=S["table"], bold=(i == 0))
            if i == 0:
                shade(cell._tc, "D9E2F3")
    return table


def add_equation(text, number):
    p = doc.add_paragraph()
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.space_before = Pt(6)
    p.paragraph_format.space_after = Pt(6)
    p.paragraph_format.tab_stops.add_tab_stop(Inches(TEXT_WIDTH / 2), WD_TAB_ALIGNMENT.CENTER)
    p.paragraph_format.tab_stops.add_tab_stop(Inches(TEXT_WIDTH), WD_TAB_ALIGNMENT.RIGHT)
    r = p.add_run("\t")
    set_run_font(r, size=S["body"])
    r = p.add_run(text)
    set_run_font(r, size=S["body"], italic=True)
    r = p.add_run(f"\t({number})")
    set_run_font(r, size=S["body"])


def add_code(lines):
    p = doc.add_paragraph()
    p.paragraph_format.line_spacing = 1.0
    p.paragraph_format.space_before = Pt(2)
    p.paragraph_format.space_after = Pt(4)
    p.paragraph_format.left_indent = Inches(0.15)
    p.paragraph_format.right_indent = Inches(0.05)
    p.paragraph_format.first_line_indent = Inches(0)
    p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.LEFT
    p.paragraph_format.keep_together = False
    para_border(p)
    shade(p._p, "F2F2F2")
    for i, line in enumerate(lines):
        r = p.add_run(clean(line))
        set_run_font(r, name=CODE_FONT, size=S["code"])
        if i < len(lines) - 1:
            r.add_break()


def add_references():
    for ref in REFS:
        p = doc.add_paragraph()
        p.paragraph_format.left_indent = Inches(0.4)
        p.paragraph_format.first_line_indent = Inches(-0.4)
        p.paragraph_format.line_spacing = 1.15
        p.paragraph_format.space_after = Pt(6)
        p.paragraph_format.alignment = WD_ALIGN_PARAGRAPH.JUSTIFY
        r = p.add_run(f"[{ref['id']}] ")
        set_run_font(r, size=S["body"])
        r = p.add_run(ref["ieee"])
        set_run_font(r, size=S["body"])


FLOW = set(CFG.get("flow_without_break", []))


def render_file(path):
    rel = path.relative_to(BASE).as_posix()
    lines = path.read_text(encoding="utf-8").splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].rstrip()
        if not line.strip():
            i += 1
            continue
        if line.startswith("# "):
            add_heading(line[2:].strip(), 1, page_break=(rel not in FLOW))
            i += 1
            continue
        if line.startswith("## "):
            add_heading(line[3:].strip(), 2)
            i += 1
            continue
        if line.startswith("### "):
            add_heading(line[4:].strip(), 3)
            i += 1
            continue
        if line.startswith("TABLE:"):
            caption = line[6:].strip()
            rows = []
            i += 1
            while i < len(lines) and lines[i].strip().startswith("|"):
                raw = lines[i].strip()
                cells = [c.strip() for c in raw.strip("|").split("|")]
                if not all(re.fullmatch(r":?-{3,}:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            add_table(caption, rows)
            continue
        if line.startswith("[[FIG:"):
            key = re.match(r"\[\[FIG:([a-z0-9_]+)\]\]", line).group(1)
            add_figure(key)
            i += 1
            continue
        if line.startswith("[[EQ:"):
            text = line[5:].rstrip("]")
            eq_no = sum(1 for _ in re.finditer(r"\[\[EQ:", "\n".join(lines[: i + 1])))
            add_equation(text, eq_no)
            i += 1
            continue
        if line.strip() == "[[REFERENCES]]":
            add_references()
            i += 1
            continue
        if line.strip() == "[[CODE]]":
            block = []
            i += 1
            while i < len(lines) and lines[i].strip() != "[[/CODE]]":
                block.append(lines[i])
                i += 1
            add_code(block)
            i += 1
            continue
        if line.startswith("- "):
            add_bullet(line[2:].strip())
            i += 1
            continue
        add_body(line)
        i += 1


for item in CFG["chapters"] + CFG["backmatter"]:
    render_file(BASE / item["file"])

out = BASE / "Project_Report.docx"
doc.save(out)
print("saved", out)
