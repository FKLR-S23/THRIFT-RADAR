import { h, options } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { listingCard } from '../components/listingCard.js';
import { toastError } from '../components/toast.js';
import { viewHead, emptyState, platformFilter, searchBox, segmented, checkFilter, preserveScroll } from './common.js';

const PAGE = 60;
// Filters survive navigation between sections.
const state = { tab: 'matches', profileId: '', platform: '', search: '', sort: 'relevance', minScore: '', maxPrice: '', hideUnavailable: false };

export function render(container, params, ctx) {
  let limit = PAGE;
  const root = h('div', { class: 'view' });
  container.replaceChildren(root);

  const segWrap = h('div');
  const profileWrap = h('div');
  const bannerWrap = h('div');
  const metaEl = h('div', { class: 'toolbar-meta muted small' });
  const contentWrap = h('div');

  const sortSel = h('select', { title: 'Sort' }, options([
    { value: 'relevance', label: 'Sort: relevance' },
    { value: 'newest', label: 'Sort: newest first seen' },
    { value: 'posted', label: 'Sort: newest posted' },
    { value: 'price_asc', label: 'Sort: price low → high' },
    { value: 'price_desc', label: 'Sort: price high → low' },
  ], state.sort));
  sortSel.addEventListener('change', () => { state.sort = sortSel.value; reset(); });
  const minScore = h('input', { type: 'number', min: 0, max: 100, placeholder: 'Min score', value: state.minScore, title: 'Minimum relevance score' });
  minScore.addEventListener('change', () => { state.minScore = minScore.value; reset(); });
  const maxPrice = h('input', { type: 'number', min: 0, placeholder: 'Max price', value: state.maxPrice, title: 'Maximum price (any currency)' });
  maxPrice.addEventListener('change', () => { state.maxPrice = maxPrice.value; reset(); });

  root.append(
    viewHead('For You', 'Listings ranked by your enabled search profiles. Scores are text-based; each card shows which profile matched and why.', [
      h('button', { class: 'btn', onclick: () => ctx.navigate('studio') }, icon('sliders'), 'Algorithm Studio'),
      h('button', { class: 'btn primary', onclick: () => ctx.addListing() }, icon('plus'), 'Add listing'),
    ]),
    bannerWrap,
    h('div', { class: 'toolbar' },
      segWrap,
      profileWrap,
      platformFilter(state.platform, (v) => { state.platform = v; reset(); }),
      minScore,
      maxPrice,
      sortSel,
      checkFilter('Hide sold', state.hideUnavailable, (v) => { state.hideUnavailable = v; reset(); }),
      h('div', { class: 'spacer' }),
      searchBox(state.search, (v) => { state.search = v; reset(); })
    ),
    metaEl,
    contentWrap
  );

  function query(extra = {}) {
    return {
      view: 'forYou',
      tab: state.tab,
      profileId: state.profileId || null,
      platform: state.platform || null,
      search: state.search || null,
      sort: state.sort,
      minScore: state.minScore || null,
      maxPrice: state.maxPrice || null,
      hideUnavailable: state.hideUnavailable,
      limit,
      ...extra,
    };
  }

  async function load() {
    const enabled = store.profiles.filter((p) => p.enabled);
    if (state.profileId && !enabled.some((p) => String(p.id) === String(state.profileId))) state.profileId = '';
    let result;
    let counts;
    try {
      [result, counts] = await Promise.all([
        api.listings.query(query()),
        Promise.all(['matches', 'explore', 'all'].map((tab) => api.listings.query(query({ tab, limit: 1 })).then((r) => r.total))),
      ]);
    } catch (err) {
      toastError(err);
      return;
    }
    const [nMatch, nExplore, nAll] = counts;

    segWrap.replaceChildren(segmented([
      { value: 'matches', label: 'Matches', count: nMatch },
      { value: 'explore', label: 'Worth a look', count: nExplore },
      { value: 'all', label: 'All ranked', count: nAll },
    ], state.tab, (v) => { state.tab = v; reset(); }));

    const profileSel = h('select', { title: 'Profile' }, options([{ value: '', label: 'All enabled profiles' }, ...enabled.map((p) => ({ value: p.id, label: p.name }))], state.profileId));
    profileSel.addEventListener('change', () => { state.profileId = profileSel.value; reset(); });
    profileWrap.replaceChildren(profileSel);

    const banners = [];
    if (!enabled.length) {
      banners.push(h('div', { class: 'banner warn' }, icon('alert'), h('span', null, h('strong', null, 'No search profile is enabled. '), 'Nothing can be ranked until you enable or create a profile in ',
        h('a', { href: '#/studio' }, 'Algorithm Studio'), '.')));
    }
    if (state.tab === 'explore') {
      banners.push(h('div', { class: 'banner info' }, icon('info'), h('span', null, h('strong', null, 'Worth a look: '),
        'listings with too little text to judge (photo-only posts, short captions) or only a weak signal such as seller context or generic attributes. They are surfaced here instead of being discarded.')));
    }
    bannerWrap.replaceChildren(...banners);
    metaEl.textContent = `${result.total} listing${result.total === 1 ? '' : 's'}`;

    let content;
    if (result.total === 0) {
      const anyFilter = state.search || state.platform || state.minScore || state.maxPrice || state.profileId || state.hideUnavailable;
      if (anyFilter) {
        content = emptyState({ iconName: 'search', title: 'No listings match these filters', text: 'Try clearing the search or filters.' });
      } else if (state.tab === 'matches') {
        content = emptyState({
          title: nAll ? 'No strong matches yet' : 'Your feed is empty',
          text: nAll
            ? 'Listings you added didn’t reach the match threshold. Check “Worth a look”, or tune your profiles in Algorithm Studio.'
            : 'Thrift Radar does not collect listings automatically yet. Add listings you find (paste the URL, caption and images) and they are scored against your profiles.',
          actions: [
            h('button', { class: 'btn primary', onclick: () => ctx.addListing() }, icon('plus'), 'Add listing'),
            nAll ? null : h('button', { class: 'btn', onclick: () => ctx.navigate('settings') }, 'Load sample data (Settings)'),
          ].filter(Boolean),
        });
      } else {
        content = emptyState({ iconName: 'sparkle', title: 'Nothing here right now', text: 'Uncertain or low-signal listings appear here.' });
      }
    } else {
      content = h('div', null,
        h('div', { class: 'grid' }, result.items.map((l) => listingCard(l, { onOpen: ctx.openListing }))),
        result.total > result.items.length
          ? h('div', { class: 'load-more' }, h('button', { class: 'btn', onclick: () => { limit += PAGE; refresh(); } }, `Show more (${result.total - result.items.length} left)`))
          : null
      );
    }
    contentWrap.replaceChildren(content);
  }

  function reset() {
    limit = PAGE;
    load();
  }
  const refresh = () => preserveScroll(load);

  load();
  return {
    refresh: (scope) => {
      if (['listings', 'profiles', 'settings', 'sellers'].includes(scope)) refresh();
    },
  };
}
