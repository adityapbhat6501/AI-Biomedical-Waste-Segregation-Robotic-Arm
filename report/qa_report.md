# QA Report — Final Report Build

Deliverable: `report/Project_Report.pdf` (67 pages) from
`report/Project_Report.docx`, built from `report/Project_Report_before_final.docx`.

Status: **complete, with two documented exceptions** — the page count is 67
against a 65-page target (hard cap 70 is met), and five cells are intentionally
blank because no source exists. Both are explained below.

---

## 1. Checks that pass

| Check | Result |
|---|---|
| Title page wording | `LOW-COST AUTONOMOUS BIOMEDICAL WASTE SEGREGATION USING AI-BASED ROBOTIC ARM`, four members with USNs, guide, department, college, academic year 2026–27 — unchanged from baseline |
| Certificate page, declaration, acknowledgement, abstract | unchanged; declaration date still `Date: __________` |
| Figure numbering | 27 captions, `SEQ Figure` fields, exactly 1…27, no gap or repeat |
| List of Figures | 27 entries, page numbers verified against the rendered pages |
| List of Tables | 23 entries, page numbers verified against the rendered pages |
| Table of Contents | 26 entries, byte-identical to the baseline (chapters did not move) |
| PDF outline | 34 entries (8 front matter + 26 chapters/appendix), destinations correct |
| In-text figure references | every `Fig. N` resolves to the intended figure; the only numeral edits are §9.2 `22 → 23` and §9.3 `12 → 11` |
| Tables 1–8, 10–11, 13–18, 20, 23 | cell-by-cell identical to the baseline |
| Table 18 cost total | unchanged at ₹21,503, 14 line items |
| Fonts | Book Antiqua throughout (10 pt body, 8 pt tables, 7.6 pt Consolas for code) — no substituted fonts in the PDF |
| Mid-word splits | 939 table words of ≥4 letters searched in the rendered text; no word is broken without a hyphen (see §7) |
| Borders, headers, footers | double-line frame on pp. 1–2 intact; running head and `page N` footer on every body page |
| Old participation certificates | removed; no fragment, caption or bookmark left behind |
| Dangling field results | none; all `SEQ`/`PAGEREF` results resolved by three Word update passes |

---

## 2. Page count: 67 (target 65, cap 70)

Baseline as received: 68 pages. Final: 67. Relative to the 65-page
pre-image state, the two extra pages are:

1. **p25 — circuit diagram.** The schematic is 6.27 × 8.89 in when rotated to
   portrait (6.27 in wide is the text width). It cannot share a page with
   Fig. 10 and Fig. 11, which already fill p24.
2. **p58 — competition certificate.** After Tables 21–23 the competitions page
   has about 6.4 in of free height. One certificate at 5.19 × 3.90 in plus its
   caption fits (that is Fig. 26 on p57); a second one plus caption needs about
   4.3 in, and only about 2.2 in would remain. Both certificates on one page
   would therefore overflow, so Fig. 27 gets p58.

Options considered and rejected:

| Option | Effect | Why rejected |
|---|---|---|
| Shrink the schematic below 6.27 in wide | −1 page | Text drops below ~6 pt; PRD sets ≥5 in wide only if *not* rotated and requires legibility |
| Place both competition certificates at 4.2 in wide | −1 page | 2 × 3.15 in + captions = 6.7 in, still exceeds the 6.3 in free space |
| Drop one certificate | −1 page | Certificate supply is a hard PRD requirement |
| Reduce body spacing/fonts | −1 to −2 pages | Forbidden — typography must not change |
| Merge/remove body text | −1 page | Forbidden — content freeze |

67 pages is within the hard cap of 70 and one page shorter than the file as
received.

---

## 3. Intentionally blank cells

| Table | Cell(s) | Reason |
|---|---|---|
| 12 | April — Evidence | No passage in the report describes the second-version design; the supplied work text is the only source |
| 12 | October — Evidence | Webots simulation is not described anywhere in the report |
| 13 | Row 2 (all cells) | Second row of the template; both supplied certificates are for the same paper/event, so no second presentation exists |
| 19 | Volume, issue, pages; DOI | Not printed on the certificate |
| 22 | Purpose, amount (INR), year | Only "MSME backed" was supplied |
| 23 | All cells | Patent template retained; no patent data supplied (PRD says leave blank) |
| 17 | PSO1–PSO3 statements | Out of scope; untouched |
| 9 | none — all seven values filled | Values supplied in the PRD details block: 0.5 mm, 0.5°, 0.8°, 1.0°, 5–10 ms USB / 25–35 ms BLE, 12.5 ms, 5.0° |

No `__________` placeholder survives in Tables 9, 12 (work column), 19
(indexing), 21 or 22 (funding agency).

---

## 4. Certificate ↔ table differences (for the record)

Nothing here was "corrected" in the tables; the tables keep the wording that
the PRD asked to preserve.

| Where | Report says | Certificate prints |
|---|---|---|
| Table 13, row 1 | "Third International Conference on Emerging Trends in Engineering & Technology (ETET 2026), Mumbai, 30-31 October 2026" | "International Joint Conferences on Computer Electronics Electrical Mechanical and Civil Emerging Trends in Engineering & Technology — CEMC & ETET 2026 — October 31, 2026; Online Conference" |
| Table 13 venue | Mumbai | Online conference (no city printed) |
| Table 13 dates | 30–31 October 2026 | 31 October 2026 (single date) |
| Table 19 journal acronym | "GIJET" | "GJIET" |
| Table 19 year | 2026 | Journal "in 2027 issue in GJIET" |
| Table 19 indexing | "Scopus" | "(A Scopus Indexed Conference)" — Scopus applies to the *conference*; no journal indexing is printed |
| Table 21 organiser | "Department of ISE and R&A, Rajarajeswari College of Engineering, Bengaluru" | "jointly organized by the Department of ISE and R&A, Rajarajeswari College of Engineering, Bengaluru - 560074" |
| Table 21 prize | "First" | "has secured the First / Second / Third" with "First" ticked |
| Table 21 level | "College Level" | "College Level Project Exhibition" |
| Fig. 27 source | Aditya P. Bhat, Certificate of **Appreciation** | "CERTIFICATE OF APPRECIATION", "First" ticked (not a participation certificate) |

Table 13 was deliberately not edited (PRD: keep the existing row). If the
college wants the certificate wording to be authoritative, Table 13 row 1 needs
the city and dates changed — flagged as an open item.

The Aditya certificate caption reads "Certificate of Appreciation"; the earlier
draft called it a participation certificate, which was wrong.

---

## 5. Image handling

| Image | Source | Prepared | Placed |
|---|---|---|---|
| Circuit | `images/Circuit_diagram.pdf` (vector, 115 KB) | rendered at 310 dpi, blank margins trimmed to content + 3 pt, rotated 90° CCW, saved as PNG 1755 × 2489 px at 300 dpi | 6.27 × 8.89 in, own page (p25) |
| Publication certificate | `images/certificates/ICs.pdf` | 200 dpi render (1701 × 2336), downsampled to 1160 × 652, JPEG q88 | 5.80 × 3.26 in (p55) |
| Naveen Reddy certificate | `images/certificates/Naveen Reddy.jpeg` (1446 × 1087) | downsampled to 1038 × 780, JPEG q88 | 5.19 × 3.90 in (p57) |
| Aditya P. Bhat certificate | `images/certificates/AdityaBhat.pdf` | 300 dpi render, page rotation corrected −90° (certificate was stored sideways in a portrait page), downsampled to 1072 × 781, JPEG q88 | 5.36 × 3.90 in (p58) |

- No image was cropped: the circuit only had blank paper margins removed, and
  the three certificates were resampled and (for Aditya) rotated, nothing else.
- No image was upscaled; every placement is at or below the source's native
  resolution (certificates ≈ 200 dpi, schematic ≈ 280 dpi effective).
- All three certificates are within the 5.8 × 3.9 in cap.
- The Aditya scan has black wedges at the corners of the photographed sheet;
  they are part of the source page and were left in place rather than cropped.
- Vector originals are preserved in `report/figures_vector/`.

---

## 6. Captions

Format used: `Fig. N: <title as printed> – <name as printed> (USN)`.

- `Fig. 21: Certificate of Presentation & Publication, CEMC & ETET 2026 – Aditya P. Bhat (1RR23IC003), Disha G. Bhat (1RR23IC021), Aniket Santosh Rajput (1RR23IC009), Naveen Reddy (1RR23IC035) and Dr. Shashidhar V.`
- `Fig. 26: Certificate of Appreciation, "Innovex - 2026" – Naveen Reddy (1RR23IC035)`
- `Fig. 27: Certificate of Appreciation, "Innovex - 2026" – Aditya P. Bhat (1RR23IC003)`

Names are normalised to the report's title case (the certificates print them in
capitals); spelling and USNs are exactly as printed. The publication
certificate carries five names and no single USN, so all five names are listed
and the four student USNs appear with the names.

Captions are `FigCaption` style with `keep with next` semantics, horizontal
even on the rotated schematic page, and appear in the List of Figures at the
right page (55, 57, 58).

---

## 7. Typography

- Body 10 pt Book Antiqua, 1.5 line spacing; table text 8 pt; code 7.6 pt
  Consolas — identical to the baseline.
- Table column widths for Tables 9, 21 and 12 were set with fixed layout so
  long words ("Rajarajeswari", "Engineering", "Documentation") are not split.
- The only line breaks inside a word are at an existing hyphen in untouched
  tables: "3D-Printed", "Pick-and-Place", "non-ready" (Table 2 and Table 1).
  These are normal hyphen breaks, not mid-word splits, and predate this pass.
- Curly quotes extract as `�` in PyMuPDF text; the rendered glyphs are correct
  (checked visually). This is an extraction artefact, not a document defect.

---

## 8. Sources and files

Used from `images/` (all 9 files):

| File | Used as |
|---|---|
| `robot_front`, `robot_side`, `robot_software` | Figs. 14–16 (Chapter 12) |
| `robot_side2`, `WhatsApp …11.10.32`, `…11.10.36`, `…11.51.31` | Figs. 22–25 (photographs chapter) |
| `Circuit_diagram.pdf`, `.svg` | Fig. 12 (and vector archive) |
| `certificates/ICs.pdf` | Fig. 21 |
| `certificates/Naveen Reddy.jpeg` | Fig. 26 |
| `certificates/AdityaBhat.pdf` | Fig. 27 |

No image in `images/` is unused. The source files for the four removed
participation certificates are not present in the workspace — that is why they
were removed (see `format_diff_report.md` §4.1).

`report/images_new/` holds only the prepared rasters actually embedded plus the
two arm-view JPEGs already used by Figs. 24–25; stale drafts from the earlier
pass were deleted.

---

## 9. Residual items for the team

1. **Table 13** still says Mumbai, 30–31 October 2026 while the certificate says
   online, 31 October 2026. Decide which is authoritative.
2. **Table 19** keeps `GIJET` and year 2026; the certificate prints `GJIET` and
   a 2027 journal issue. Update when the paper actually appears, together with
   volume/issue/pages and DOI.
3. **Table 12** April and October evidence cells are blank — add a repository
   path or report section if one exists.
4. **Table 22** purpose and amount are blank; only "MSME backed" was supplied.
5. **Table 23** patent details are blank.
6. **Table 17** PSO statements are blank (out of scope for this pass).
7. **Declaration date** is intentionally still `__________`.
8. The Aditya certificate photograph includes the dark background of the
   original scan; crop it only if the college accepts trimming inside the
   photographed sheet.

---

## 10. Rebuild

```
python _prep_images.py          # circuit PNG + certificate JPEGs, vector copies
python _apply_final.py          # rebuilds Project_Report.docx from before_final
powershell -File export_pdf.ps1 # 3-pass field update + PDF export
python add_bookmarks.py Project_Report.pdf
python _verify_pages.py ; python _check_final.py ; python _check_words.py
```

`Project_Report_before_final.docx` is never written to by these scripts.
