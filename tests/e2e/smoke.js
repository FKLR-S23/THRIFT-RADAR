'use strict';

/**
 * End-to-end smoke test: launches the real Electron app against a throw-away
 * data folder and walks through the main V1 flows in the actual UI, then
 * restarts the app to confirm everything persisted.
 *
 *   npm run test:e2e
 *
 * On Linux CI without a display, run under xvfb:  xvfb-run -a npm run test:e2e
 * Set SCREENSHOT_DIR=<folder> to save screenshots of each step.
 */

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright-core');

const ROOT = path.join(__dirname, '..', '..');
const shotsDir = process.env.SCREENSHOT_DIR || null;
let step = 0;

async function launch(dataDir) {
  const app = await electron.launch({
    executablePath: require('electron'),
    args: [ROOT, `--data-dir=${dataDir}`, ...(process.platform === 'linux' ? ['--no-sandbox'] : [])],
  });
  const win = await app.firstWindow();
  const errors = [];
  win.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  win.on('pageerror', (e) => errors.push(e.message));
  await win.setViewportSize({ width: 1440, height: 900 });
  await win.waitForSelector('.nav a');
  return { app, win, errors };
}

async function shot(win, name) {
  if (!shotsDir) return;
  fs.mkdirSync(shotsDir, { recursive: true });
  await win.screenshot({ path: path.join(shotsDir, `${String(++step).padStart(2, '0')}-${name}.png`) });
}

function ok(msg) {
  console.log(`  ✔ ${msg}`);
}

async function go(win, route) {
  await win.evaluate((r) => { location.hash = `#/${r}`; }, route);
  await win.waitForTimeout(400);
}

(async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'thrift-radar-e2e-'));
  let app;
  try {
    // ---------------------------------------------------------------- run 1
    let ctx = await launch(dataDir);
    app = ctx.app;
    const { win } = ctx;

    const nav = await win.$$eval('.nav a', (as) => as.map((a) => a.textContent.replace(/\d+$/, '').trim()));
    assert.deepEqual(nav, ['For You', 'Recent Listings', 'Algorithm Studio', 'Monitored Sellers', 'Saved Listings', 'Notifications', 'Settings']);
    ok('all seven sections are present');

    await win.waitForSelector('text=Your feed is empty');
    ok('empty For You feed explains manual collection');
    await shot(win, 'empty-feed');

    // Algorithm Studio: default profile exists, create a new profile
    await go(win, 'studio');
    await win.waitForSelector('.studio-item >> text=Japanese Archive');
    ok('default "Japanese Archive" profile seeded');
    await win.click('.view-head >> text=New profile');
    await win.fill('.profile-name-input', 'Workwear Test');
    const brandInput = win.locator('.crit-group', { has: win.locator('.crit-label', { hasText: 'Brands & designers' }) }).locator('input[type=text]');
    await brandInput.fill('Kapital');
    await brandInput.press('Enter');
    await win.waitForSelector('.crit-chip >> text=Kapital');
    await win.click('.studio-editor-head >> text=Create profile');
    await win.waitForSelector('.studio-item >> text=Workwear Test');
    ok('created a new search profile with a brand criterion');

    // live caption test against the saved profile
    await win.fill('.studio-side input[type=text]', 'KAPITAL boro jacket');
    await win.waitForSelector('.test-out .chip >> text=Kapital');
    ok('caption test panel shows matched terms');
    await shot(win, 'studio');

    // Add a listing through the form
    await win.click('.btn-add');
    await win.waitForSelector('.modal');
    await win.fill('.modal input[type=url]', 'https://www.instagram.com/p/E2Etest1/?igsh=abc');
    await win.waitForSelector('.modal .hint >> text=Detected: Instagram');
    await win.fill('.modal input[placeholder^="e.g. Yohji"]', 'Kapital x Yohji Yamamoto asymmetric black jacket');
    await win.fill('.modal textarea[placeholder^="Paste the caption"]', 'Boro patchwork, made in Japan. Size 2.');
    await win.fill('.modal input[placeholder="e.g. 8500"]', '9500');
    await shot(win, 'add-listing');
    await win.click('.modal-foot >> text=Add listing');
    await win.waitForSelector('.toast >> text=Added');
    ok('listing added through the form');

    await go(win, 'for-you');
    await win.waitForSelector('.card');
    const chips = await win.$$eval('.card .chip.profile', (els) => els.map((e) => e.textContent));
    assert.ok(chips.includes('Japanese Archive') && chips.includes('Workwear Test'), `profile chips: ${chips}`);
    const badge = await win.textContent('.card .badge.manual');
    assert.equal(badge.trim().toLowerCase(), 'manual');
    ok('For You shows the listing with both matching profiles and a MANUAL badge');
    await shot(win, 'for-you');

    // duplicate detection in the form
    await win.click('.btn-add');
    await win.fill('.modal input[type=url]', 'instagram.com/p/E2Etest1');
    await win.waitForSelector('.modal .hint >> text=Already in Thrift Radar');
    await win.keyboard.press('Escape');
    await win.waitForTimeout(200);
    if (await win.$('.modal-backdrop')) {
      await win.click('.modal-foot >> text=Discard');
    }
    ok('duplicate URL detected before saving');

    // save from card -> Saved
    await win.click('.card .card-actions .icon-btn[title="Save"]');
    await win.waitForSelector('.toast >> text=Saved');
    await go(win, 'saved');
    await win.waitForSelector('.card >> text=Kapital x Yohji Yamamoto');
    ok('saved listing appears in Saved Listings');

    // detail modal shows posted vs first seen
    await win.click('.card .card-media');
    await win.waitForSelector('.modal .kv >> text=First seen');
    await win.waitForSelector('.modal .detail-scores');
    await shot(win, 'detail');
    await win.keyboard.press('Escape');
    ok('detail view shows timestamps and per-profile score breakdown');

    // notifications inbox
    await go(win, 'notifications');
    await win.waitForSelector('.notif >> text=match');
    ok('notification recorded in the inbox');

    // register a seller
    await go(win, 'sellers');
    await win.click('.view-head >> text=Register seller');
    await win.fill('.modal input[placeholder^="Your name for this seller"]', 'E2E Seller');
    await win.fill('.modal input[type=url]', 'https://www.instagram.com/e2e.seller/');
    await win.click('.modal-foot >> text=Register seller');
    await win.waitForSelector('.seller-card >> text=E2E Seller');
    await win.waitForSelector('.seller-card >> text=Not supported');
    ok('seller registered and shown as manual-only / not automatically monitored');
    await shot(win, 'sellers');

    // settings: sample data
    await go(win, 'settings');
    await win.click('text=Load sample listings');
    await win.waitForSelector('text=Remove sample data');
    ok('sample data can be loaded');

    assert.deepEqual(ctx.errors, [], `console errors: ${ctx.errors.join('\n')}`);
    ok('no console errors');
    await app.close();

    // ---------------------------------------------------------------- run 2
    ctx = await launch(dataDir);
    app = ctx.app;
    await go(ctx.win, 'recent');
    await ctx.win.waitForSelector('.recent-row >> text=Kapital x Yohji Yamamoto');
    const total = await ctx.win.textContent('.toolbar-meta');
    assert.match(total, /^11 listings/);
    await go(ctx.win, 'sellers');
    await ctx.win.waitForSelector('.seller-card >> text=E2E Seller');
    await go(ctx.win, 'studio');
    await ctx.win.waitForSelector('.studio-item >> text=Workwear Test');
    ok('listings, sellers and profiles persist after restarting the app');
    await shot(ctx.win, 'after-restart');
    assert.deepEqual(ctx.errors, []);
    await app.close();
    app = null;
    console.log('\nE2E smoke test passed.');
  } catch (err) {
    console.error('\nE2E smoke test FAILED:', err.message);
    process.exitCode = 1;
  } finally {
    if (app) await app.close().catch(() => {});
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
})();
