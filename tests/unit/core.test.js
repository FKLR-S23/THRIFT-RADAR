'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createCore } = require('../../src/core');
const { inQuietHours } = require('../../src/core/notifications/notifier');
const { makeCore, PNG_1PX } = require('./helpers');

test('first run seeds the default profiles exactly once', () => {
  const t = makeCore();
  try {
    const profiles = t.core.profiles.list();
    assert.deepEqual(profiles.map((p) => [p.name, p.enabled]), [['Japanese Archive', true], ['Avant-garde / Dark', false]]);
    const counts = t.core.listings.counts();
    for (const [key, value] of Object.entries(counts)) assert.equal(value, 0, `empty database count "${key}" is 0`);
    for (const p of profiles) t.core.profiles.remove(p.id);
    t.core.close();
    const again = createCore({ dataDir: t.dataDir });
    assert.equal(again.profiles.list().length, 0, 'deleted defaults are not re-created');
    again.close();
  } finally {
    t.cleanup();
  }
});

test('manual listing: create, dedupe, score, persist after restart', () => {
  const t = makeCore();
  try {
    const res = t.core.listings.create({
      url: 'https://www.instagram.com/p/ABC123/?igsh=share',
      title: 'Yohji Yamamoto asymmetric black wool jacket',
      description: 'AD1999, made in Japan',
      price_amount: '8,500',
      seller_name: '@archive_room',
      posted_at: '2026-12-01T10:00:00Z',
    });
    assert.equal(res.status, 'created');
    const l = t.core.listings.get(res.id);
    assert.equal(l.platform, 'instagram');
    assert.equal(l.origin, 'manual');
    assert.equal(l.currency, 'PHP');
    assert.equal(l.price_amount, 8500);
    assert.equal(l.posted_at, '2026-12-01T10:00:00.000Z');
    assert.ok(l.first_seen_at > l.posted_at, 'first_seen_at is separate from posted_at');
    assert.equal(l.bucket, 'match');
    assert.ok(l.profileScores.length >= 1);

    // same item via a different share link
    const dup = t.core.listings.create({ url: 'instagram.com/p/ABC123', title: 'again' });
    assert.deepEqual([dup.status, dup.id], ['duplicate', res.id]);
    // same item via canonical URL on an unknown site
    const a = t.core.listings.create({ url: 'https://shop.example/item?id=1&utm_source=x', title: 'Shop item' });
    const b = t.core.listings.create({ url: 'https://www.shop.example/item/?id=1', title: 'Shop item' });
    assert.equal(b.status, 'duplicate');
    assert.equal(b.id, a.id);

    t.core.close();
    const reopened = createCore({ dataDir: t.dataDir });
    const after = reopened.listings.get(res.id);
    assert.equal(after.title, 'Yohji Yamamoto asymmetric black wool jacket');
    assert.equal(reopened.listings.query({ view: 'recent' }).total, 2);
    reopened.close();
  } finally {
    t.cleanup();
  }
});

test('feeds: For You tabs, feedback states, saved view and filters', () => {
  const t = makeCore();
  try {
    const { core } = t;
    const strong = core.listings.create({ title: 'Comme des Garçons Homme Plus deconstructed black coat' }).id;
    const weak = core.listings.create({ title: 'ukay find' }).id;
    const excluded = core.listings.create({ title: 'Shein yohji inspired coat', brand: 'Shein' }).id;
    const ids = (q) => core.listings.query(q).items.map((i) => i.id);

    assert.deepEqual(ids({ view: 'forYou', tab: 'matches' }), [strong]);
    assert.deepEqual(ids({ view: 'forYou', tab: 'explore' }), [weak]);
    assert.ok(!ids({ view: 'forYou', tab: 'all' }).includes(excluded), 'excluded never in For You');
    assert.ok(ids({ view: 'recent' }).includes(excluded), 'excluded still visible in Recent');

    core.listings.setSaved(strong, true);
    core.listings.setState(strong, 'archived');
    assert.deepEqual(ids({ view: 'forYou', tab: 'matches' }), []);
    assert.deepEqual(ids({ view: 'saved' }), [strong], 'saved items stay in Saved even when archived');
    assert.ok(!ids({ view: 'recent' }).includes(strong));
    assert.ok(ids({ view: 'recent', includeDismissed: true }).includes(strong));
    core.listings.setState(strong, 'active');
    assert.deepEqual(ids({ view: 'forYou', tab: 'matches' }), [strong]);
    const fb = core.listings.get(strong).feedback.map((f) => f.action);
    assert.deepEqual(fb.sort(), ['archive', 'restore', 'save']);

    assert.throws(() => core.listings.setState(strong, 'deleted'), /Invalid state/);
    assert.deepEqual(ids({ view: 'recent', search: 'deconstructed' }), [strong]);
    assert.deepEqual(ids({ view: 'recent', search: '100%_' }), [], 'LIKE wildcards are escaped');
  } finally {
    t.cleanup();
  }
});

test('profiles: create, edit, duplicate, disable and delete re-score listings', () => {
  const t = makeCore();
  try {
    const { core } = t;
    const id = core.listings.create({ title: 'Kapital boro sashiko jacket' }).id;
    const before = core.listings.get(id);

    const p = core.profiles.create({ name: 'Workwear', criteria: [{ kind: 'brand', value: 'Kapital', priority: 4 }, { kind: 'construction', value: 'boro', priority: 3 }] });
    let l = core.listings.get(id);
    assert.ok(l.overall_score > before.overall_score);
    assert.ok(l.matched_profiles.some((m) => m.name === 'Workwear'));

    const copy = core.profiles.duplicate(p.id);
    assert.equal(copy.name, 'Workwear (copy)');
    assert.equal(copy.enabled, false);
    assert.equal(copy.criteria.length, 2);

    core.profiles.update(p.id, { name: 'Workwear', criteria: [{ kind: 'brand', value: 'Kapital', priority: 1 }] });
    assert.ok(core.listings.get(id).profileScores.find((s) => s.profile_id === p.id).text_score < 30);

    core.profiles.setEnabled(p.id, false);
    l = core.listings.get(id);
    assert.ok(!l.matched_profiles.some((m) => m.name === 'Workwear'));

    core.profiles.remove(p.id);
    assert.ok(!core.profiles.list().some((x) => x.id === p.id));
    assert.throws(() => core.profiles.create({ name: '' }), /name is required/);
    assert.throws(() => core.profiles.create({ name: 'x', criteria: [{ kind: 'nope', value: 'a' }] }), /Unknown criterion/);
  } finally {
    t.cleanup();
  }
});

test('profile preview scores an unsaved draft without storing anything', () => {
  const t = makeCore();
  try {
    const r = t.core.profiles.previewText({ name: 'Draft', criteria: [{ kind: 'brand', value: 'Undercover', priority: 3 }] }, { title: 'UNDERCOVER scab jacket' });
    assert.equal(r.matches[0].value, 'Undercover');
    assert.ok(r.textScore > 0);
    assert.equal(t.core.listings.query({ view: 'recent' }).total, 0);
  } finally {
    t.cleanup();
  }
});

test('images: uploads are stored content-addressed; reference images are cleaned up with their profile', () => {
  const t = makeCore();
  try {
    const { core, dataDir } = t;
    const src = path.join(dataDir, 'pic.png');
    fs.writeFileSync(src, PNG_1PX);
    const bad = path.join(dataDir, 'notes.txt');
    fs.writeFileSync(bad, 'hello');

    const staged = core.images.stageFiles([src, bad]);
    assert.equal(staged[0].ok, true);
    assert.equal(staged[1].ok, false);
    assert.match(staged[0].image.file, /^listings\/[0-9a-f]{2}\/[0-9a-f]{64}\.png$/);

    const id = core.listings.create({ title: 'With image', images: [staged[0].image] }).id;
    assert.equal(core.listings.get(id).images.length, 1);
    assert.throws(() => core.listings.create({ title: 'evil', images: [{ file: '../../etc/passwd' }] }), /not found/);

    const profile = core.profiles.list()[0];
    const added = core.profiles.addReferenceFiles(profile.id, [src], { kind: 'moodboard', note: 'mood' });
    assert.equal(added.results[0].ok, true);
    const again = core.profiles.addReferenceFiles(profile.id, [src]);
    assert.equal(again.results[0].duplicate, true, 'same image is not added twice');
    const ref = core.profiles.get(profile.id).references[0];
    assert.equal(ref.kind, 'moodboard');
    const refAbs = path.join(dataDir, 'images', ref.file);
    assert.ok(fs.existsSync(refAbs));
    core.profiles.remove(profile.id);
    assert.ok(!fs.existsSync(refAbs), 'reference file removed with its profile');

    // deleting the listing removes its image file too
    const listingAbs = path.join(dataDir, 'images', staged[0].image.file);
    assert.ok(fs.existsSync(listingAbs));
    core.listings.remove(id);
    assert.ok(!fs.existsSync(listingAbs));
  } finally {
    t.cleanup();
  }
});

test('image URLs: cached locally when possible, kept as link when download fails or caching is off', async () => {
  let calls = 0;
  const fetchImpl = async (url) => {
    calls += 1;
    if (url.includes('fail')) return { ok: false, status: 403, headers: new Map() };
    return { ok: true, status: 200, headers: new Map([['content-length', String(PNG_1PX.length)]]), arrayBuffer: async () => PNG_1PX };
  };
  const t = makeCore({ fetchImpl });
  try {
    const ok = await t.core.images.stageUrl('https://cdn.example/img.png');
    assert.equal(ok.cached, true);
    assert.equal(ok.image.original_url, 'https://cdn.example/img.png');
    const fail = await t.core.images.stageUrl('https://cdn.example/fail.png');
    assert.equal(fail.cached, false);
    assert.match(fail.error, /403/);
    t.core.settings.update({ images: { cacheRemoteImages: false } });
    const off = await t.core.images.stageUrl('https://cdn.example/img2.png');
    assert.equal(off.cached, false);
    assert.equal(calls, 2, 'no download when caching is off');
    await assert.rejects(t.core.images.stageUrl('file:///etc/passwd'), /http/);
  } finally {
    t.cleanup();
  }
});

test('sellers: registration links listings, honest status, manual checks and reminders', async () => {
  const t = makeCore();
  try {
    const { core } = t;
    const lid = core.listings.create({ url: 'https://www.instagram.com/p/Q1/', title: 'Yohji jacket', seller_name: '@archive.room' }).id;
    const { id, linkedListings } = core.sellers.create({ alias: 'Archive Room', platform: 'instagram', account_url: 'https://www.instagram.com/archive.room/', brands: 'Yohji Yamamoto, Comme des Garçons', aesthetic: 'asymmetric black' });
    assert.equal(linkedListings, 1);
    const s = core.sellers.get(id);
    assert.equal(s.handle, 'archive.room');
    assert.deepEqual(s.brands, ['Yohji Yamamoto', 'Comme des Garçons']);
    assert.deepEqual(s.states, { registered: true, supported: false, monitored: false, manualOnly: true });
    assert.equal(s.listing_count, 1);
    assert.equal(s.last_success_at, null);
    assert.equal(core.listings.get(lid).seller_id, id);

    // new listings with the handle link automatically
    const lid2 = core.listings.create({ url: 'https://www.instagram.com/p/Q2/', title: 'CDG coat', seller_name: 'archive.room' }).id;
    assert.equal(core.listings.get(lid2).seller_id, id);

    assert.throws(() => core.sellers.create({ alias: 'Dup', platform: 'instagram', account_url: 'instagram.com/archive.room' }), /already registered/);
    const check = await core.sellers.checkNow(id);
    assert.equal(check.status, 'manual_only');

    core.sellers.markChecked(id, { listingsFound: 2, note: 'checked stories' });
    const checked = core.sellers.get(id);
    assert.ok(checked.last_success_at);
    assert.equal(checked.checks[0].listings_found, 2);

    core.sellers.remove(id);
    assert.equal(core.listings.get(lid).seller_id, null, 'listings survive seller deletion');
  } finally {
    t.cleanup();
  }
});

test('seller reminders fire once per due period and respect pause', () => {
  let now = new Date('2026-12-01T12:00:00Z');
  const t = makeCore({ now: () => now });
  try {
    const { core } = t;
    const id = core.sellers.create({ alias: 'Due', platform: 'carousell', check_interval_days: 1 }).id;
    core.sellers.create({ alias: 'Paused', platform: 'carousell', monitoring: 'paused', check_interval_days: 1 });
    // sellers are created with the real clock; jump well past the interval
    now = new Date(Date.now() + 2 * 86400000);
    assert.equal(core.notifications.checkSellerReminders(), 1);
    assert.equal(core.notifications.checkSellerReminders(), 0, 'not repeated in the same period');
    const n = core.notifications.list().items[0];
    assert.equal(n.type, 'seller_reminder');
    assert.equal(n.seller_id, id);
    assert.equal(t.delivered.length, 1);
  } finally {
    t.cleanup();
  }
});

test('notifications: thresholds, manual pop-up toggle, sample data never notifies', () => {
  const t = makeCore();
  try {
    const { core, delivered } = t;
    core.listings.create({ title: 'Comme des Garçons Homme Plus deconstructed asymmetric black coat' });
    let items = core.notifications.list().items;
    assert.equal(items.length, 1);
    assert.equal(items[0].type, 'listing_match');
    assert.equal(items[0].relevance_level, 'high');
    assert.equal(delivered.length, 1, 'native pop-up for high matches');
    assert.equal(core.notifications.unreadCount(), 1);

    core.settings.update({ notifications: { nativeForManual: false } });
    core.listings.create({ title: 'Yohji Yamamoto asymmetric black wool jacket made in Japan' });
    assert.equal(core.notifications.list().items.length, 2, 'still recorded in the inbox');
    assert.equal(delivered.length, 1, 'but no pop-up for manual entries');

    core.listings.create({ title: 'ukay find' });
    assert.equal(core.notifications.list().items.length, 2, 'non-matches do not notify');

    core.data.loadSamples();
    assert.equal(core.notifications.list().items.length, 2, 'samples never notify');

    core.notifications.markAllRead();
    assert.equal(core.notifications.unreadCount(), 0);
    const test1 = core.notifications.sendTest();
    assert.equal(test1.native, true);
    assert.equal(core.notifications.clearAll(), 3);
  } finally {
    t.cleanup();
  }
});

test('quiet hours handle ranges over midnight', () => {
  const q = { enabled: true, start: '22:00', end: '08:00' };
  const at = (h, m = 0) => new Date(2026, 0, 1, h, m);
  assert.equal(inQuietHours(q, at(23)), true);
  assert.equal(inQuietHours(q, at(3)), true);
  assert.equal(inQuietHours(q, at(8)), false);
  assert.equal(inQuietHours(q, at(12)), false);
  assert.equal(inQuietHours({ ...q, enabled: false }, at(23)), false);
  assert.equal(inQuietHours({ enabled: true, start: '09:00', end: '17:00' }, at(10)), true);
});

test('settings are validated, merged with defaults and trigger re-scoring', () => {
  const t = makeCore();
  try {
    const { core } = t;
    const id = core.listings.create({ title: 'Yohji Yamamoto coat' }).id;
    assert.equal(core.listings.get(id).bucket, 'match');
    core.settings.update({ scoring: { matchThreshold: 90 }, bogus: { x: 1 } });
    assert.equal(core.settings.get().scoring.matchThreshold, 90);
    assert.equal(core.settings.get().scoring.saturation, 7, 'other defaults kept');
    assert.equal(core.settings.get().bogus, undefined);
    assert.notEqual(core.listings.get(id).bucket, 'match', 'listings re-scored after threshold change');
    assert.throws(() => core.settings.update({ scoring: { matchThreshold: -5 } }), /non-negative/);
  } finally {
    t.cleanup();
  }
});

test('sample data loads and is removed cleanly without touching user data', () => {
  const t = makeCore();
  try {
    const { core } = t;
    const mine = core.listings.create({ title: 'My own listing' }).id;
    const myseller = core.sellers.create({ alias: 'Mine', platform: 'website' }).id;
    const r = core.data.loadSamples();
    assert.equal(r.created, 10);
    assert.throws(() => core.data.loadSamples(), /already loaded/);
    assert.equal(core.data.info().hasSampleData, true);
    assert.equal(core.sellers.list().length, 3);
    const removed = core.data.removeSamples();
    assert.equal(removed.removed, 10);
    assert.equal(core.listings.query({ view: 'recent', includeDismissed: true }).total, 1);
    assert.ok(core.listings.get(mine));
    assert.deepEqual(core.sellers.list().map((s) => s.id), [myseller]);
  } finally {
    t.cleanup();
  }
});

test('backup and JSON export write complete copies', () => {
  const t = makeCore();
  try {
    const { core, dataDir } = t;
    core.listings.create({ title: 'Backup me' });
    const bak = path.join(dataDir, 'backup.sqlite');
    core.data.backupTo(bak);
    const copy = createCore({ dataDir: path.join(dataDir, 'restore-check'), seedDefaults: false });
    copy.close();
    assert.ok(fs.statSync(bak).size > 0);
    const json = path.join(dataDir, 'export.json');
    core.data.exportJson(json);
    const parsed = JSON.parse(fs.readFileSync(json, 'utf8'));
    assert.equal(parsed.tables.listings[0].title, 'Backup me');
    assert.ok(Array.isArray(parsed.tables.search_profiles));
  } finally {
    t.cleanup();
  }
});

test('migrations back up an existing database before upgrading', () => {
  const { openDatabase } = require('../../src/core/db/connection');
  const { migrate } = require('../../src/core/db/migrate');
  const t = makeCore();
  try {
    t.core.listings.create({ title: 'Keep me' });
    t.core.close();
    const db = openDatabase(path.join(t.dataDir, 'thrift-radar.sqlite'));
    const extra = [...require('../../src/core/db/migrations'), { version: 999, name: 'test_add_column', up: 'ALTER TABLE listings ADD COLUMN test_col TEXT;' }];
    const res = migrate(db, { backupDir: path.join(t.dataDir, 'backups'), migrations: extra });
    assert.deepEqual(res.applied, [999]);
    assert.ok(res.backup && fs.existsSync(res.backup));
    assert.equal(db.prepare('SELECT title FROM listings').get().title, 'Keep me');
    db.close();
  } finally {
    t.cleanup();
  }
});
