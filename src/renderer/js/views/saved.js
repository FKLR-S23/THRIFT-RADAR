import { h } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { listingCard } from '../components/listingCard.js';
import { toastError } from '../components/toast.js';
import { viewHead, emptyState, platformFilter, searchBox, checkFilter, preserveScroll, selectFilter } from './common.js';

const state = { platform: '', search: '', sort: 'saved', hideUnavailable: false };

export function render(container, params, ctx) {
  let limit = 120;
  const root = h('div', { class: 'view' });
  container.replaceChildren(root);
  const metaEl = h('div', { class: 'toolbar-meta muted small' });
  const contentWrap = h('div');

  root.append(
    viewHead('Saved Listings', 'Your bookmarks. Saved listings stay here even if you later archive them from the feeds.'),
    h('div', { class: 'toolbar' },
      platformFilter(state.platform, (v) => { state.platform = v; load(); }),
      selectFilter([
        { value: 'saved', label: 'Recently saved' },
        { value: 'relevance', label: 'Relevance' },
        { value: 'price_asc', label: 'Price low → high' },
        { value: 'price_desc', label: 'Price high → low' },
      ], state.sort, (v) => { state.sort = v; load(); }, 'Sort'),
      checkFilter('Hide sold', state.hideUnavailable, (v) => { state.hideUnavailable = v; load(); }),
      h('div', { class: 'spacer' }),
      searchBox(state.search, (v) => { state.search = v; load(); })
    ),
    metaEl,
    contentWrap
  );

  async function load() {
    let result;
    try {
      result = await api.listings.query({
        view: 'saved',
        platform: state.platform || null,
        search: state.search || null,
        sort: state.sort,
        hideUnavailable: state.hideUnavailable,
        limit,
      });
    } catch (err) {
      toastError(err);
      return;
    }
    metaEl.textContent = `${result.total} saved`;
    if (!result.total) {
      contentWrap.replaceChildren(emptyState({
        iconName: 'bookmark',
        title: state.search || state.platform ? 'No saved listings match' : 'Nothing saved yet',
        text: 'Use the bookmark button on any listing to keep it here.',
        actions: [h('button', { class: 'btn', onclick: () => ctx.navigate('for-you') }, icon('radar'), 'Go to For You')],
      }));
      return;
    }
    contentWrap.replaceChildren(
      h('div', { class: 'grid' }, result.items.map((l) => listingCard(l, { onOpen: ctx.openListing }))),
      result.total > result.items.length
        ? h('div', { class: 'load-more' }, h('button', { class: 'btn', onclick: () => { limit += 120; preserveScroll(load); } }, 'Show more'))
        : h('span')
    );
  }

  load();
  return { refresh: (scope) => scope === 'listings' && preserveScroll(load) };
}
