# ADR-5: Printable documents are server-rendered HTML
**Status:** accepted - 2026-10-18
**Decision:** quotations, confirmations, reports, delivery receipts, invoices and labels are generated as HTML with print CSS by `print.js` (QR codes as inline SVG); users print or "Save as PDF". Delivery receipts also produce a stored PDF.
**Consequences:** + one source for screen and paper, bilingual layouts, QR codes, no PDF engine to maintain. - no pixel-perfect PDF generation on the server (needed for ZATCA archiving: planned with a headless renderer or PDF library in E-10).
