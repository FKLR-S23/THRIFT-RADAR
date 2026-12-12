'use strict';

const { nowIso } = require('../util');
const { getPlatform } = require('../discovery/platforms');

/**
 * Notification rules. Decides WHAT deserves a notification and writes it to
 * the in-app inbox; actual Windows (native) delivery is injected by the
 * desktop shell via `deliverNative`, so the rules stay testable and a future
 * mobile/push channel can be added without touching them.
 */

function minutes(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ''));
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** True when `date` (local time) falls inside quiet hours (handles ranges over midnight). */
function inQuietHours(quiet, date = new Date()) {
  if (!quiet || !quiet.enabled) return false;
  const start = minutes(quiet.start);
  const end = minutes(quiet.end);
  if (start === null || end === null || start === end) return false;
  const now = date.getHours() * 60 + date.getMinutes();
  return start < end ? now >= start && now < end : now >= start || now < end;
}

function createNotifier({ notificationsRepo, listingsRepo, sellersRepo, getSettings, deliverNative = null, now = () => new Date() }) {
  function maybeNative(id, payload, threshold, score) {
    const s = getSettings().notifications;
    if (!deliverNative || !s.nativeEnabled) return false;
    if (score !== null && score !== undefined && score < threshold) return false;
    if (inQuietHours(s.quietHours, now())) return false;
    try {
      deliverNative({ ...payload, notificationId: id });
      notificationsRepo.markNativeShown(id);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Called after a NEW listing has been classified.
   * Returns { inbox: boolean, native: boolean }.
   */
  function onListingClassified(listingId) {
    const settings = getSettings();
    const ns = settings.notifications;
    const l = listingsRepo.get(listingId);
    if (!l) return { inbox: false, native: false };
    if (l.origin === 'sample') return { inbox: false, native: false }; // never notify about demo data
    if (l.bucket !== 'match' || l.user_state !== 'active') return { inbox: false, native: false };
    const score = l.overall_score ?? 0;
    if (score < ns.inboxThreshold) return { inbox: false, native: false };

    const images = listingsRepo.getImages(listingId);
    const img = images[0] || {};
    const platform = getPlatform(l.platform);
    const seller = l.seller_alias || l.seller_name || 'Unknown seller';
    const profiles = l.matched_profiles.map((p) => p.name).join(', ');
    const title = `${l.relevance_level === 'high' ? 'High' : 'Medium'} match · ${score}`;
    const body = `${l.title || l.url || 'Untitled listing'} — ${seller} on ${platform.name}${profiles ? ` · ${profiles}` : ''}`;
    const createdAt = nowIso();
    const id = notificationsRepo.create(
      {
        type: 'listing_match',
        listing_id: l.id,
        seller_id: l.seller_id,
        title,
        body,
        relevance_level: l.relevance_level,
        score,
        seller_name: seller,
        platform: l.platform,
        thumb_file: img.thumb_file || img.file || null,
        url: l.url,
      },
      createdAt
    );
    let native = false;
    if (l.origin !== 'manual' || ns.nativeForManual) {
      native = maybeNative(id, { title, body, listingId: l.id, thumbFile: img.thumb_file || img.file || null }, ns.nativeThreshold, score);
    }
    return { inbox: true, native, notificationId: id };
  }

  /** Creates reminders for manual-only sellers whose check is overdue. */
  function checkSellerReminders() {
    const settings = getSettings();
    if (!settings.notifications.sellerReminders) return [];
    const at = now().toISOString();
    const due = sellersRepo.dueForReminder(at);
    const created = [];
    for (const s of due) {
      const platform = getPlatform(s.platform);
      const last = s.last_checked_at ? `last checked ${new Date(s.last_checked_at).toLocaleDateString()}` : 'not checked yet';
      const title = `Time to check ${s.alias}`;
      const body = `${platform.name} is manual-only — open the account and add any new listings (${last}).`;
      const id = notificationsRepo.create(
        { type: 'seller_reminder', seller_id: s.id, title, body, seller_name: s.alias, platform: s.platform, url: s.account_url },
        at
      );
      sellersRepo.setReminded(s.id, at);
      maybeNative(id, { title, body, sellerId: s.id }, 0, null);
      created.push(id);
    }
    return created;
  }

  function sendTest() {
    const title = 'Thrift Radar test notification';
    const body = 'If you can see this as a Windows notification, desktop notifications work.';
    const id = notificationsRepo.create({ type: 'system', title, body });
    const s = getSettings().notifications;
    let native = false;
    let reason = null;
    if (!deliverNative) reason = 'Desktop notifications are not available in this environment.';
    else if (!s.nativeEnabled) reason = 'Desktop notifications are turned off in Settings.';
    else {
      try {
        deliverNative({ title, body, notificationId: id });
        notificationsRepo.markNativeShown(id);
        native = true;
      } catch (err) {
        reason = err.message;
      }
    }
    return { id, native, reason };
  }

  return { onListingClassified, checkSellerReminders, sendTest };
}

module.exports = { createNotifier, inQuietHours };
