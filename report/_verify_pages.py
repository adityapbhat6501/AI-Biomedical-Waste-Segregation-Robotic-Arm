"""Cross-check TOC/LOF/LOT page numbers against the rendered PDF."""
import re
import pymupdf

doc = pymupdf.open("Project_Report.pdf")
pages = [p.get_text() for p in doc]
n = len(pages)


def printed_page(i):
    m = re.search(r"page (\d+)", pages[i])
    return int(m.group(1)) if m else None


def find_heading(title):
    """Page index whose body starts with the given list heading."""
    for i, t in enumerate(pages):
        lines = [l.strip() for l in t.splitlines() if l.strip()]
        # lines: running head, dept, year, page N, then heading
        for j, l in enumerate(lines[:8]):
            if l == title:
                return i
    raise SystemExit(f"heading not found: {title}")


toc_i = find_heading("TABLE OF CONTENTS")
lof_i = find_heading("LIST OF FIGURES")
lot_i = find_heading("LIST OF TABLES")
print("pages: toc", toc_i + 1, "lof", lof_i + 1, "lot", lot_i + 1)


def entries(start, stop, prefix):
    out = []
    for i in range(start, stop):
        for line in pages[i].splitlines():
            line = line.strip()
            m = re.match(rf"^({prefix}\s*\d+:.*?)\s*\.{{3,}}\s*(\d+)$", line)
            if m:
                out.append((re.sub(r"\s+", " ", m.group(1)).strip(), int(m.group(2))))
    return out


figs = entries(lof_i, lot_i, "Fig\.")
tabs = entries(lot_i, lot_i + 2, "Table")

print("figures in LOF:", len(figs))
print("tables in LOT:", len(tabs))


def norm(s):
    return re.sub(r"\s+", " ", s).strip().lower()


def body_pages(start):
    for i in range(start, n):
        yield i


bad = []
for label, pno in figs:
    key = norm(label.split(":", 1)[1])[:45]
    found = [printed_page(i) for i in body_pages(lot_i + 2) if key and key in norm(pages[i])]
    if pno not in found:
        bad.append((label, pno, found[:4]))
print("\nfigure page mismatches:", len(bad))
for b in bad:
    print("  ", b)

bad_t = []
for label, pno in tabs:
    key = norm(label.split(":", 1)[1])[:40]
    found = [printed_page(i) for i in body_pages(lot_i + 2) if key and key in norm(pages[i])]
    if pno not in found:
        bad_t.append((label, pno, found[:4]))
print("\ntable page mismatches:", len(bad_t))
for b in bad_t:
    print("  ", b)

nums = []
for i in body_pages(lot_i + 2):
    for m in re.finditer(r"Fig\.\s*(\d+):", pages[i]):
        nums.append(int(m.group(1)))
print("\ncaption sequence:", nums)
print("sequential 1..N:", nums == list(range(1, len(nums) + 1)))
