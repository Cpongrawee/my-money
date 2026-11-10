---
version: 1
slug: "index-html"
primary_target: "index.html"
related_targets: ["style.css","app.js"]
---

# Surface brief: the app (dashboard, transactions, dialogs)

Scope: the whole single-page app served from `index.html` (ภาพรวม, รายการทั้งหมด, the item, budget and rules dialogs). Mode: Operate.

Audience and job: the owner alone, daily on his own Windows PC, checks his net figure, reviews flagged slips, sets budgets, drills into a category. He describes himself as rich, strong, elegant, handsome, highly positive and masculine, and found the previous soft-green look ordinary. He pinned a light working ground with deep emerald bands and gold.

Constraints: all Thai copy, ids, class hooks used by `tests/ui.test.js`, and every behaviour stay. Fonts are self-hosted in `assets/fonts` (the app is local by default). No fabricated data.

Memorable moment: the gold net figure printing onto the emerald cover band.

Adaptations: at 650px and below the ledger hides its header and folds the two amount columns into one signed column; PRODUCT.md names a personal computer as the daily surface, so the two-column passbook form is held for desktop widths. The net figure sizes itself to its character count so any amount fits its band, up to 96px. Transfers between own accounts sit in neither amount column; their amount is printed in the entry line.

Unresolved: the native month picker shows the browser locale month name (for example October 2026) beside Thai dates.

## Direction contract

THESIS: The app is the owner's private-bank passbook: an emerald cloth cover stamped in gold outside, bright paper with money printed in strict columns inside. It refuses the soft fintech dashboard of same-size rounded white cards with pastel icon tiles.

OWN-WORLD: Cover emerald #0a3b2d with a woven hairline texture and a 1px gold-foil inset frame; gold #d2ae5a used once per region; paper #f5f7f3; ink #10231c; expense red-brown #a8432f, income emerald #0f5c44, warning amber #c9962d. Square corners, 1px ruled borders, no soft shadows on paper. Sarabun for Thai text; Chivo Mono tabular figures for every amount.

STORY: The owner opens it, reads one gold net figure, trusts it because every entry sits in aligned columns and unsure ones are flagged ตรวจสอบ, then adds slips or drills into a category.

FIRST VIEWPORT: 264px cover rail at left with the gold-stamped name and two nav items; page heading with month select and เพิ่มรูปสลิป at top right; a full-width cover band with the net figure in gold at 96px on the left and รายรับ, รายจ่าย, จำนวนรายการ as three ruled rows on the right; beneath it รายการล่าสุด in passbook columns beside งบรายเดือน. Signature move: every money list is set in passbook columns, วันที่ | รายการ | รายจ่าย | รายรับ, amounts right-aligned in their own columns. Motion: the net figure prints once on load, stepped like a passbook printer; everything else only answers hover and focus.

FORM: bank passbook, position 3 of 7 on the ordered list; seed:7bf1ab4de3c19329.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance
