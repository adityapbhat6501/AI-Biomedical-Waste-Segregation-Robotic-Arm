# Open items before submission

This file lists every place in `Project_Report.docx` / `Project_Report.pdf` that
is intentionally left blank, plus the deviations from the template that were
needed to meet the page limit. Nothing in this list was invented in the report:
each blank marks a fact that was not present in the project workspace.

## 1. Identification and front matter

| Item | Location | Status |
|---|---|---|
| Student 2 name and USN | Title page, certificate, declaration | Blank (`__________`) |
| Student 3 name and USN | Title page, certificate, declaration | Blank (`__________`) |
| Student 4 name and USN | Title page, certificate, declaration | Blank (`__________`) |
| USN of Aditya Bhat | Title page, certificate, declaration | Blank (`__________`) |
| Project guide name and designation | Certificate, acknowledgement | Blank (`__________`) |
| Head of the Department name | Certificate | Blank (`__________`; designation is "Head of the Department") |
| Batch / section | Title page | Blank (`__________`) |

Only "Aditya Bhat" could be traced in the workspace. The college
(Rajarajeshwari College of Engineering), the university (VTU, Belagavi), the
department (CSE-IC) and the principal (Dr. R. Balakrishna) are filled because
they appear in the workspace documents.

## 2. Measurements not recorded

Table 9 in Chapter 12 ("Physical measurements") is blank for every row. The
following quantities were never measured and are left as `__________`:

- Homing repeatability (mm)
- Base angle accuracy (degree)
- Shoulder angle accuracy (degree)
- Servo angle accuracy (degree)
- Command latency, browser to first motion (ms)
- Remote latency, C3 send to Main receive (ms)
- Vision base-angle error (degree)

These should be filled by running the tests described in the "Method" column of
Table 9 and recording the result. Do not substitute estimates.

## 3. Month-wise progress

Table 12 in Chapter 15 records only the months for which the workspace has
dated evidence (July, September, October, November). January to June, August
and December are blank. Fill them from the team's own logbook.

## 4. Cost of the project

`COST OF THE PROJECT` (back matter) now has indicative unit prices, the
printed-frame assembly and a total of INR 21,503 in Table 18. The prices are
planning figures for the parts as specified; replace them with the invoice
values if the purchase bills are available. (`cost_sources.md` records the
arithmetic.)

## 5. Papers published (Scopus)

The team reported one Scopus-indexed publication, but the paper itself was not
in the workspace. In `PAPERS PUBLISHED` the following are blank:

- Title of the paper
- Name of the journal / conference
- Volume, issue, pages
- Year
- DOI

"Scopus" is shown in the Indexing column only because the team reported that
indexing; verify it against the Scopus record. No text, table, figure or
equation from that paper is reproduced anywhere in this report.

## 6. Papers presented

`PAPERS PRESENTED IN CONFERENCES / SYMPOSIUM` has two blank rows. No
presentation record was found in the workspace. Delete the rows if none apply.

## 7. Competitions, funding and patents

`PARTICIPATION IN COMPETITIONS, FUNDING AND PATENTS` has blank rows for:

- Competition name, organiser, level, prize/participation, year
- Funding agency/scheme, purpose, amount, year
- Patent title, application number, status, year

No record of any of these was present. Delete the rows if none apply.

## 8. Programme Specific Outcomes

`PROGRAMME OUTCOMES AND PROGRAMME SPECIFIC OUTCOMES` lists the twelve NBA
Programme Outcomes with evidence. The three PSO statements are department
specific and were not available in the workspace, so PSO1–PSO3 are blank in
both the statement and evidence columns. Fill from the department handbook.

## 9. Unresolved engineering facts

- Status of the intermittent servo failure seen during assembly: not recorded
  in the workspace. The report states it as an open reliability item; confirm
  whether it was fixed before submission.
- Arduino core version: not recorded. The report says only that the source
  covers both the 2.x and 3.x cores.

## 10. Template and format deviations

- The official VTU template DOCX was not in the workspace. Chapter order,
  headings and front/back matter follow the template structure described in
  the project brief, not a supplied file. Compare against the official template
  before submission.
- **Table font size:** tables are set at 8.0 pt (body text is 10 pt). This was
  necessary to keep wide tables inside the 6.2 in text width and within the
  65-page cap.
- **Code font size:** appendix listings are 7.5 pt Consolas. At 8 pt the four
  appendices pushed the report past the page cap.
- **Blank lines in listings:** blank lines inside the appendix code ranges were
  removed. The code text itself is unchanged; only empty lines were dropped.
- **Section headings:** every chapter and every back-matter section starts on a
  new page, as required. No heading falls mid-page.

## 11. Verified items (no action needed)

- 25 IEEE-style references, 2010 or later, each cited at least once by number;
  journal, proceedings and book titles set in italic as the IEEE style requires.
- 23 figures, all real photographs, screenshots or code-accurate diagrams;
  effective resolution at least 349 dpi at the printed width.
- 23 tables, numbered in order of appearance.
- 34 PDF bookmarks matching the table of contents.
- TOC, LOF and LOT fields populated with correct page numbers.
- Body font Book Antiqua 10 pt throughout; only Consolas appears in code.
