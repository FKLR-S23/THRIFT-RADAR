# Architecture

Thrift Radar is an Electron desktop app with three layers:

```text
┌────────────────────────────── Electron ──────────────────────────────┐
│  Renderer (src/renderer)         Main process (src/main)             │
│  vanilla HTML/CSS/ES modules ── IPC ──▶ ipc.js ──▶ core facade        │
│  sandboxed, no Node access   ◀─ events ─ main.js (window, menus,      │
│                                          protocols, notifications)   │
└──────────────────────────────────────────────────────────────────────┘
                                   │
                    src/core: plain Node.js, no Electron
   ┌───────────────┬───────────────┼───────────────┬──────────────────┐
   │ Discovery     │ Classification│ Listing DB    │ Notifications    │
   │ (platforms,   │ (text stage,  │ (SQLite,      │ (inbox, native,  │
   │  URLs, ingest)│  image stub,  │  repositories,│  reminders)      │
   │               │  ranker)      │  migrations)  │                  │
   └───────────────┴───────────────┴───────────────┴──────────────────┘
             Search Profile Manager (profiles + criteria + references)
```

The six modules from the spec stay independent:

| Spec module | Code | Talks to others via |
|---|---|---|
| Search Profile Manager | `core/repositories/profiles.js`, `core/classification/criteria.js` | Plain data; the classifier reads enabled profiles |
| Discovery Engine | `core/discovery/*` (platform registry, URL parsing, input normalisation, adapters, ingest) | Emits `listing:created` |
| Classification Engine | `core/classification/*`, `core/recommendation/ranker.js` | Listens for `listing:created/updated`, emits `listing:classified` |
| Listing Database | `core/db/*`, `core/repositories/*`, `core/storage/images.js` | Repositories only; no module writes SQL for another |
| Notification System | `core/notifications/notifier.js` | Listens for `listing:classified`, emits `notification:created` |
| Desktop Interface | `src/main/*`, `src/renderer/*` | IPC to the core facade; receives `data:changed` |

`src/core/index.js` (`createCore`) wires these together and exposes one facade object. Electron-specific capabilities are **injected** into the core: image thumbnailing (`nativeImage`), HTTP (`net.fetch`) and native notifications. That is why the whole core runs and is tested under plain Node.

## Data flow: adding a listing

1. The renderer calls `listings:create`, which goes to `core.listings.create`.
2. `discovery/listingInput.normalizeListingInput` validates the input and detects the platform and source ID from the URL (locally; the URL is never fetched). It also sets "PM for price" when there is no price.
3. `discovery/ingest` checks for duplicates: first by **(platform, source listing ID)**, then by **canonical URL** (tracking parameters removed). A duplicate only updates `last_seen_at`. Otherwise it links a seller by name, inserts the listing and its images, and emits `listing:created`.
4. `classification/service` scores the listing against every enabled profile and caches the result on the listing row. It stores per-profile scores in `listing_profile_scores` and emits `listing:classified`.
5. `notifications/notifier` decides on an inbox entry and/or a native pop-up. It never notifies for sample data.
6. `data:changed` is forwarded to the renderer, which refreshes the current view and sidebar counts (debounced).

Changing a profile or scoring settings re-scores all listings synchronously. This is fast at personal scale: about 0.2 s for 1,000 listings against two profiles (measured).

## Scoring

The pipeline is two-stage and fully explainable. There is no ML model and no LLM.

### Stage 1: text (`classification/textStage.js`)

Each profile criterion has a kind, a value, optional aliases and a priority.

| Priority | Points |
|---|---|
| Low | 1 |
| Medium | 2 |
| High | 3 |
| Essential | 5 |

Matching:

- Text is normalised: Unicode NFKC (full-width becomes ASCII), lower-case, Latin accents stripped (`garçons` → `garcons`). Japanese characters are kept.
- **Whole-word** matching for Latin scripts, with optional plural; `coat` matches `coats` but not `coating`.
- **Substring** matching for Japanese/CJK, which has no spaces.
- Hashtag variants for multi-word terms (`#yohjiyamamoto`).
- Built-in aliases (`core/classification/vocabulary.js`): katakana/kanji brand names, Taglish/Filipino words (`polo` → shirt, `pantalon` → trousers, `itim` → black), common misspellings and abbreviations (`commes des garcons`, `cdg`), Japanese garment words.
- Each criterion counts **once**, wherever it appears (brand field, title, category, description).

Points become a score with a saturating curve:

```text
score = 100 × (1 − e^(−points / 7))
```

So 3 points ≈ 35, 6 ≈ 58, 9 ≈ 72, 14 ≈ 86. A few strong signals score high, and adding many weak ones can't push past 100.

**Exclusions:**

- An excluded **brand** in the brand field or title, or an excluded **category** in the category field or title, **excludes** the listing for that profile.
- An excluded brand mentioned only in the description, or any excluded **keyword** (e.g. `replica`, `inspired`), subtracts a **penalty** (default 30) instead.

Hard exclusion is limited to the brand, title and category fields so that a passing mention ("not Shein") can't hide a listing.

### Stage 2: image (`classification/imageStage.js`)

This is a stub with the final interface. It reports `available: false` and returns `score: null` for every listing. Reference images are stored with labels, and an `embedding` column is reserved for later. `engine.combine` already blends a future image score with the text score using `textWeight`/`imageWeight`. Until then, **reference images do not affect any score**, and the UI says so.

### Seller context

If the listing's seller is registered, the seller's **brands and aesthetic** are matched against the profile. Each hit gives points × 1.25, capped at **+10**. The boost is shown separately in the explanation.

### Confidence

Confidence is based on how much text the listing has:

| Text | Base confidence |
|---|---|
| ≤ 3 words | 0.25 |
| ≤ 10 words | 0.55 |
| More | 0.8 |

It goes up when brand, category or images are present, with a maximum of 0.95.

### Ranking (`recommendation/ranker.js`)

A listing's overall score is its best profile's score. Its bucket:

| Bucket | Rule | Shown in |
|---|---|---|
| `match` | Some profile has text score ≥ **30** *and* a **distinctive** hit (brand, style tag, keyword or construction), **or** text score ≥ **70** | For You → Matches |
| `explore` | Not a match, and either confidence < 0.5 or score ≥ **8** | For You → Worth a look |
| `low` | Everything else | For You → All ranked |
| `excluded` | Every enabled profile excluded it | Recent only |
| `unscored` | No enabled profiles | Recent only |

The distinctive-signal rule keeps generic listings ("black oversized wool coat") out of Matches. They land in *Worth a look* instead.

Relevance level: **High ≥ 70**, **Medium 40–69**, **Low < 40**. A listing is attributed to every profile where it scores ≥ 20.

All thresholds are user-editable in *Settings → Scoring*.

## Database (`core/db`)

SQLite via `better-sqlite3`, opened with WAL journaling and foreign keys on. The schema is in `core/db/migrations.js` as numbered migrations. `migrate.js` runs each one in a transaction. When upgrading an existing database, it first writes a `VACUUM INTO` copy to `<data>/backups/`.

| Table | Purpose |
|---|---|
| `sources` | One row per platform, with honest status (`manual_only` in V1) |
| `sellers` | Registered sellers: platform, canonical account URL (unique per platform), brands, aesthetic, check interval, monitoring flag |
| `seller_checks` | Log of manual checks ("Mark checked") |
| `listings` | Every listing. Origin (`manual` / `sample` / `collected` / `imported`), user state (`active` / `disliked` / `ignored` / `archived`), saved flag, availability, posted vs first/last seen, and a **cached** best score / bucket / explanation |
| `listing_images` | Images per listing: local file, thumbnail and original URL |
| `search_profiles` / `profile_criteria` | Profiles and their criteria (kind, value, priority, aliases) |
| `reference_images` | Reference images per profile, with label, notes and a reserved `embedding` BLOB |
| `listing_profile_scores` | Per-profile score, matches and exclusions for each listing |
| `feedback` | Log of save / dislike / ignore / archive actions (for future learning) |
| `notifications` | Inbox entries (listing matches, seller reminders, tests) |
| `settings` | JSON values by key, merged over defaults in code |

Unique indexes on `(platform, source_listing_id)` and `canonical_url` enforce de-duplication.

## Images (`core/storage/images.js`)

Images are stored by content: the file name is the SHA-256 of the bytes, under `images/listings/` or `images/references/`, so adding the same photo twice stores it once. The file type is checked from the bytes, not the extension. A JPEG thumbnail (max 640 px wide) is made with Electron's built-in decoder.

**Image URLs:** when you paste an image URL in the listing form, the image is downloaded once and stored, with a 20 s timeout and a 15 MB cap, both configurable. If downloading fails or caching is off, the original URL is kept and shown directly. This is separate from link previews: **listing and seller page URLs are never fetched**.

Unreferenced image files are removed when their listing or profile is deleted.

## Desktop shell (`src/main`)

- **Security:**
  - The renderer runs with `contextIsolation`, `sandbox` and no `nodeIntegration`, under a strict Content-Security-Policy (no remote scripts, no inline scripts).
  - It is served from a custom `app://thrift/` protocol, and local images come from `thrift-img://`. Both handlers refuse paths outside their folder.
  - The preload script exposes one `invoke(channel, …)` function restricted to an allowlist of channel names, plus event listeners.
  - IPC handlers reject calls from any other origin and return `{ ok, data | error }`, so errors reach the UI as readable messages.
  - Only `http(s)` links can be opened externally.
- **Native notifications** use Electron's `Notification`. Clicking one focuses the window and opens the listing or seller. The AppUserModelID is `com.thriftradar.app` when installed.
- **Timers:** seller reminders are checked 5 s after start and then every 15 minutes.
- **Single instance:** a second launch focuses the existing window.
- **Log:** `thrift-radar.log` in the data folder.

## Renderer (`src/renderer`)

Plain ES modules with no framework and no build step.

- `js/dom.js`: a tiny `h()` element helper.
- `js/api.js`: the IPC wrapper.
- `js/app.js`: hash router, sidebar and live refresh.
- One file per view in `js/views/`, with shared components in `js/components/`.
- Styles: CSS custom properties in `styles/tokens.css` (dark charcoal, brass accent, mono labels).

## Adding a real integration later

The adapter registry (`core/discovery/adapterRegistry.js`) already has a slot per platform. Every platform currently uses `createManualOnlyAdapter`, whose `collect()` throws `NotSupportedError`. A future permitted integration would need to:

1. Implement `collect()` and return raw listing objects.
2. Set the platform's status (`available` → `connected` → `monitoring`).
3. Pass results to `ingest(..., { origin: 'collected' })`.

Classification, dedupe and notifications then work unchanged. See `PLATFORM_RESEARCH.md` for what is actually permitted.

## Tests

- `tests/unit`: `node:test` suites, run **inside Electron's own Node** (`ELECTRON_RUN_AS_NODE`) so they use the exact runtime and SQLite binary the app uses. They cover matching, scoring, ranking and core integration (ingest, dedupe, sellers, profiles, images, notifications, settings, samples, backup/export, migrations), with a temporary data folder per test.
- `tests/e2e/smoke.js`: launches the real app with Playwright against a temporary data folder, clicks through the main flows, restarts the app and checks that the data persisted, and fails on any console error.
