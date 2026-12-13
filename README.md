# Thrift Radar

A personal, local-first Windows desktop app for collecting, scoring and organising secondhand clothing listings. It is tuned for Japanese archive, avant-garde and niche fashion, and prices default to PHP.

Everything stays on your PC in a local SQLite database. There is no account, server, cloud sync or paid service.

> **Honest scope of V1:** Thrift Radar does **not** collect listings from Instagram, Facebook, Carousell or any other platform by itself. Listings get in when you add them: paste a link, a caption and photos. Sellers you "monitor" are tracked with reminders that you check by hand. The platform dropdown says **"manual only"** next to every platform, and *Settings → Sources & integrations* explains for each one whether a permitted integration might ever be possible. See [`docs/PLATFORM_RESEARCH.md`](docs/PLATFORM_RESEARCH.md).

---

## Contents

1. [What V1 does](#what-v1-does)
2. [Download the installer (no setup needed)](#download-the-installer-no-setup-needed)
3. [Windows setup for development, step by step](#windows-setup-for-development-step-by-step)
4. [First-run checklist (please test these on Windows)](#first-run-checklist-please-test-these-on-windows)
5. [Building the installer](#building-the-installer)
6. [Where your data lives](#where-your-data-lives)
7. [Troubleshooting](#troubleshooting)
8. [Development](#development)
9. [What is not in V1](#what-is-not-in-v1)

---

## What V1 does

| Area | What works |
|---|---|
| **Add listing** (Ctrl+N) | Paste a URL and the platform and listing ID are detected, and duplicates are flagged. Add title, caption, brand, category, size, condition, price (or "PM for price"), seller, posted date and availability. Add photos by file picker, drag-and-drop or image URL. |
| **For You** | Listings ranked by relevance in three tabs: **Matches**, **Worth a look** (weaker or uncertain matches) and **All ranked**. Every card says *why* it scored. Filter by profile, platform, minimum score, max price or availability, plus text search and sorting. |
| **Recent Listings** | Everything in chronological order, grouped by day, showing *Posted* (on the platform) and *First seen* (added to Thrift Radar). |
| **Algorithm Studio** | Search profiles with brands, categories, colours, fabrics, silhouettes, construction details, style tags and keywords, each with a priority (Low / Medium / High / Essential) and its own aliases. Also exclusions, a description, reference images (stored only; see below), enable/disable, duplicate, and a **Test a caption** panel that scores pasted text live. Two profiles are seeded: *Japanese Archive* (on) and *Avant-garde / Dark* (off). |
| **Monitored Sellers** (Ctrl+Shift+N) | Register sellers with platform, account link, brands, aesthetic and notes. Listings are linked automatically, and you get reminders when a manual check is due (default every 3 days). "Mark checked" keeps a log. Each seller states plainly whether it is registered, supported or monitored. |
| **Saved / feedback** | Save, Dislike (hides it and logs the feedback, with no learning), Ignore and Archive. Mark items Sold or Reserved. |
| **Notifications** | An in-app inbox for new matches (score ≥ 40) and native Windows notifications for high-relevance matches (≥ 70), with quiet hours, seller check reminders and a test button. |
| **Data** | Backup with one click, JSON export, an automatic backup before any database upgrade, and sample listings that you load and remove with one button (never loaded on their own). |

Scores are **rule-based and explainable**. No LLM, no machine-learning model and no internet are needed. The details are in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md#scoring).

---

## Download the installer (no setup needed)

You don't need Node.js, Git, Python or Visual Studio for this. GitHub builds the installer on a Windows machine every time this branch changes (workflow: [`.github/workflows/build-windows.yml`](.github/workflows/build-windows.yml)).

1. Open the repository on GitHub and click the **Actions** tab (top of the page, next to *Pull requests*).
2. In the left sidebar, click **Build Windows installer**.
3. Click the newest run with a **green check mark** (its title is the latest commit message).
4. Scroll down to the **Artifacts** section at the bottom of the run page and click **Thrift-Radar-Windows-Installer**. A `.zip` file downloads. You must be signed in to GitHub.
5. Open the `.zip` (right-click → *Extract All…*) and double-click **`Thrift Radar Setup 0.1.0.exe`**.
6. Windows SmartScreen will say *"Windows protected your PC"* because the installer isn't code-signed. Click **More info → Run anyway**.
7. Follow the installer. Afterwards, start **Thrift Radar** from the Start Menu or the Desktop shortcut.

To build a fresh installer without changing the code: **Actions → Build Windows installer → Run workflow** (button on the right) **→ Run workflow**. After about 5–10 minutes the new run turns green, and the artifact appears at the bottom of it. Artifacts are kept for 90 days.

Each run also tests the installer before uploading it: it installs the app silently on GitHub's Windows machine, starts it, and checks that it opens its database.

---

## Windows setup for development, step by step

You only need this section if you want to change the code or run it from source. You need **Node.js 22 or newer** and **Git**. You do **not** need Visual Studio, Python or "build tools": the SQLite driver comes precompiled for Windows.

### 1. Install Node.js (LTS)

Use **either** of these:

- **Installer (simplest):** go to <https://nodejs.org>, download the **LTS** "Windows Installer (.msi)" for x64, and run it with the default options.
  - On the page called *"Tools for Native Modules"*, leave the box **unchecked**. Thrift Radar doesn't need it.
- **winget** (built into Windows 10/11). Open **PowerShell** and run:

  ```bash
  winget install OpenJS.NodeJS.LTS
  ```

Then **close every PowerShell/Terminal window and open a new one**, so it sees the new `PATH`. Check the install:

```bash
node -v
```

This should print `v22.x.x` or higher (v24 is fine).

```bash
npm -v
```

### 2. Install Git for Windows

Download it from <https://git-scm.com/download/win> (default options are fine), or run:

```bash
winget install Git.Git
```

Open a new terminal and check:

```bash
git --version
```

### 3. Get the code

The repository is private. The first time, Git opens a browser window asking you to sign in to GitHub; that's expected.

```bash
cd $HOME\Documents
```

```bash
git clone https://github.com/FKLR-S23/THRIFT-RADAR.git
```

```bash
cd THRIFT-RADAR
```

```bash
git checkout claude/magical-fermi-qw1oos
```

*Already cloned it before?* Then run `git fetch origin`, then `git checkout claude/magical-fermi-qw1oos`, then `git pull`.

### 4. Install dependencies

```bash
npm install
```

This downloads Electron (about 100–150 MB) and takes 1–3 minutes. Warnings are normal. It should finish without `ERR!` lines.

> **"running scripts is disabled on this system"?** PowerShell's default policy is blocking `npm.ps1`. Pick one:
> - use **Command Prompt** (`cmd.exe`) instead of PowerShell for all the commands in this README, **or**
> - type `npm.cmd` instead of `npm` (for example `npm.cmd install`), **or**
> - allow locally created scripts for your user only: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`

### 5. Start the app

```bash
npm start
```

The Thrift Radar window opens. Close it as you would any window. Run `npm start` again from the same folder whenever you want to use it, or build the installer (below) for a normal Start Menu app.

### 6. Run the tests (optional, recommended once)

```bash
npm test
```

This runs 31 unit and integration tests. They all passed on Linux.

```bash
npm run test:e2e
```

This opens a real Thrift Radar window for about 20 seconds and clicks through the app by itself, using a temporary data folder (your real data is not touched). Don't use the mouse in that window while it runs. Because it adds a high-relevance listing, **a Windows notification may pop up**, which is expected.

---

## First-run checklist (please test these on Windows)

The app was developed and tested in a Linux container. These steps check the parts that are specific to Windows or untested there (see also [What could not be tested](#what-could-not-be-tested-on-linux)).

1. **Settings → Data → Load sample listings.** *For You → Matches* should fill with sample cards, each with a score and a "why" line.
2. **Settings → Notifications → Send test notification.** A Windows notification should appear in the bottom-right corner.
   - If nothing appears while running from `npm start`, check *Windows Settings → System → Notifications* and make sure Do Not Disturb / Focus is off. Development builds sometimes lack the Start Menu registration Windows wants; the **installed** build (next section) registers it properly.
   - The in-app inbox works either way.
3. **Add listing (Ctrl+N).** Paste an Instagram post link. The platform should switch to *Instagram — manual only*, and the listing ID should be detected.
   - Drag a photo from **File Explorer** onto the dropzone, and also try **Choose files…**.
   - Save it. A toast shows its relevance score.
4. **Algorithm Studio.** Change a priority or add a brand, then **Save**. You'll see "all listings re-scored".
   - Paste a caption into *Test a caption* and see the live score.
   - Add a reference image (stored only; it does not affect scores in V1).
5. **Monitored Sellers → Register seller.** Click *open account*; it should open in your default browser. Then use **Mark checked**.
6. **Settings → Data → Back up database…** and **Export as JSON…** open Windows *Save* dialogs. Check that the files are written.
7. **Settings → Data → Open data folder** opens Explorer at `%APPDATA%\Thrift Radar`.
8. Close and reopen the app. Everything should still be there.
9. When you're done testing, **Remove sample data**. Your own listings are kept.

---

## Building the installer

```bash
npm run dist
```

This produces `dist\Thrift Radar Setup 0.1.0.exe`. Run it to install Thrift Radar for your Windows user only, with Start Menu and Desktop shortcuts. Admin rights are not needed.

- The installer is **not code-signed**, so Windows SmartScreen will warn: *"Windows protected your PC"*. Click **More info → Run anyway**. That is expected for a personal, unsigned app.
- Uninstalling (*Settings → Apps*) **keeps** your data folder. Delete `%APPDATA%\Thrift Radar` yourself if you ever want it gone.
- `npm run dist:dir` builds an unpacked app in `dist\win-unpacked\` (run `Thrift Radar.exe`) without an installer. It's quicker for trying a build.
- Nothing is uploaded anywhere: publishing is turned off in the build config (`"publish": null`).

The packaged app and the `npm start` version use **the same data folder**.

---

## Where your data lives

Everything is in **`%APPDATA%\Thrift Radar\`**. Paste that into the Explorer address bar, or use *Settings → Data → Open data folder*.

| Path | Contents |
|---|---|
| `thrift-radar.sqlite` (+ `-wal`, `-shm`) | The database: listings, sellers, profiles, notifications, settings |
| `images\listings\`, `images\references\` | Your listing photos and reference images, plus thumbnails |
| `backups\` | Automatic copies made before a database upgrade |
| `thrift-radar.log` | The app log. Look here if something goes wrong |

Backups made with *Back up database…* are a single, self-contained `.sqlite` file. To restore one:

1. Close the app.
2. Move the current `thrift-radar.sqlite` and its `-wal`/`-shm` files (if present) into another folder together, so nothing is lost.
3. Copy the backup into the data folder and name it `thrift-radar.sqlite`.

Images are not inside the database, so copy the `images` folder too if you're moving to another PC.

---

## Troubleshooting

| Problem | Fix |
|---|---|
| `node` or `npm` is "not recognized" | Open a **new** terminal after installing Node.js. If it still fails, sign out and back in, or reinstall Node.js with "Add to PATH" left on (the default). |
| `running scripts is disabled on this system` | See the note in [step 4](#4-install-dependencies). |
| `npm install` mentions `gyp` / Python / Visual Studio | It shouldn't: the SQLite driver ships precompiled. Check `node -v` is **22 or newer** and that you installed the **x64** Node.js. Then delete the `node_modules` folder and run `npm install` again. |
| Electron download fails during `npm install` | Usually a network or antivirus hiccup. Run `npm install` again. |
| Window opens but is blank, or the app won't start | Look at `%APPDATA%\Thrift Radar\thrift-radar.log`. A startup error is also shown in a dialog. |
| Nothing happens when starting it a second time | Thrift Radar allows one instance; it focuses the window that's already open (check the taskbar). |
| Want to start completely fresh | Close the app and **rename** (don't delete) `%APPDATA%\Thrift Radar` to something like `Thrift Radar.old`. Next start creates a new, empty database with the default profiles. |

---

## Development

```text
src/
  core/        All app logic, plain Node.js with no Electron imports (database, scoring, discovery, notifications)
  main/        Electron main process: window, menus, IPC, protocols, native notifications
  renderer/    UI: vanilla HTML/CSS/ES modules (no framework, no bundler)
tests/
  unit/        node:test suites for src/core (run inside Electron's Node)
  e2e/         Playwright smoke test that drives the real app
scripts/       Test runner, icon generator
docs/          Architecture, decisions, platform research, roadmap
```

| Command | Does |
|---|---|
| `npm start` | Run the app |
| `npm test` | Unit and integration tests |
| `npm run test:e2e` | End-to-end UI test (opens a window) |
| `npm run test:all` | Both |
| `npm run dist` | Windows installer → `dist\` |
| `npm run dist:dir` | Unpacked Windows build → `dist\win-unpacked\` |
| `npm run icon` | Regenerate `build/icon.png` |

You can point the app at a different data folder with `npm start -- --data-dir=C:\path\to\folder` or the `THRIFT_RADAR_DATA_DIR` environment variable. This is handy for experimenting without touching your real data.

More reading:

- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md): modules, data flow, schema, scoring, security
- [`docs/DECISIONS.md`](docs/DECISIONS.md): every decision made on your behalf, and why
- [`docs/PLATFORM_RESEARCH.md`](docs/PLATFORM_RESEARCH.md): what each platform permits
- [`docs/ROADMAP.md`](docs/ROADMAP.md): what's next

### What could not be tested on Linux

Development and automated testing happened in a Linux container (headless, under `xvfb`). The following are **untested on real Windows**:

- **Native Windows notifications.** Linux has no notification daemon in that container. Electron's code path is the same, but whether toasts appear from `npm start` (development) vs the installed app depends on Windows' app registration; see the checklist above.
- **The NSIS installer.** The unpacked Windows build was cross-packaged successfully on Linux, but the installer step needs Windows (or Wine), so it was never built or run.
- **Windows-specific UI paths:** the native Open/Save dialogs, drag-and-drop from File Explorer, *Open data folder*, and opening links in your default browser.
- **Loading the prebuilt Windows SQLite binary.** It is the official prebuilt shipped with `better-sqlite3`, and the same mechanism was verified on Linux in both dev and packaged mode.
- **Fonts and HiDPI rendering.** The UI uses system fonts (Segoe UI on Windows), so spacing may differ slightly from the Linux screenshots.

---

## What is not in V1

- **No automatic collection** from any platform, no scraping and no link previews. Listing and seller URLs are parsed locally and never fetched. The app's only network activity is images: when *you* paste an image URL it is downloaded once and stored locally. If caching is turned off or the download fails, the image is shown from its original address. Links you click open in your normal browser.
- **Reference images do not influence scores.** They're stored, labelled and shown in the Studio, ready for a future image-similarity stage. The image stage currently reports "not available".
- **No currency conversion.** Prices are stored in the currency you enter (PHP by default). The max-price filter compares raw amounts.
- **No learning from feedback.** Dislike/Ignore hide the listing and are logged for later.
- No messaging integrations (Telegram, Discord, Messenger, Instagram DMs), by design.

See [`docs/ROADMAP.md`](docs/ROADMAP.md) for what's planned and what's possible.
