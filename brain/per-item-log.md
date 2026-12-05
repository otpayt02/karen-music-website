# Karen Language Center — Per-Item Log (seeded Dec 4, 2026)

## Corpus works (step one, complete Nov 7, 2026 — ~2.4M words total)
Extraction: Internet Archive djVu text layers + pdftotext on Gutenberg Australia PDFs. No local re-OCR (tesseract not installed). Karen script: 0 Myanmar-block (U+1000–U+109F) characters in any text layer — vision extraction from page images is the required next step for every work.

1. **Gilmore — A Grammar of the Sgaw Karen (1898)** — complete; Gutenberg Australia copy cleanest (~10,757 words) + IA OCR copy (~11,626 words).
2. **Mason — Synopsis of a Grammar of the Karen Language (1846)** — complete, two scans extracted (Copy A ~196,405 words; Copy B ~188,384 words). Covers Sgau and Pgho.
3. **Wade — Dictionary (1896)** — extracted (see corpus INVENTORY.md).
4. **Wade — Thesaurus (1847)** — extracted.
5. **Wade — Vernacular Grammar** — extracted.
6. **Wade — Vocabulary (1849)** — extracted; romanization present but special characters least reliable in OCR.
7. **Anglo-Karen Dictionary (1883)** — extracted.
8. **Comparative Vocabulary (1854)** — extracted.

Plus verified sources for the glossary: karendictionary.com and the Drum Publication Group dictionary (legacy pre-Unicode encoding — vision extraction, romanization cross-check, disagreements flagged for human review, never guessed).

## Karen Music Director library (live)
- Live library: exactly **19 songs** (ids 1, 2, 5–21), static JSON.
- Capture ledger is the reference; the Drive export (Nov 9–10, 2026) has NOT yet been verified against it → Inbox item #1.
- 'We Worship God Always' mis-filing under Kids: a separate live-data edit, not yet made.
- **'Mu Tel Lel' #22**: CODE-LANDED / LIVE-PENDING — live Import broken. → Inbox item #1.
- Backend (built and verified locally): Cloudflare Worker + D1 + R2; token-protected migration endpoint; production never seeded from the repo's 56-song database.

## Translation memory
- 24-row packet: HOLD (Nov 4, 2026) — not actionable.
- Architecture: one English ground-truth document; separate synced S'gaw Karen / Thai / Burmese documents.
- MoE ensemble Karen word layer: every harvested English→S'gaw Karen pair deduped into one queue, paired-with-source, unapproved/italic until human-approved; lookup order karendictionary.org → web/Google → Drum/Wade dictionaries.
