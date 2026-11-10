# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

The app's owner, a single person who tracks their own income and spending in Thailand. Used daily on a personal computer, mainly in a browser on 127.0.0.1. No other audience is in scope.

## Product Purpose

กระเป๋าของฉัน (My Money) records income and expenses from Thai bank transfer slips and wallet slips. The owner drops slip images into the app, the app reads date, amount, recipient, type, and category, and then summarizes everything on a dashboard with monthly budgets and month-over-month comparison.

Success means the owner can trust the dashboard totals without retyping slips. Entries the app is unsure about are flagged **ตรวจสอบ** so the owner reviews them before relying on totals.

## Positioning

The app is built from the owner's own real transfer slips and Thai-language flows. It reads Thai and English slip text locally, deduplicates slips by SHA-256 and reference number, and keeps data in the owner's own JSON files. A generic budgeting app cannot read these slips or keep this data local.

## Operating Context

- Runs as a Node.js server on Windows via `เปิดแอป.ps1` or `npm start`, serving the UI on `127.0.0.1:8765`.
- Demo mode (`npm run demo`, port 8766) uses fabricated slips in `demo/slips/` and regenerated data in `.demo-data/`.
- Slip images and data live in `data/`, which is not committed to git.
- Budgets are set per month. Budget totals count expenses only and exclude transfers between the owner's own accounts. Time is Thai time.

## Capabilities and Constraints

- Ingest slips by drag-and-drop or the **เพิ่มรูปสลิป** button, supporting PNG, JPG, and WebP.
- OCR runs locally on the server (`ocr.js`) with Tesseract.js and bundled Thai and English models in `models/`. Images are pre-cropped with `sharp`.
- Pages: ภาพรวม (dashboard with budgets and month comparison), รายการทั้งหมด (transactions with editing), and detail views showing the slip image.
- The codebase is plain Node.js without a web framework: `server.js`, vanilla `app.js`, `index.html`, `style.css`. Money math is done in integer satang in `finance.js`.
- Terminology is defined in [GLOSSARY.md](GLOSSARY.md). Architecture decisions are in [docs/adr/](docs/adr/).
- Undecided: whether slip extraction moves to a cloud LLM. ADR 0001 proposes an adapter with Tesseract as the fallback. Cloud use is permitted by the owner, but no cloud provider is chosen yet.

## Evidence on Hand

- Fabricated demo slips (`demo/slips/`, 16 images) with a verified answer key (`demo/slips.expected.json`).
- An accuracy harness (`npm run eval`) with a committed baseline in `eval/baseline.demo.tesseract.json`.
- Screenshots in `qa/`: `features-desktop.png`, `features-mobile.png`, `budget-editor-mobile.png`.
- No real slips, testimonials, customers, or benchmarks are committed. Do not fabricate them. Real slips stay private under `eval/private/`.

## Product Principles

- Trust over automation: uncertain extractions are flagged for review, never silently counted.
- Local by default: the owner's financial records stay on their machine unless they choose a cloud path.
- Thai-first: Thai labels, Thai date and currency formatting, and Thai slip text are the primary surface.
- Honest totals: money is computed in integer satang and budget math excludes internal transfers.
