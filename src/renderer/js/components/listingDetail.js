import { h, options, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, imageUrl } from '../api.js';
import { store } from '../store.js';
import { price, dateTime, relTime, levelOf, AVAILABILITY_LABELS, STATE_LABELS } from '../format.js';
import { openModal, confirmDialog } from './modal.js';
import { toast, toastError } from './toast.js';
import { originBadge, scorePill } from './listingCard.js';
import { openListingForm } from './listingForm.js';

const BUCKET_LABELS = {
  match: 'Match — shown in For You',
  explore: 'Worth a look — uncertain or weak signal (exploration)',
  low: 'Low relevance — only under “All” in For You',
  excluded: 'Excluded by your profiles — hidden from For You',
  unscored: 'Not scored — no enabled search profiles',
};

function gallery(listing) {
  const imgs = listing.images || [];
  if (!imgs.length) return h('div', { class: 'detail-main-img empty-img' }, h('span', null, 'No image'));
  const srcOf = (i) => (i.file ? imageUrl(i.file) : i.original_url);
  const main = h('img', { src: srcOf(imgs[0]), alt: '', referrerpolicy: 'no-referrer' });
  main.addEventListener('error', () => main.replaceWith(h('span', { class: 'muted' }, 'Image unavailable')));
  const strip = imgs.length > 1
    ? h('div', { class: 'detail-strip' }, imgs.map((img, idx) => {
        const t = h('img', { src: img.thumb_file ? imageUrl(img.thumb_file) : srcOf(img), alt: '', class: idx === 0 ? 'active' : '', referrerpolicy: 'no-referrer' });
        t.addEventListener('click', () => {
          main.src = srcOf(img);
          t.parentElement.querySelectorAll('img').forEach((x) => x.classList.remove('active'));
          t.classList.add('active');
        });
        return t;
      }))
    : null;
  const uncached = imgs.some((i) => !i.file);
  return h(
    'div',
    null,
    h('div', { class: 'detail-main-img' }, main),
    strip,
    uncached ? h('p', { class: 'muted small' }, 'Some images are linked, not stored locally — they may disappear if the source link expires.') : null
  );
}

function scoreSection(listing) {
  const rows = listing.profileScores || [];
  const sc = store.settings?.scoring;
  const head = h(
    'div',
    { class: 'detail-score-head' },
    scorePill(listing.overall_score, listing.bucket),
    h('div', null,
      h('div', null, BUCKET_LABELS[listing.bucket] || listing.bucket || 'Not scored'),
      h('div', { class: 'muted small' },
        `Confidence ${Math.round((listing.confidence || 0) * 100)}% · text ${listing.text_score ?? '–'} · image ${listing.image_score ?? 'n/a'}`,
        listing.classified_at ? ` · scored ${relTime(listing.classified_at)}` : '')
    )
  );
  const table = rows.length
    ? h('table', { class: 'table detail-scores' },
        h('thead', null, h('tr', null, ['Profile', 'Text', 'Image', 'Seller', 'Overall', 'Why'].map((t) => h('th', null, t)))),
        h('tbody', null, rows.map((r) => {
          const m = r.matches || {};
          const why = [];
          for (const x of m.matches || []) why.push(h('span', { class: 'chip', title: `${x.kindLabel} · ${x.priorityLabel} · +${x.points} · matched “${x.matched}” in ${x.field}` }, `${x.value} +${x.points}`));
          for (const x of m.penalties || []) why.push(h('span', { class: 'chip', title: `matched “${x.matched}” in ${x.field}` }, `✕ ${x.value} ${x.points}`));
          for (const x of m.exclusions || []) why.push(h('span', { class: 'badge danger', title: `in ${x.field}` }, `excluded: ${x.value}`));
          return h('tr', null,
            h('td', null, h('strong', null, r.profile_name), r.profile_enabled ? null : h('span', { class: 'muted small' }, ' (disabled)')),
            h('td', { class: 'mono' }, String(Math.round(r.text_score))),
            h('td', { class: 'mono muted', title: 'Image analysis not available yet' }, r.image_score === null ? 'n/a' : String(Math.round(r.image_score))),
            h('td', { class: 'mono' }, r.seller_boost ? `+${r.seller_boost}` : '–'),
            h('td', { class: ['mono', `lvl-${levelOf(r.overall_score, sc)}`] }, r.excluded ? '✕' : String(Math.round(r.overall_score))),
            h('td', null, h('div', { class: 'chips-wrap' }, why.length ? why : h('span', { class: 'muted small' }, 'No matches')))
          );
        }))
      )
    : h('p', { class: 'muted' }, 'No enabled profiles scored this listing.');
  const notes = (listing.explanation || []).filter((e) => e.type === 'note' || e.type === 'seller');
  return h('div', { class: 'detail-section' },
    h('h3', null, 'Relevance'),
    head,
    table,
    notes.length ? h('ul', { class: 'detail-notes' }, notes.map((n) => h('li', null, n.text))) : null,
    listing.imageAnalysis && !listing.imageAnalysis.available ? h('p', { class: 'muted small' }, listing.imageAnalysis.reason) : null
  );
}

export async function openListingDetail(id, { onChanged } = {}) {
  let listing;
  try {
    listing = await api.listings.get(id);
  } catch (err) {
    toastError(err);
    return null;
  }
  const notify = (l, action) => onChanged && onChanged(l, action);

  const body = h('div', { class: 'detail' });
  const footLeft = h('div', { class: 'left' });
  const footer = [footLeft];
  const modal = openModal({ title: listing.title || 'Listing', size: 'wide', body, footer });

  async function reload() {
    listing = await api.listings.get(id);
    render();
  }

  function render() {
    modal.setTitle(listing.title || listing.url || 'Untitled listing');
    const platform = store.platform(listing.platform);
    const seller = listing.seller;
    const sellerNode = seller
      ? h('span', null, seller.alias, h('span', { class: 'muted' }, ` · registered seller${seller.handle ? ` (@${seller.handle})` : ''}`))
      : listing.seller_name
        ? h('span', null, listing.seller_name, h('span', { class: 'muted' }, ' · not registered'))
        : h('span', { class: 'muted' }, 'Unknown');

    const info = h('div', { class: 'detail-info' },
      h('div', { class: 'detail-badges' },
        originBadge(listing.origin),
        h('span', { class: 'badge', title: `${platform.statusLabel}: ${platform.automationNote || ''}` }, store.platformName(listing.platform)),
        listing.availability !== 'available' ? h('span', { class: 'badge warn' }, AVAILABILITY_LABELS[listing.availability]) : null,
        listing.user_state !== 'active' ? h('span', { class: 'badge' }, STATE_LABELS[listing.user_state]) : null,
        listing.saved ? h('span', { class: 'badge accent' }, 'Saved') : null
      ),
      h('div', { class: 'detail-price' },
        price(listing.price_amount, listing.currency) || h('span', { class: 'muted' }, listing.price_note || 'No price given'),
        listing.price_amount !== null && listing.price_note ? h('span', { class: 'muted small' }, ` · ${listing.price_note}`) : null
      ),
      (listing.matched_profiles || []).length
        ? h('div', { class: 'card-profiles' }, listing.matched_profiles.map((p) => h('span', { class: 'chip profile' }, `${p.name} · ${p.score}`)))
        : null,
      h('dl', { class: 'kv' },
        h('dt', null, 'Seller'), h('dd', null, sellerNode),
        h('dt', null, 'Posted'), h('dd', null, listing.posted_at ? dateTime(listing.posted_at) : h('span', { class: 'muted' }, 'Not provided')),
        h('dt', null, 'First seen'), h('dd', null, `${dateTime(listing.first_seen_at)} `, h('span', { class: 'muted' }, '(added to Thrift Radar)')),
        h('dt', null, 'Listing URL'), h('dd', null, listing.url
          ? h('a', { href: '#', onclick: (e) => { e.preventDefault(); api.app.openExternal(listing.url).catch(toastError); } }, listing.url)
          : h('span', { class: 'muted' }, 'None')),
        listing.brand ? [h('dt', null, 'Brand'), h('dd', null, listing.brand)] : null,
        listing.category ? [h('dt', null, 'Category'), h('dd', null, listing.category)] : null,
        listing.size ? [h('dt', null, 'Size'), h('dd', null, listing.size)] : null,
        listing.condition ? [h('dt', null, 'Condition'), h('dd', null, listing.condition)] : null,
        listing.source_listing_id ? [h('dt', null, 'Source ID'), h('dd', { class: 'mono small' }, listing.source_listing_id)] : null
      ),
      listing.description ? h('div', { class: 'detail-section' }, h('h3', null, 'Description / caption'), h('p', { class: 'detail-desc' }, listing.description)) : null,
      listing.notes ? h('div', { class: 'detail-section' }, h('h3', null, 'Notes'), h('p', { class: 'detail-desc' }, listing.notes)) : null
    );

    mount(body,
      h('div', { class: 'detail-grid' }, gallery(listing), info),
      scoreSection(listing),
      listing.feedback && listing.feedback.length
        ? h('div', { class: 'detail-section' }, h('h3', null, 'Feedback history'),
            h('p', { class: 'muted small' }, listing.feedback.slice(0, 8).map((f) => `${f.action} (${relTime(f.created_at)})`).join(' · ')))
        : null
    );

    // footer actions
    const availability = h('select', { class: 'availability-select', title: 'Availability' }, options(Object.entries(AVAILABILITY_LABELS).map(([value, label]) => ({ value, label })), listing.availability));
    availability.style.width = 'auto';
    availability.addEventListener('change', async () => {
      try {
        await api.listings.setAvailability(id, availability.value);
        await reload();
        notify(listing, 'availability');
      } catch (err) { toastError(err); }
    });
    footLeft.replaceChildren(h('span', null, 'Availability'), availability);

    const stateButtons = listing.user_state === 'active'
      ? [['disliked', 'Dislike'], ['ignored', 'Ignore'], ['archived', 'Archive']]
      : [['active', 'Restore']];
    const foot = modal.el.querySelector('.modal-foot');
    mount(foot,
      footLeft,
      h('button', { class: 'btn ghost danger-text', onclick: remove }, icon('trash'), 'Delete'),
      h('button', { class: 'btn', onclick: edit }, icon('edit'), 'Edit'),
      ...stateButtons.map(([state, label]) => h('button', { class: 'btn', onclick: () => setState(state) }, label)),
      listing.url ? h('button', { class: 'btn', onclick: () => api.app.openExternal(listing.url).catch(toastError) }, icon('external'), 'Open original') : null,
      h('button', { class: ['btn', listing.saved ? '' : 'primary'], onclick: toggleSave }, icon(listing.saved ? 'bookmarkFill' : 'bookmark'), listing.saved ? 'Saved' : 'Save')
    );
  }

  async function toggleSave() {
    try {
      await api.listings.setSaved(id, !listing.saved);
      await reload();
      toast(listing.saved ? 'Saved' : 'Removed from saved');
      notify(listing, listing.saved ? 'save' : 'unsave');
    } catch (err) { toastError(err); }
  }
  async function setState(state) {
    try {
      await api.listings.setState(id, state);
      await reload();
      toast(state === 'active' ? 'Restored to feeds' : `Marked as ${STATE_LABELS[state].toLowerCase()}`);
      notify(listing, state);
    } catch (err) { toastError(err); }
  }
  async function edit() {
    openListingForm({
      listing,
      onSaved: async () => {
        await reload();
        notify(listing, 'edit');
      },
    });
  }
  async function remove() {
    const ok = await confirmDialog('Delete this listing permanently?', {
      title: 'Delete listing',
      confirmLabel: 'Delete',
      danger: true,
      detail: 'Its stored images are removed too (unless used elsewhere). To just hide it, use Archive instead.',
    });
    if (!ok) return;
    try {
      await api.listings.remove(id);
      toast('Listing deleted');
      modal.close(true);
      notify({ id, deleted: true }, 'delete');
    } catch (err) { toastError(err); }
  }

  render();
  return modal;
}
