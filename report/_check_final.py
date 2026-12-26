"""Final integrity checks: table diffs, paragraph diffs, word splits."""
import re
from docx import Document

BEFORE = "Project_Report_before_final.docx"
AFTER = "Project_Report.docx"


def norm(s):
    return re.sub(r"\s+", " ", s).strip()


def table_dump(doc):
    return [[[norm(c.text) for c in row.cells] for row in t.rows] for t in doc.tables]


b, a = Document(BEFORE), Document(AFTER)
tb, ta = table_dump(b), table_dump(a)

print("tables before/after:", len(tb), len(ta))
for i, (x, y) in enumerate(zip(tb, ta)):
    if x != y:
        print(f"\n=== table index {i} differs")
        print("  rows", len(x), "->", len(y))
        for ri in range(max(len(x), len(y))):
            rx = x[ri] if ri < len(x) else None
            ry = y[ri] if ri < len(y) else None
            if rx != ry:
                print(f"   row {ri}")
                print("     -", rx)
                print("     +", ry)

print("\n\n===== paragraph diff =====")
pb = [norm(p.text) for p in b.paragraphs]
pa = [norm(p.text) for p in a.paragraphs]
print("paras", len(pb), len(pa))
import difflib
for line in difflib.unified_diff(pb, pa, lineterm="", n=0):
    if line.startswith(("---", "+++", "@@")):
        continue
    print(line[:400])
