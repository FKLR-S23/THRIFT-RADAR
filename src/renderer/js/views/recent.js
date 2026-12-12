import { h, options } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { price, dateTime, relTime, dayLabel, AVAILABILITY_LABELS } from '../format.js';
import { listingImage, originBadge, scorePill } from '../components/listingCard.js';
import { toast, toastError } from '../components/toast.js';
import { viewHead, emptyState, platformFilter, searchBox, checkFilter, preserveScroll, selectFilter } from './common.js';

const PAGE = 100;
const state = { platform: '', origin: '', sellerId: '', availability: '', search: '', sort: 'newest', includeDismissed: false };

const BUCKET_BADGE = {
  match: null,
  explore: ['Worth a look', 'accent'],
  low: ['Low relevance', 'off'],
  excluded: ['Excluded', 'danger'],
  unscored: ['Not scored', 'off'],
};

function row(l, ctx) {
  const seller = l.seller_alias || l.seller_name || '—';
  const b = BUCKET_BADGE[l.bucket];
  const saveBtn = h('button', { class: ['icon-btn', l.saved && 'on'], title: l.saved ? 'Remove from saved' : 'Save' }, icon(l.saved ? 'bookmarkFill' : 'bookmark'));
  saveBtn.addEventListener('click', async (e) => {
    e.stopPropagation();
    try {
      await api.listings.setSaved(l.id, !l.saved);
      toast(l.saved ? 'Removed from saved' : 'Saved');
    } catch (err) { toastError(err); }
  });
  return h('div', { class: ['recent-row', l.user_state !== 'active' && 'dismissed'], onclick: () => ctx.openListing(l.id) },
    h('div', { class: 'recent-thumb' }, listingImage(l)),
    h('div', { class: 'recent-main' },
      h('div', { class: 'recent-title' }, l.title || l.url || 'Untitled listing'),
      h('div', { class: 'recent-sub' },
        originBadge(l.origin),
        b ? h('span', { class: ['badge', b[1]] }, b[0]) : null,
        l.availability !== 'available' ? h('span', { class: 'badge warn' }, AVAILABILITY_LABELS[l.availability]) : null,
        l.user_state !== 'active' ? h('span', { class: 'badge' }, l.user_state) : null,
        h('span', { class: 'muted' }, `${store.platformName(l.platform)} · ${seller}`),
        (l.matched_profiles || []).slice(0, 2).map((p) => h('span', { class: 'chip profile' }, p.name))
      )
    ),
    h('div', { class: 'recent-price price' }, price(l.price_amount, l.currency) || h('span', { class: 'muted small' }, l.price_note || '—')),
    h('div', { class: 'recent-time' },
      h('div', { title: 'Original posting time on the platform' }, h('span', { class: 'lbl' }, 'Posted'), l.posted_at ? dateTime(l.posted_at) : h('span', { class: 'muted' }, 'unknown')),
      h('div', { title: 'When Thrift Radar first recorded this listing' }, h('span', { class: 'lbl' }, 'First seen'), `${dateTime(l.first_seen_at)}`, h('span', { class: 'muted' }, ` · ${relTime(l.first_seen_at)}`))
    ),
    h('div', { class: 'recent-score' }, scorePill(l.overall_score, l.bucket)),
    h('div', { class: 'recent-actions', onclick: (e) => e.stopPropagation() },
      saveBtn,
      l.url ? h('button', { class: 'icon-btn', title: 'Open original listing', onclick: () => api.app.openExternal(l.url).catch(toastError) }, icon('external')) : null
    )
  );
}

export function render(container, params, ctx) {
  if (params.seller) state.sellerId = params.seller;
  let limit = PAGE;
  const root = h('div', { class: 'view' });
  container.replaceChildren(root);
  const metaEl = h('div', { class: 'toolbar-meta muted small' });
  const sellerWrap = h('span');
  const contentWrap = h('div');

  const sortSel = selectFilter([
    { value: 'newest', label: 'Newest first seen' },
    { value: 'oldest', label: 'Oldest first seen' },
    { value: 'posted', label: 'Newest posted' },
  ], state.sort, (v) => { state.sort = v; reset(); }, 'Sort');

  root.append(
    viewHead('Recent Listings', '“Posted” is the platform’s own date (when known). “First seen” is when Thrift Radar recorded the listing.', [
      h('button', { class: 'btn primary', onclick: () => ctx.addListing() }, icon('plus'), 'Add listing'),
    ]),
    h('div', { class: 'toolbar' },
      platformFilter(state.platform, (v) => { state.platform = v; reset(); }),
      selectFilter([{ value: '', label: 'Any origin' }, { value: 'manual', label: 'Manual' }, { value: 'sample', label: 'Sample' }, { value: 'collected', label: 'Collected' }], state.origin, (v) => { state.origin = v; reset(); }, 'Origin'),
      sellerWrap,
      selectFilter([{ value: '', label: 'Any availability' }, ...Object.entries(AVAILABILITY_LABELS).map(([value, label]) => ({ value, label }))], state.availability, (v) => { state.availability = v; reset(); }, 'Availability'),
      sortSel,
      checkFilter('Include hidden (disliked / ignored / archived)', state.includeDismissed, (v) => { state.includeDismissed = v; reset(); }),
      h('div', { class: 'spacer' }),
      searchBox(state.search, (v) => { state.search = v; reset(); })
    ),
    metaEl,
    contentWrap
  );

  async function load() {
    const sellerSel = h('select', { title: 'Seller' }, options([{ value: '', label: 'Any seller' }, ...store.sellers.map((s) => ({ value: s.id, label: s.alias }))], state.sellerId));
    sellerSel.addEventListener('change', () => { state.sellerId = sellerSel.value; reset(); });
    sellerWrap.replaceChildren(sellerSel);

    let result;
    try {
      result = await api.listings.query({
        view: 'recent',
        platform: state.platform || null,
        origin: state.origin || null,
        sellerId: state.sellerId || null,
        availability: state.availability || null,
        search: state.search || null,
        sort: state.sort,
        includeDismissed: state.includeDismissed,
        limit,
      });
    } catch (err) {
      toastError(err);
      return;
    }
    metaEl.textContent = `${result.total} listing${result.total === 1 ? '' : 's'}`;
    if (!result.total) {
      contentWrap.replaceChildren(emptyState({
        iconName: 'clock',
        title: state.search || state.platform || state.origin || state.sellerId || state.availability ? 'No listings match these filters' : 'No listings yet',
        text: 'Listings you add appear here in the order Thrift Radar first saw them.',
        actions: [h('button', { class: 'btn primary', onclick: () => ctx.addListing() }, icon('plus'), 'Add listing')],
      }));
      return;
    }
    const groups = [];
    let current = null;
    for (const l of result.items) {
      const key = state.sort === 'posted' ? l.posted_at || l.first_seen_at : l.first_seen_at;
      const label = dayLabel(key);
      if (!current || current.label !== label) {
        current = { label, items: [] };
        groups.push(current);
      }
      current.items.push(l);
    }
    contentWrap.replaceChildren(
      ...groups.map((g) => h('div', { class: 'section' }, h('div', { class: 'section-title' }, g.label), h('div', { class: 'recent-list' }, g.items.map((l) => row(l, ctx))))),
      result.total > result.items.length
        ? h('div', { class: 'load-more' }, h('button', { class: 'btn', onclick: () => { limit += PAGE; preserveScroll(load); } }, `Show more (${result.total - result.items.length} left)`))
        : h('span')
    );
  }

  function reset() {
    limit = PAGE;
    load();
  }

  load();
  return {
    refresh: (scope) => {
      if (['listings', 'profiles', 'settings', 'sellers'].includes(scope)) preserveScroll(load);
    },
    destroy: () => {
      // a seller filter coming from a seller page applies only to that visit
      if (params.seller) state.sellerId = '';
    },
  };
}
