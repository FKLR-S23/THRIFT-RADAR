# Roadmap

V1 is a working, local-first foundation: manual collection, explainable scoring, profiles, sellers, notifications and data safety. The items below build on it, roughly in order of value. None of them needs a paid service.

## Next (V1.x): small, high-value

- **Bulk paste / import.** Paste several links or captions at once, or import a CSV; each becomes a listing with dedupe.
- **Personal tags and an "asked seller" status on listings**, plus quick inline note editing from the detail view (notes are already supported via *Edit*).
- **Better "why" feedback.** Click a matched term in a listing's explanation to adjust its priority or add an alias directly.
- **Optional auto-start with Windows and a tray icon**, so reminders and notifications arrive without the window open.
- **Restore from backup** button (currently a manual file copy; see README).
- **Signed installer / auto-update.** Only if wanted; code signing costs money, so it's deliberately left out.

## Collection (permitted routes only)

See [`PLATFORM_RESEARCH.md`](PLATFORM_RESEARCH.md) for the reasoning.

1. **Saved-search email import (IMAP).** Read alert emails from your own mailbox and turn them into listings. This works across Grailed, Depop, Mercari/proxies and others without any platform API.
2. **User-initiated capture.** A bookmarklet or browser share-target that sends the page you are viewing to the app (localhost endpoint, one page at a time).
3. **Instagram Business Discovery.** Monitor registered sellers who use Business/Creator accounts, using your own Professional account and Meta app. The adapter slot, status model (`available → connected → monitoring → error`) and the `collected` origin already exist. App Review requirements need checking first.
4. **Threads keyword search / profile discovery**, if Meta App Review is realistic for a personal app.

## Scoring

- **Image similarity stage** (stage 2). Compute embeddings for reference images and listing photos *locally* with a small, pre-trained image model (no training, no cloud). Then blend with the text score using the existing `textWeight`/`imageWeight` settings. The database column (`reference_images.embedding`) and the engine hook are already there. Reference images would then actually influence scores, and the UI text saying they don't would be updated.
- **Description-based matching.** Use the profile's free-text description (already stored) with a small local text-embedding model for meaning-based matches beyond keywords.
- **Learning from feedback** (opt-in). Feedback is already logged (save / dislike / ignore / archive). A transparent re-weighting could suggest priority changes ("You saved 8 Kapital listings — raise Kapital to High?") rather than silently changing scores.
- **Price awareness.** Per-profile price ranges; optional manual exchange rates for JPY/USD → PHP (no live currency API unless you want one).

## Housekeeping

- Playwright E2E on Windows in CI (GitHub Actions `windows-latest`), if the repository ever gets CI.
- Accessibility pass (keyboard navigation in all dialogs, screen-reader labels).
- Light theme.
