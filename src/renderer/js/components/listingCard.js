import { h } from '../dom.js';
import { icon } from '../icons.js';
import { api, imageUrl } from '../api.js';
import { store } from '../store.js';
import { price, relTime, levelOf, AVAILABILITY_LABELS } from '../format.js';
import { toast, toastError } from './toast.js';

export function listingImage(listing, { cls = '' } = {}) {
  const src = listing.thumb_file ? imageUrl(listing.thumb_file) : listing.image_url || null;
  if (!src) return h('div', { class: 'noimg' }, 'NO IMAGE');
  const img = h('img', { src, alt: '', loading: 'lazy', draggable: 'false', class: cls, referrerpolicy: 'no-referrer' });
  img.addEventListener('error', () => img.replaceWith(h('div', { class: 'noimg' }, 'IMAGE UNAVAILABLE')));
  return img;
}

export function originBadge(origin) {
  if (origin === 'sample') return h('span', { class: 'badge sample', title: 'Fictional sample data' }, 'Sample');
  if (origin === 'collected') return h('span', { class: 'badge collected', title: 'Collected automatically' }, 'Collected');
  if (origin === 'imported') return h('span', { class: 'badge', title: 'Imported' }, 'Imported');
  return h('span', { class: 'badge manual', title: 'Added by you' }, 'Manual');
}

export function scorePill(score, bucket) {
  if (bucket === 'unscored' || score === null || score === undefined) return h('span', { class: 'score none', title: 'Not scored (no enabled profiles)' }, '–');
  if (bucket === 'excluded') return h('span', { class: 'score none', title: 'Excluded by your profiles' }, '✕');
  const level = levelOf(score, store.settings?.scoring);
  return h('span', { class: ['score', level], title: `Relevance ${score}/100 (${level})` }, String(Math.round(score)));
}

/** One-line "why" summary from the stored explanation. */
export function whyText(listing) {
  const ex = listing.explanation || [];
  const matches = ex.filter((e) => e.type === 'match').map((e) => e.text.replace(/ \(.*\)$/, ''));
  const parts = matches.slice(0, 5);
  const seller = ex.find((e) => e.type === 'seller');
  if (seller) parts.push(`seller context +${seller.points}`);
  const pen = ex.filter((e) => e.type === 'penalty');
  if (pen.length) parts.push(`${pen.length} excluded term${pen.length > 1 ? 's' : ''}`);
  if (parts.length) return parts.join(' · ');
  const excluded = ex.find((e) => e.type === 'excluded');
  if (excluded) return excluded.text;
  const note = ex.find((e) => e.type === 'note' && !e.text.startsWith('Text-only'));
  return note ? note.text : 'No profile terms matched';
}

/**
 * @param listing row from listings.query
 * @param opts { onOpen(id), onChange(listing, action), showDismissed }
 */
export function listingCard(listing, opts = {}) {
  const el = h('article', { class: ['card', listing.user_state !== 'active' && 'dismissed'], dataset: { id: listing.id } });

  const open = () => opts.onOpen && opts.onOpen(listing.id);
  const score = listing.profile_score ?? listing.overall_score;
  const availability = listing.availability !== 'available'
    ? h('span', { class: ['badge', listing.availability === 'sold' || listing.availability === 'removed' ? 'danger' : 'warn'] }, AVAILABILITY_LABELS[listing.availability])
    : null;

  const media = h(
    'div',
    { class: 'card-media', onclick: open, title: 'Open details' },
    listingImage(listing),
    h('div', { class: 'tl' }, originBadge(listing.origin), listing.bucket === 'excluded' ? h('span', { class: 'badge danger' }, 'Excluded') : null),
    h('div', { class: 'tr' }, scorePill(score, listing.bucket)),
    h('div', { class: 'bl' }, availability, listing.user_state !== 'active' ? h('span', { class: 'badge' }, listing.user_state) : null)
  );

  const seller = listing.seller_alias || listing.seller_name;
  const priceNode = h(
    'div',
    { class: 'price' },
    price(listing.price_amount, listing.currency) || h('span', { class: 'note' }, listing.price_note || 'No price'),
    listing.price_amount !== null && listing.price_note ? h('span', { class: 'note' }, ` · ${listing.price_note}`) : null
  );

  const profiles = (listing.matched_profiles || []).slice(0, 3).map((p) => h('span', { class: 'chip profile', title: `${p.name}: ${p.score}` }, p.name));

  const body = h(
    'div',
    { class: 'card-body' },
    h('div', { class: 'card-meta' }, h('span', null, store.platformName(listing.platform)), seller ? h('span', null, '·') : null, seller ? h('span', { title: seller }, seller) : null),
    h('div', { class: 'card-title', onclick: open, title: listing.title || listing.url || '' }, listing.title || listing.url || 'Untitled listing'),
    priceNode,
    profiles.length ? h('div', { class: 'card-profiles' }, profiles) : null,
    h('div', { class: 'card-why', title: whyText(listing) }, whyText(listing))
  );

  const saveBtn = h('button', { class: ['icon-btn', listing.saved && 'on'], title: listing.saved ? 'Remove from saved' : 'Save' }, icon(listing.saved ? 'bookmarkFill' : 'bookmark'));
  saveBtn.addEventListener('click', async () => {
    try {
      const updated = await api.listings.setSaved(listing.id, !listing.saved);
      listing.saved = updated.saved;
      saveBtn.classList.toggle('on', listing.saved);
      saveBtn.replaceChildren(icon(listing.saved ? 'bookmarkFill' : 'bookmark'));
      saveBtn.title = listing.saved ? 'Remove from saved' : 'Save';
      toast(listing.saved ? 'Saved' : 'Removed from saved');
      opts.onChange && opts.onChange(updated, listing.saved ? 'save' : 'unsave');
    } catch (err) {
      toastError(err);
    }
  });

  const stateBtn = (state, iconName, label, done) => {
    const b = h('button', { class: 'icon-btn', title: label }, icon(iconName));
    b.addEventListener('click', async () => {
      try {
        const prev = listing.user_state;
        const updated = await api.listings.setState(listing.id, state);
        opts.onChange && opts.onChange(updated, state);
        toast(done, {
          action: state !== 'active' ? { label: 'Undo', onClick: async () => {
            try {
              const restored = await api.listings.setState(listing.id, prev);
              opts.onChange && opts.onChange(restored, 'restore');
            } catch (err) { toastError(err); }
          } } : null,
        });
      } catch (err) {
        toastError(err);
      }
    });
    return b;
  };

  const actions = h(
    'div',
    { class: 'card-actions' },
    saveBtn,
    listing.user_state === 'active'
      ? [
          stateBtn('disliked', 'thumbDown', 'Dislike — hide and remember', 'Disliked and hidden'),
          stateBtn('ignored', 'eyeOff', 'Ignore — hide for now', 'Hidden'),
          stateBtn('archived', 'archive', 'Archive', 'Archived'),
        ]
      : stateBtn('active', 'undo', 'Restore to feeds', 'Restored'),
    listing.url
      ? h('button', { class: 'icon-btn', title: 'Open original listing', onclick: () => api.app.openExternal(listing.url).catch(toastError) }, icon('external'))
      : null,
    h('span', { class: 'time', title: `First seen ${new Date(listing.first_seen_at).toLocaleString()}` }, relTime(listing.first_seen_at))
  );

  el.append(media, body, actions);
  return el;
}
