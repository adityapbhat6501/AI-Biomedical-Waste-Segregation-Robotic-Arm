"""Add a PDF outline that mirrors the table of contents.

The Word PDF export does not carry the heading structure, so the outline is
built from the TOC page text: every TOC line supplies a title and a printed
page number, and the printed number is converted to a physical page index.
"""
import re
import sys
from pathlib import Path

import pypdf

BASE = Path(__file__).resolve().parent
PDF = Path(sys.argv[1]) if len(sys.argv) > 1 else BASE / "Project_Report.pdf"
OUT = PDF

FRONT = [
    ("Certificate", 2),
    ("Declaration", 3),
    ("Acknowledgement", 4),
    ("Abstract", 5),
    ("Table of Contents", 6),
    ("List of Figures", 7),
    ("List of Tables", 8),
    ("List of Abbreviations", 9),
]


def norm(s: str) -> str:
    return re.sub(r"[^a-z0-9]", "", s.lower())


def main() -> int:
    reader = pypdf.PdfReader(str(PDF))
    pages = [norm(p.extract_text() or "") for p in reader.pages]

    # The TOC is on physical page 6 (index 5).
    toc_text = reader.pages[5].extract_text() or ""
    entries = []
    for line in toc_text.splitlines():
        line = line.strip()
        m = re.match(r"^(.*?)\s*\.{3,}\s*(\d+)\s*$", line)
        if not m:
            continue
        title = re.sub(r"\s+", " ", m.group(1)).strip()
        printed = int(m.group(2))
        entries.append((title, printed))
    if not entries:
        print("no TOC entries parsed")
        return 1

    # Find the printed-to-physical offset from the first chapter entry.
    offset = None
    first_title, first_printed = entries[0]
    for idx, text in enumerate(pages):
        if norm(first_title) in text and idx > 5:
            offset = (idx + 1) - first_printed
            break
    if offset is None:
        print("could not locate first TOC entry in the body")
        return 1

    writer = pypdf.PdfWriter(clone_from=reader)
    for title, printed in FRONT:
        writer.add_outline_item(title, printed - 1)
    for title, printed in entries:
        physical = printed + offset
        if physical < 1 or physical > len(pages):
            print("page out of range:", title, physical)
            return 1
        writer.add_outline_item(title, physical - 1)

    tmp = PDF.with_suffix(".bookmarked.pdf")
    with open(tmp, "wb") as fh:
        writer.write(fh)
    tmp.replace(OUT)
    print(f"bookmarks={len(FRONT) + len(entries)} offset={offset}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
