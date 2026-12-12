'use strict';

/**
 * THRIFT RADAR core — composes the independent modules into one application
 * API. Contains NO Electron code: the desktop shell (src/main) injects the
 * few platform services it needs (thumbnailer, fetch, native notifications).
 *
 *   Listing database ......... repositories/listings.js
 *   Search profile manager ... repositories/profiles.js
 *   Discovery engine ......... discovery/* (ingest, adapters, URL parsing)
 *   Classification engine .... classification/* (+ recommendation/ranker.js)
 *   Notification system ...... notifications/notifier.js + repositories/notifications.js
 *   Image storage ............ storage/images.js
 */

const fs = require('node:fs');
const path = require('node:path');

const { openDatabase } = require('./db/connection');
const { migrate, currentVersion } = require('./db/migrate');
const { createEventBus } = require('./events');
const { createSettingsRepo } = require('./repositories/settings');
const { createListingsRepo, USER_STATES } = require('./repositories/listings');
const { createSellersRepo } = require('./repositories/sellers');
const { createProfilesRepo, REFERENCE_KINDS } = require('./repositories/profiles');
const { createNotificationsRepo } = require('./repositories/notifications');
const { createFeedbackRepo } = require('./repositories/feedback');
const { createAdapterRegistry } = require('./discovery/adapterRegistry');
const { createIngest } = require('./discovery/ingest');
const { normalizeListingInput } = require('./discovery/listingInput');
const { detectPlatform, canonicalizeUrl, extractSourceId } = require('./discovery/urls');
const { createImageStage } = require('./classification/imageStage');
const { createClassificationService } = require('./classification/service');
const { ALL_KINDS, POSITIVE_KINDS, EXCLUDE_KINDS, KIND_LABELS, PRIORITIES } = require('./classification/criteria');
const vocabulary = require('./classification/vocabulary');
const { createNotifier } = require('./notifications/notifier');
const { createImageStore } = require('./storage/images');
const { DEFAULT_PROFILES } = require('./seed/defaultProfiles');
const { SAMPLE_SELLERS, SAMPLE_LISTINGS, sampleSvg, hoursAgo } = require('./seed/sampleListings');
const { nowIso, ValidationError, NotFoundError, isHttpUrl } = require('./util');

const MAX_IMAGES_PER_LISTING = 12;
const FEEDBACK_FOR_STATE = { active: 'restore', disliked: 'dislike', ignored: 'ignore', archived: 'archive' };

function createCore({
  dataDir,
  thumbnailer = null,
  fetchImpl = globalThis.fetch,
  deliverNative = null,
  log = () => {},
  now = () => new Date(),
  seedDefaults = true,
} = {}) {
  if (!dataDir) throw new Error('dataDir is required');
  fs.mkdirSync(dataDir, { recursive: true });
  const dbPath = path.join(dataDir, 'thrift-radar.sqlite');
  const db = openDatabase(dbPath);
  const migration = migrate(db, { backupDir: path.join(dataDir, 'backups'), log });

  const events = createEventBus(log);
  const settingsRepo = createSettingsRepo(db);
  const getSettings = () => settingsRepo.getAll();
  const listingsRepo = createListingsRepo(db);
  const sellersRepo = createSellersRepo(db);
  const profilesRepo = createProfilesRepo(db);
  const notificationsRepo = createNotificationsRepo(db);
  const feedbackRepo = createFeedbackRepo(db);
  const adapters = createAdapterRegistry();
  adapters.syncSources(db);

  const initialSettings = getSettings();
  const images = createImageStore({
    rootDir: path.join(dataDir, 'images'),
    thumbnailer,
    fetchImpl,
    maxBytes: initialSettings.images.maxDownloadMB * 1024 * 1024,
  });
  const imageStage = createImageStage();
  const { ingest } = createIngest({ db, listingsRepo, sellersRepo, events, getSettings });
  const classification = createClassificationService({ db, listingsRepo, profilesRepo, sellersRepo, getSettings, imageStage, events });
  const notifier = createNotifier({ notificationsRepo, listingsRepo, sellersRepo, getSettings, deliverNative, now });

  events.on('listing:classified', ({ id, isNew }) => {
    if (!isNew) return;
    const res = notifier.onListingClassified(id);
    if (res.inbox) events.emit('notification:created', { id: res.notificationId, type: 'listing_match' });
  });

  // ---- first-run seeding ---------------------------------------------------
  if (seedDefaults && !settingsRepo.getFlag('seeded_default_profiles')) {
    if (!profilesRepo.hasAny()) {
      for (const p of DEFAULT_PROFILES) profilesRepo.create(p);
    }
    settingsRepo.setFlag('seeded_default_profiles', true);
  }

  // ---- helpers ---------------------------------------------------------------
  function isFileReferenced(rel) {
    return Boolean(
      db
        .prepare(`SELECT 1 FROM listing_images WHERE file = @f OR thumb_file = @f
          UNION SELECT 1 FROM reference_images WHERE file = @f OR thumb_file = @f LIMIT 1`)
        .get({ f: rel })
    );
  }

  function cleanupImages(rows) {
    const files = [];
    for (const r of rows) files.push(r.file, r.thumb_file);
    return images.removeUnreferenced(files, isFileReferenced);
  }

  /** Validates image references coming from the UI (must be files inside the store, or http URLs). */
  function validateImageRefs(list) {
    if (!Array.isArray(list)) return [];
    if (list.length > MAX_IMAGES_PER_LISTING) throw new ValidationError(`At most ${MAX_IMAGES_PER_LISTING} images per listing`);
    return list.map((img) => {
      const out = { file: null, thumb_file: null, original_url: null, sha256: null, mime: null, width: null, height: null };
      if (img.file) {
        const abs = images.resolve(img.file);
        if (!abs || !fs.existsSync(abs) || !/^(listings|samples)\//.test(img.file)) throw new ValidationError('Image file not found in the image store');
        out.file = img.file;
        if (img.thumb_file && images.resolve(img.thumb_file) && fs.existsSync(images.resolve(img.thumb_file))) out.thumb_file = img.thumb_file;
        out.sha256 = img.sha256 || null;
        out.mime = img.mime || null;
        out.width = Number(img.width) || null;
        out.height = Number(img.height) || null;
      }
      if (img.original_url) {
        if (!isHttpUrl(img.original_url)) throw new ValidationError('Image URL must be http(s)');
        out.original_url = String(img.original_url).slice(0, 2000);
      }
      if (!out.file && !out.original_url) throw new ValidationError('Empty image entry');
      return out;
    });
  }

  function touchChanged(scope) {
    events.emit('data:changed', { scope });
  }

  // ---- listings ------------------------------------------------------------
  const listings = {
    query(q) {
      return listingsRepo.query(q, getSettings().scoring);
    },
    get(id) {
      const l = listingsRepo.get(id);
      if (!l) throw new NotFoundError('Listing not found');
      return {
        ...l,
        images: listingsRepo.getImages(id),
        profileScores: listingsRepo.getProfileScores(id),
        feedback: feedbackRepo.forListing(id),
        seller: l.seller_id ? sellersRepo.get(l.seller_id) : null,
        imageAnalysis: { available: imageStage.available, reason: imageStage.reason },
      };
    },
    /** Manual entry. Returns { status: 'created'|'duplicate', id }. */
    create(input) {
      const imgs = validateImageRefs(input.images || []);
      const res = ingest(input, { origin: 'manual', images: imgs });
      touchChanged('listings');
      return res;
    },
    update(id, input) {
      const existing = listingsRepo.get(id);
      if (!existing) throw new NotFoundError('Listing not found');
      const patch = normalizeListingInput(input, { partial: true, defaultCurrency: getSettings().general.currency });
      if ('canonical_url' in patch || 'source_listing_id' in patch) {
        const dup = listingsRepo.findDuplicate(
          {
            platform: patch.platform ?? existing.platform,
            source_listing_id: patch.source_listing_id ?? existing.source_listing_id,
            canonical_url: patch.canonical_url ?? existing.canonical_url,
          },
          id
        );
        if (dup) throw new ValidationError(`Another listing (#${dup.id}) already has this URL`);
      }
      if ('seller_name' in patch && !('seller_id' in patch) && patch.seller_name !== existing.seller_name) {
        patch.seller_id = sellersRepo.findByName(patch.platform ?? existing.platform, patch.seller_name);
      }
      let removed = [];
      db.transaction(() => {
        listingsRepo.update(id, patch);
        if (Array.isArray(input.images)) removed = listingsRepo.replaceImages(id, validateImageRefs(input.images));
      })();
      cleanupImages(removed);
      events.emit('listing:updated', { id });
      touchChanged('listings');
      return listings.get(id);
    },
    remove(id) {
      const imgs = listingsRepo.remove(id);
      cleanupImages(imgs);
      touchChanged('listings');
      return true;
    },
    setState(id, state) {
      if (!USER_STATES.includes(state)) throw new ValidationError('Invalid state');
      const l = listingsRepo.get(id);
      if (!l) throw new NotFoundError('Listing not found');
      listingsRepo.setUserState(id, state);
      feedbackRepo.record(id, FEEDBACK_FOR_STATE[state], { score: l.overall_score, profileIds: l.matched_profiles.map((p) => p.id) });
      touchChanged('listings');
      return listingsRepo.get(id);
    },
    setSaved(id, saved) {
      const l = listingsRepo.get(id);
      if (!l) throw new NotFoundError('Listing not found');
      listingsRepo.setSaved(id, saved);
      feedbackRepo.record(id, saved ? 'save' : 'unsave', { score: l.overall_score, profileIds: l.matched_profiles.map((p) => p.id) });
      touchChanged('listings');
      return listingsRepo.get(id);
    },
    setAvailability(id, availability) {
      listings.update(id, { availability });
      return listingsRepo.get(id);
    },
    /** Lightweight check while typing a URL in the form (no network). */
    inspectUrl(url, platform) {
      if (!url) return { valid: false };
      const p = platform || detectPlatform(url);
      if (!p) return { valid: false };
      const record = { platform: p, canonical_url: canonicalizeUrl(url), source_listing_id: extractSourceId(p, url) };
      const dup = listingsRepo.findDuplicate(record);
      return { valid: true, platform: p, detectedPlatform: detectPlatform(url), canonicalUrl: record.canonical_url, sourceListingId: record.source_listing_id, duplicateOf: dup ? dup.id : null };
    },
    counts() {
      return listingsRepo.counts();
    },
  };

  // ---- images (staging for forms) -------------------------------------------
  const imageApi = {
    stageFiles(paths, subdir = 'listings') {
      const results = [];
      for (const p of (paths || []).slice(0, MAX_IMAGES_PER_LISTING)) {
        try {
          results.push({ ok: true, image: images.storeFromFile(p, { subdir }) });
        } catch (err) {
          results.push({ ok: false, path: p, error: err.message });
        }
      }
      return results;
    },
    /**
     * Prepares an image given by URL. With caching on (default) the image is
     * downloaded once and kept locally; otherwise only the URL is stored.
     */
    async stageUrl(url) {
      if (!isHttpUrl(url)) throw new ValidationError('Image URL must start with http:// or https://');
      if (!getSettings().images.cacheRemoteImages) return { cached: false, image: { original_url: url } };
      try {
        const stored = await images.storeFromUrl(url, { subdir: 'listings' });
        return { cached: true, image: stored };
      } catch (err) {
        return { cached: false, image: { original_url: url }, error: err.message };
      }
    },
    resolve: (rel) => images.resolve(rel),
  };

  // ---- sellers -------------------------------------------------------------
  function decorateSeller(s) {
    if (!s) return s;
    const adapter = adapters.get(s.platform);
    const ref = Date.parse(s.last_checked_at || s.created_at);
    const nextDue = new Date(ref + s.check_interval_days * 86400000).toISOString();
    return {
      ...s,
      platform_name: adapter.name,
      source_status: adapter.status,
      collection_method: adapter.capabilities.collectSellerListings ? 'Automatic' : 'Manual entry',
      automation_note: adapter.automationNote,
      states: {
        registered: true,
        supported: Boolean(adapter.capabilities.collectSellerListings),
        monitored: adapter.status === 'monitoring' && s.monitoring === 'active',
        manualOnly: adapter.status === 'manual_only',
      },
      next_check_due_at: nextDue,
      check_overdue: s.monitoring === 'active' && Date.parse(nextDue) <= now().getTime(),
    };
  }

  const sellers = {
    list: () => sellersRepo.list().map(decorateSeller),
    get(id) {
      const s = sellersRepo.get(id);
      if (!s) throw new NotFoundError('Seller not found');
      return { ...decorateSeller(s), checks: sellersRepo.checks(id) };
    },
    create(input) {
      const id = sellersRepo.create(input, { defaultInterval: getSettings().sellers.defaultCheckIntervalDays });
      // Link existing listings that carry this seller's handle/alias on the same platform.
      const s = sellersRepo.get(id);
      const names = [s.alias, s.handle].filter(Boolean).map((n) => n.toLowerCase());
      const linked = db
        .prepare(`UPDATE listings SET seller_id = @id WHERE seller_id IS NULL AND platform = @platform
          AND lower(trim(replace(seller_name, '@', ''))) IN (${names.map((_, i) => `@n${i}`).join(',') || "''"})`)
        .run({ id, platform: s.platform, ...Object.fromEntries(names.map((n, i) => [`n${i}`, n])) }).changes;
      if (linked) classification.rescoreAll({ sellerId: id });
      touchChanged('sellers');
      return { id, linkedListings: linked };
    },
    update(id, input) {
      sellersRepo.update(id, input, { defaultInterval: getSettings().sellers.defaultCheckIntervalDays });
      classification.rescoreAll({ sellerId: id }); // seller context may have changed
      touchChanged('sellers');
      return sellers.get(id);
    },
    setMonitoring(id, monitoring) {
      sellersRepo.setMonitoring(id, monitoring);
      touchChanged('sellers');
      return sellers.get(id);
    },
    remove(id) {
      const ids = db.prepare('SELECT id FROM listings WHERE seller_id = ?').pluck().all(id);
      sellersRepo.remove(id);
      for (const lid of ids) classification.classifyOne(lid);
      touchChanged('sellers');
      return { unlinkedListings: ids.length };
    },
    markChecked(id, { note = '', listingsFound = 0 } = {}) {
      sellersRepo.recordCheck(id, { method: 'manual', status: 'success', note, listingsFound });
      touchChanged('sellers');
      return sellers.get(id);
    },
    /** Asks the platform adapter to collect. In V1 every adapter is manual-only and says so. */
    async checkNow(id) {
      const s = sellersRepo.get(id);
      if (!s) throw new NotFoundError('Seller not found');
      const adapter = adapters.get(s.platform);
      if (!adapter.capabilities.collectSellerListings) {
        return { status: 'manual_only', message: `${adapter.name} is manual-only. Open the account, add new listings by hand, then use “Mark as checked”.` };
      }
      // Future: const found = await adapter.collectSellerListings(s); found.forEach((l) => ingest(l, { origin: 'collected' }));
      return { status: 'not_implemented' };
    },
  };

  // ---- profiles (Algorithm Studio) --------------------------------------------
  const profiles = {
    list: () => profilesRepo.list(),
    get(id) {
      const p = profilesRepo.get(id);
      if (!p) throw new NotFoundError('Profile not found');
      return p;
    },
    create(input) {
      const id = profilesRepo.create(input);
      classification.rescoreAll();
      touchChanged('profiles');
      return profilesRepo.get(id);
    },
    update(id, input) {
      profilesRepo.update(id, input);
      classification.rescoreAll();
      touchChanged('profiles');
      return profilesRepo.get(id);
    },
    setEnabled(id, enabled) {
      profilesRepo.setEnabled(id, enabled);
      classification.rescoreAll();
      touchChanged('profiles');
      return profilesRepo.get(id);
    },
    duplicate(id) {
      const newId = profilesRepo.duplicate(id);
      touchChanged('profiles');
      return profilesRepo.get(newId); // duplicates start disabled: no rescore needed
    },
    remove(id) {
      const refs = profilesRepo.remove(id);
      cleanupImages(refs);
      classification.rescoreAll();
      touchChanged('profiles');
      return true;
    },
    reorder(ids) {
      profilesRepo.reorder(ids.map(Number));
      touchChanged('profiles');
      return profilesRepo.list();
    },
    addReferenceFiles(profileId, paths, { kind = 'garment', note = '' } = {}) {
      if (!profilesRepo.get(profileId)) throw new NotFoundError('Profile not found');
      const results = [];
      for (const p of (paths || []).slice(0, 50)) {
        try {
          const stored = images.storeFromFile(p, { subdir: 'references' });
          const r = profilesRepo.addReference(profileId, stored, { kind, note });
          results.push({ ok: true, id: r.id, duplicate: r.duplicate });
        } catch (err) {
          results.push({ ok: false, path: p, error: err.message });
        }
      }
      touchChanged('profiles');
      return { results, profile: profilesRepo.get(profileId) };
    },
    updateReference(refId, patch) {
      profilesRepo.updateReference(refId, patch || {});
      touchChanged('profiles');
      return true;
    },
    removeReference(refId) {
      const row = profilesRepo.removeReference(refId);
      cleanupImages([row]);
      touchChanged('profiles');
      return true;
    },
    previewText: (draft, sample) => classification.previewText(draft || {}, sample || {}),
    rescoreAll: () => classification.rescoreAll(),
    meta: () => ({
      kinds: ALL_KINDS,
      positiveKinds: POSITIVE_KINDS,
      excludeKinds: EXCLUDE_KINDS,
      kindLabels: KIND_LABELS,
      priorities: PRIORITIES,
      referenceKinds: REFERENCE_KINDS,
      suggestions: vocabulary.suggestions(),
      vocabulary: vocabulary.VOCABULARY,
      kindToGroup: vocabulary.KIND_TO_GROUP,
      imageAnalysis: { available: imageStage.available, reason: imageStage.reason },
    }),
  };

  // ---- notifications ---------------------------------------------------------
  const notifications = {
    list: (q) => notificationsRepo.list(q),
    unreadCount: () => notificationsRepo.unreadCount(),
    markRead(id) {
      notificationsRepo.markRead(id);
      touchChanged('notifications');
      return true;
    },
    markAllRead() {
      notificationsRepo.markAllRead();
      touchChanged('notifications');
      return true;
    },
    remove(id) {
      notificationsRepo.remove(id);
      touchChanged('notifications');
      return true;
    },
    clearAll() {
      const n = notificationsRepo.clearAll();
      touchChanged('notifications');
      return n;
    },
    sendTest() {
      const r = notifier.sendTest();
      touchChanged('notifications');
      return r;
    },
    checkSellerReminders() {
      const ids = notifier.checkSellerReminders();
      if (ids.length) {
        for (const id of ids) events.emit('notification:created', { id, type: 'seller_reminder' });
        touchChanged('notifications');
      }
      return ids.length;
    },
    get: (id) => notificationsRepo.get(id),
  };

  // ---- settings ----------------------------------------------------------------
  const settings = {
    get: getSettings,
    update(patch) {
      const before = JSON.stringify(getSettings().scoring);
      const next = settingsRepo.update(patch);
      images.setMaxBytes(next.images.maxDownloadMB * 1024 * 1024);
      if (JSON.stringify(next.scoring) !== before) classification.rescoreAll();
      touchChanged('settings');
      return next;
    },
  };

  // ---- data management -----------------------------------------------------------
  const data = {
    info() {
      return {
        dataDir,
        dbPath,
        imagesDir: images.rootDir,
        schemaVersion: currentVersion(db),
        lastMigrationBackup: migration.backup,
        counts: listingsRepo.counts(),
        sellers: db.prepare('SELECT COUNT(*) FROM sellers').pluck().get(),
        profiles: db.prepare('SELECT COUNT(*) FROM search_profiles').pluck().get(),
        notifications: db.prepare('SELECT COUNT(*) FROM notifications').pluck().get(),
        hasSampleData: listingsRepo.idsByOrigin('sample').length > 0,
      };
    },
    /** Consistent copy of the whole database (VACUUM INTO). */
    backupTo(filePath) {
      if (fs.existsSync(filePath)) fs.unlinkSync(filePath); // the user confirmed overwrite in the save dialog
      db.prepare('VACUUM INTO ?').run(filePath);
      return filePath;
    },
    /** Human-readable JSON export of all records (images are referenced by path, not embedded). */
    exportJson(filePath) {
      const tables = ['sources', 'sellers', 'seller_checks', 'listings', 'listing_images', 'search_profiles', 'profile_criteria',
        'listing_profile_scores', 'feedback', 'notifications', 'settings'];
      const out = { app: 'Thrift Radar', exportedAt: nowIso(), schemaVersion: currentVersion(db), imagesDir: images.rootDir, tables: {} };
      for (const t of tables) out.tables[t] = db.prepare(`SELECT * FROM ${t}`).all();
      out.tables.reference_images = db
        .prepare('SELECT id, profile_id, file, thumb_file, sha256, mime, width, height, kind, note, created_at FROM reference_images')
        .all();
      fs.writeFileSync(filePath, JSON.stringify(out, null, 2));
      return filePath;
    },
    loadSamples() {
      if (listingsRepo.idsByOrigin('sample').length) throw new ValidationError('Sample listings are already loaded');
      const sellerIds = SAMPLE_SELLERS.map((s) => {
        try {
          return sellersRepo.create({ ...s, monitoring: 'paused' });
        } catch {
          return null;
        }
      });
      settingsRepo.setFlag('sample_seller_ids', sellerIds.filter(Boolean));
      let created = 0;
      for (const s of SAMPLE_LISTINGS) {
        const stored = images.storeBuffer(Buffer.from(sampleSvg(s.shape, s.fill, s.label)), { subdir: 'samples', allowSvg: true });
        const res = ingest(
          {
            platform: s.platform,
            title: s.title,
            description: s.description,
            brand: s.brand,
            category: s.category,
            size: s.size,
            price_amount: s.price_amount,
            currency: s.currency || 'PHP',
            seller_id: s.seller === null ? null : sellerIds[s.seller],
            seller_name: s.seller_name || '',
            posted_at: hoursAgo(s.posted),
            availability: s.availability || 'available',
            notes: 'Sample listing — fictional data for trying out the app.',
          },
          { origin: 'sample', images: [stored], firstSeenAt: hoursAgo(Math.max(0, s.posted - 1)) }
        );
        if (res.status === 'created') created += 1;
      }
      touchChanged('listings');
      return { created };
    },
    removeSamples() {
      const ids = listingsRepo.idsByOrigin('sample');
      const imgs = [];
      db.transaction(() => {
        for (const id of ids) imgs.push(...listingsRepo.remove(id));
        for (const sid of settingsRepo.getFlag('sample_seller_ids') || []) {
          const left = db.prepare('SELECT COUNT(*) FROM listings WHERE seller_id = ?').pluck().get(sid);
          if (left === 0) db.prepare('DELETE FROM sellers WHERE id = ?').run(sid);
        }
        settingsRepo.setFlag('sample_seller_ids', []);
      })();
      cleanupImages(imgs);
      touchChanged('listings');
      return { removed: ids.length };
    },
  };

  return {
    db,
    events,
    listings,
    images: imageApi,
    sellers,
    profiles,
    notifications,
    settings,
    data,
    platforms: () => adapters.list(),
    close() {
      try {
        db.pragma('wal_checkpoint(TRUNCATE)');
      } catch {
        /* ignore */
      }
      db.close();
    },
  };
}

module.exports = { createCore };
