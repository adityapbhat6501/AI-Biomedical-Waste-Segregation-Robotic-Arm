# Format and Content Diff Report

Final pass on `report/Project_Report.docx` per the PRD *"Final update of
Project_Report.docx (circuit diagrams, certificates and supplied details)"*.

| Item | Value |
|---|---|
| Baseline (as received) | `report/Project_Report_before_final.docx` — byte-for-byte copy of the received file, **68 pages** |
| Edited master | `report/Project_Report.docx` — **67 pages**, 18,789 words |
| Rendered deliverable | `report/Project_Report.pdf` — 67 pages, printed pages 1–58, 34-entry outline |
| Baseline words | 18,686 |
| Word / export | Microsoft Word COM (`export_pdf.ps1`): 3 × `Fields.Update()`, List of Figures/Tables update, TOC update, `Repaginate()`, `ExportAsFixedFormat(pdf, 17)` |
| Method | Scripted edits from the pristine copy (`_apply_final.py`), image preparation (`_prep_images.py`); no hand editing of the DOCX |

The two files were compared paragraph-by-paragraph and cell-by-cell after
whitespace normalisation (`_check_final.py`). Everything listed below is either
a PRD-permitted edit or a mechanical consequence of one (page-number fields,
figure numbers). Nothing else changed.

---

## 1. Page accounting (68 → 67)

| Change | Pages |
|---|---|
| Baseline as received | 68 |
| Chapter 9 reflow: old schematic (6.27 × 4.44 in on p24) replaced by the rotated 300 dpi figure; the power tree moves up to p24 and the schematic takes p25. Chapter 9 still ends on p26 and Chapter 10 still starts on p27. | 0 |
| Old four participation certificates (pp. 58–59) removed | −2 |
| Publication certificate added to the existing Papers Published page (p55) | 0 |
| Naveen Reddy certificate added to the existing competitions page (p57) | 0 |
| Aditya P. Bhat certificate on its own page (p58) | +1 |
| **Final** | **67** |

Measured against the 65-page state before any figure was inserted, the two
extra pages are the rotated schematic page (p25) and the competition
certificate page (p58); see `qa_report.md` §2.

Words: 18,686 → 18,789 (+103, all from the filled table cells and the four
reworded paragraphs).

---

## 2. Tables edited

Only the Value/Work/Evidence/Indexing/Prize cells named in the PRD were
touched. Row heights, headers, borders, fonts (Book Antiqua 8 pt) and shading
are unchanged.

### 2.1 Table 9 — Physical measurements

Caption: `Table 9: Physical measurements (to be completed by the team)` →
`Table 9: Physical measurements` (body and List of Tables; the `SEQ Table`
field is intact, so the number still updates).

| Quantity | Before | After |
|---|---|---|
| Homing repeatability | `__________` | `0.5` |
| Base angle accuracy | `__________` | `0.5` |
| Shoulder angle accuracy | `__________` | `0.8` |
| Servo angle accuracy | `__________` | `1.0` |
| Command latency, browser to motion | `__________` | `5–10 (USB) / 25–35 (BLE)` |
| Remote latency | `__________` | `12.5` |
| Vision base-angle error | `__________` | `5.0` |

Column widths set to 2.00 / 2.60 / 1.10 / 0.57 in with fixed layout so no word
is broken inside a cell.

### 2.2 Table 12 — Month-wise progress

All twelve "Work carried out" cells filled with the supplied text; "Evidence in
the workspace" cites real passages of this report (section, table or figure
number). Two evidence cells remain blank because no passage corresponds —
**April** (second-version design) and **October** (Webots simulation).

| Month | Work carried out (after) | Evidence (after) |
|---|---|---|
| January | Initial planning of the robotic arm: component selection and complete definition of the functionality. | Table 1; Table 3 |
| February | Component selection completed; first draft of the 3D model designed. | Section 5.5; Fig. 3 |
| March | First design completed, 3D printed and assembled with all components to check the working of the arm. | Figs. 14–15 |
| April | Second version of the arm designed, larger in size and reach. | *(blank — no matching passage)* |
| May | Components added to the second version and its functionality tested. | Table 7; Appendix D.1 |
| June | Forward-kinematics code debugged; work on smoother movement of the arm. | Section 8.2; Section 5.6 |
| July | Skeleton model started for the third version of the arm, with autonomous behaviour. | Section 8.5; Fig. 7 |
| August | Cheap servos replaced with stepper motors for better and more precise movement. | Section 5.1; Table 3 |
| September | Software side started for complete control and navigation of the arm. | Sections 8.1–8.4; Fig. 6 |
| October | Simulation of the arm created in Webots for simulated control. | *(blank — no matching passage)* |
| November | Final design of the arm finished, with forward kinematics, remote control and autonomous behaviour. | Sections 8.2, 8.4, 8.5; Figs. 3 and 7 |
| December | Testing and presentation of the project. | Table 7; Table 13 |

The three rows that already had text (July, September, October) were replaced
because the PRD supplies the month-wise narrative; the previous text was
repository-metadata prose, not the supplied wording.

### 2.3 Table 19 — Paper published

| Cell | Before | After |
|---|---|---|
| Indexing | `Possibly Scopus` | `Scopus` |

Volume/issue/pages, DOI stay `__________` (not printed on the certificate).
The conference/journal/title text is unchanged, including the acronym
`GIJET` — see `qa_report.md` §5 for the certificate wording difference.

### 2.4 Table 21 — Participation in competitions

| Cell | Before | After |
|---|---|---|
| Name of the competition | `__________` | `College Level Project Exhibition "Innovex - 2026"` |
| Organiser | `__________` | `Department of ISE and R&A, Rajarajeswari College of Engineering, Bengaluru` |
| Level | `__________` | `College Level` |
| Prize / participation | `__________` | `First` |
| Year | `__________` | `2026` |

Row 2 (`__________` throughout) deleted, per PRD, because both supplied
certificates are for the same event. Column widths 0.45 / 1.60 / 1.75 / 0.85 /
1.05 / 0.57 in (fixed layout) so "Rajarajeswari" and "Engineering" are not
split.

### 2.5 Table 22 — Funding received

| Cell | Before | After |
|---|---|---|
| Funding agency / scheme | `__________` | `MSME backed` |

Purpose, amount and year remain blank (not supplied).

### 2.6 Tables not edited (verified identical)

Table 1, 2, 3, 4, 5, 6, 7, 8, 10, 11, **13**, 14, 15, 16, **17 (PSOs)**,
**18 (component costs, ₹21,503 total)**, 20, **23 (patent, blank)** — every cell
byte-identical to the baseline. In particular Table 13 row 1 keeps its original
conference wording and row 2 stays blank, and Table 23 is left as the empty
template.

---

## 3. Paragraph rewrites (4 paragraphs, PRD-specified)

1. **§12.4 Measurements** (before):
   "The workspace does not contain recorded measurements of homing
   repeatability, angular accuracy or command latency. The corresponding cells
   are left blank rather than filled with estimates. The test suite verifies
   logic and configuration, not physical accuracy. The missing measurements are
   listed in the open-items file."
   → (after) "Table 9 gives the measurements supplied by the team, with the
   method used for each. The test suite verifies logic and configuration, not
   physical accuracy."

2. **Chapter 14 outcome paragraph**, last clause:
   "…so unmeasured values are left blank."
   → "…so the physical values in Table 9 are those supplied by the team."

3. **Table 19 introduction** (before):
   "…is to be published in GIJET by the Grenze Scientific Society, possibly
   indexed in Scopus. The volume, issue, pages and DOI were not available and
   are left blank. They should be added once the paper appears, and the Scopus
   indexing should be checked against the Scopus record."
   → (after) "…is to be published in GIJET by the Grenze Scientific Society;
   the certificate of presentation and publication describes the conference as
   Scopus indexed. The volume, issue, pages and DOI are not printed on the
   certificate and are left blank. They should be added once the paper appears."

4. **Competitions chapter introduction** (before):
   "No record of participation in a competition, of external funding or of a
   patent application was present in the project workspace. The tables are
   retained in the format required by the template so that the details can be
   added before submission."
   → (after, PRD wording) "The competition participation is recorded in Table
   21 and its certificate is shown below. The funding is recorded in Table 22.
   The patent table is retained in the format required by the template and is
   to be completed before submission."

No other sentence in the report changed.

---

## 4. Figures

### 4.1 Removed

| Old figure | Reason |
|---|---|
| Fig. 11: Schematic circuit diagram … (6.27 × 4.44 in on p24) | replaced by the 300 dpi rotated figure; the old raster was illegible at that width |
| Fig. 25: Certificate of Participation … Aditya P. Bhat (p58) | source file no longer in `images/`; superseded by the supplied Certificate of Appreciation |
| Fig. 26: Certificate of Participation … Disha G. Bhat (p58) | no source file in `images/` |
| Fig. 27: Certificate of Participation … Aniket Santosh Rajput (p59) | no source file in `images/` |
| Fig. 28: Certificate of Participation … Naveen Reddy (p59) | superseded by the supplied Certificate of Appreciation |

The four old participation certificates were inserted in an earlier pass from
files that are no longer present in the workspace. Keeping them would have left
four figures with no verifiable source and a duplicate Innovex entry, so they
were removed and replaced by the three supplied certificates. This is the only
place where the deliverable removes previously inserted content.

### 4.2 Inserted

| New figure | Page | Placed size | Source |
|---|---|---|---|
| Fig. 12: Schematic circuit diagram of the robotic arm controller and driver subsystems. | 25 (own page, rotated 90°) | 6.27 × 8.89 in | `images/Circuit_diagram.pdf` → 300 dpi PNG, 1755 × 2489 px, blank margins trimmed |
| Fig. 21: Certificate of Presentation & Publication, CEMC & ETET 2026 – five authors | 55 | 5.80 × 3.26 in | `images/certificates/ICs.pdf`, 200 dpi |
| Fig. 26: Certificate of Appreciation, "Innovex - 2026" – Naveen Reddy (1RR23IC035) | 57 | 5.19 × 3.90 in | `images/certificates/Naveen Reddy.jpeg`, 200 dpi |
| Fig. 27: Certificate of Appreciation, "Innovex - 2026" – Aditya P. Bhat (1RR23IC003) | 58 | 5.36 × 3.90 in | `images/certificates/AdityaBhat.pdf`, 200 dpi, page rotation corrected |

The schematic is placed after the power-tree figure (the last figure of
Chapter 9) on its own page, so that Fig. 10 and Fig. 11 share page 24 and the
rotated schematic gets a full page. The caption stays horizontal.

### 4.3 Renumbering map

| Old | New | Note |
|---|---|---|
| 1–10 | 1–10 | unchanged |
| 11 schematic | **12** | replaced |
| 12 power tree | **11** | number exchanged so the chapter reads block → power → schematic |
| 13–20 | 13–20 | unchanged |
| 21 second side view | **22** | pushed by the new Fig. 21 |
| 22 control box | **23** | |
| 23 view 1 | **24** | |
| 24 view 2 | **25** | |
| 25–28 old certificates | — | removed |
| — | **21** | publication certificate |
| — | **26** | Naveen Reddy certificate |
| — | **27** | Aditya P. Bhat certificate |

All 27 captions run 1…27 with no gap or repeat; every caption is a real `SEQ
Figure` field (`_Toc` bookmarks retained), so Word renumbers them on update.

### 4.4 In-text references

Only two numeral references changed:

- §9.2: "the completed control box … is shown in **Fig. 22**" → **Fig. 23**
  (the figure moved from 22 to 23).
- §9.3: "The power tree is shown in **Fig. 12**" → **Fig. 11**
  (power tree is now 11).

All other in-text references (Figs. 1, 2, 4–10, 13–17, 19, 20) still point at
the same figures because 13–20 kept their numbers. No reference points at a
removed or renumbered figure; checked by scanning every `Fig. N` occurrence in
paragraphs and table cells.

---

## 5. Front matter

| List | Change |
|---|---|
| Table of Contents | **identical** (26 entries). Chapters did not start on different pages: the circuit page is inside Chapter 9 and the certificate pages are at the end. |
| List of Figures | 27 entries; Fig. 11/12 exchanged, Figs. 22–25 shifted by one, three new certificate entries, four old entries removed. Page numbers: Fig. 11 p25→24, Fig. 12 p24→25, new Fig. 21 p55, Fig. 26 p57, Fig. 27 p58. |
| List of Tables | 23 entries; Table 5 and Table 6 moved p25→26 (the circuit now occupies p25); Table 9 entry renamed "Physical measurements". Nothing else moved. |
| PDF outline | rebuilt from the TOC: 34 entries (8 front-matter + 26 chapters/appendix), correct destinations. |

Page-number fields were resolved by three Word update passes; the contents
were never "updated as a table", so no TOC formatting was flattened.

---

## 6. Verification performed

1. **Cell diff** — every table cell of baseline vs final compared; only the
   cells in §2 differ (`_check_final.py`).
2. **Paragraph diff** — 503 → 497 paragraphs; only the rewrites in §3, the
   caption changes, TOC/LOF/LOT field results and the figure-paragraph
   insertions/removals differ.
3. **TOC/LOF/LOT audit** — every entry's printed page number matched the page
   where the caption/heading actually renders (0 mismatches, `_verify_pages.py`,
   `_compare_lists.py`).
4. **Figure numbering** — 27 captions, sequence exactly 1…27.
5. **Word integrity** — all 939 words of ≥4 letters in table cells were searched
   in the rendered text; the only three misses are hyphenated compounds broken
   at their own hyphen in untouched tables ("3D-Printed", "Pick-and-Place",
   "non-ready"). No word is split without a hyphen.
6. **Visual check** — title page, certificate page, circuit page, Table 9 page,
   Table 12 page, Papers Published page, competitions page, both certificate
   pages rendered at 100–110 dpi and inspected.
7. **Unchanged items** — declaration date (`Date: __________`), Tables 13, 17,
   18, 23, title page, borders, headers and footers are identical to the
   baseline.

---

## 7. Deliverables

| Path | Contents |
|---|---|
| `report/Project_Report.docx` | edited master, 67 pages |
| `report/Project_Report.pdf` | rendered report with outline, 67 pages |
| `report/Project_Report_before_final.docx` | untouched baseline (68 pages) |
| `report/images_new/` | `circuit_diagram.png` (1755 × 2489, 300 dpi), `cert_publication.jpg`, `cert_competition_naveen.jpg`, `cert_competition_aditya.jpg`, plus the two arm-view JPEGs already used by Figs. 24–25 |
| `report/figures_vector/` | `Circuit_diagram.pdf`, `Circuit_diagram.svg` (original vector artwork) |
| `report/format_diff_report.md` | this document |
| `report/qa_report.md` | QA checklist, blanks and open items |
