"""Check word integrity in the rendered PDF and TOC page numbers."""
import re
from docx import Document
import pymupdf

doc = pymupdf.open("Project_Report.pdf")
pages = [p.get_text() for p in doc]
flat = re.sub(r"\s+", " ", "\n".join(pages))

# ---- 1. table-cell words must survive intact (catches mid-word wrapping)
d = Document("Project_Report.docx")
words = set()
for t in d.tables:
    for row in t.rows:
        for c in row.cells:
            for w in re.findall(r"[A-Za-z][A-Za-z\-]{3,}", c.text):
                words.add(w)
missing = sorted(w for w in words if w not in flat)
print("table words checked:", len(words))
print("words missing from PDF text:", len(missing))
for w in missing:
    print("   ", w)

# ---- 2. TOC page numbers
def printed(i):
    m = re.search(r"page (\d+)", pages[i])
    return int(m.group(1)) if m else None

toc_lines = []
for i, t in enumerate(pages):
    lines = [l.strip() for l in t.splitlines() if l.strip()]
    if "TABLE OF CONTENTS" in lines:
        toc_lines = [l for l in t.splitlines() if "...." in l]
        break
print("\nTOC entries:", len(toc_lines))
bad = []
for line in toc_lines:
    m = re.match(r"^(.*?)\s*\.{3,}\s*(\d+)$", line.strip())
    if not m:
        print("  unparsed:", line)
        continue
    title, pno = re.sub(r"\s+", " ", m.group(1)).strip(), int(m.group(2))
    key = title.lower()
    hits = []
    for i in range(9, len(pages)):
        lines = [l.strip() for l in pages[i].splitlines()]
        if any(l.lower() == key for l in lines[:6]):
            hits.append(printed(i))
    if pno not in hits:
        bad.append((title, pno, hits[:3]))
print("TOC mismatches:", len(bad))
for b in bad:
    print("   ", b)
