import { h } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { relTime, dateTime } from '../format.js';
import { openSellerForm, deleteSeller } from '../components/sellerForm.js';
import { openModal } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { openListingForm } from '../components/listingForm.js';
import { viewHead, emptyState, searchBox, segmented } from './common.js';

const state = { filter: 'all', search: '' };

function statusLine(ok, label, value, title) {
  return h('div', { class: 'seller-status-item', title: title || '' },
    h('span', { class: ['status-dot', ok === true ? 'ok' : ok === false ? 'no' : 'warn'] }),
    h('span', { class: 'lbl' }, label),
    h('span', { class: 'val' }, value)
  );
}

function markCheckedDialog(seller, onDone) {
  const found = h('input', { type: 'number', min: 0, value: 0 });
  const note = h('input', { type: 'text', placeholder: 'Optional note, e.g. “3 new posts, added 1”' });
  const m = openModal({
    title: `Mark ${seller.alias} as checked`,
    size: 'narrow',
    body: h('div', null,
      h('p', { class: 'muted small', style: { marginTop: 0 } }, 'Record that you checked this account yourself. This updates “last check” and resets the reminder.'),
      h('div', { class: 'form-grid' },
        h('div', { class: 'field' }, h('label', null, 'New listings found'), found),
        h('div', { class: 'field' }, h('label', null, 'Note'), note))
    ),
    footer: [
      h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: async () => {
        try {
          await api.sellers.markChecked(seller.id, { listingsFound: Number(found.value) || 0, note: note.value });
          await store.refreshSellers();
          toast('Check recorded', { type: 'success' });
          m.close(true);
          onDone && onDone();
        } catch (err) { toastError(err); }
      } }, icon('check'), 'Mark as checked'),
    ],
  });
}

function sellerCard(s, ctx, reload) {
  const monitoringBadge = s.monitoring === 'active'
    ? h('span', { class: 'badge ok' }, 'Active')
    : h('span', { class: 'badge off' }, 'Paused');
  const due = s.monitoring === 'active'
    ? (s.check_overdue ? h('span', { class: 'badge warn' }, 'Check due') : h('span', { class: 'muted small' }, `next check ${relTime(s.next_check_due_at)}`))
    : null;

  return h('article', { class: 'seller-card' },
    h('div', { class: 'seller-head' },
      h('div', { class: 'seller-name' },
        h('h3', null, s.alias),
        h('div', { class: 'muted small' },
          s.platform_name.replace(/ \(.*\)$/, ''),
          s.handle ? ` · @${s.handle}` : '',
          s.account_url ? [' · ', h('a', { href: '#', onclick: (e) => { e.preventDefault(); api.app.openExternal(s.account_url).catch(toastError); } }, 'open account')] : null)
      ),
      h('div', { class: 'seller-badges' }, monitoringBadge, h('span', { class: 'badge', title: s.automation_note }, 'Manual only'), due)
    ),
    h('div', { class: 'seller-status' },
      statusLine(true, 'Registered', 'Yes'),
      statusLine(s.states.supported, 'Automated collection', s.states.supported ? 'Supported' : 'Not supported', s.automation_note),
      statusLine(s.states.monitored, 'Actively monitored', s.states.monitored ? 'Yes' : 'No (manual)'),
      statusLine(null, 'Collection method', s.collection_method),
      statusLine(null, 'Source status', 'Manual-only'),
    ),
    h('div', { class: 'seller-stats' },
      h('div', null, h('div', { class: 'stat-n' }, String(s.listing_count)), h('div', { class: 'stat-l' }, 'listings')),
      h('div', null, h('div', { class: 'stat-n small-n' }, s.last_success_at ? relTime(s.last_success_at) : 'Never'), h('div', { class: 'stat-l', title: s.last_success_at ? dateTime(s.last_success_at) : '' }, 'last successful check')),
      h('div', null, h('div', { class: 'stat-n small-n' }, s.last_listing_at ? relTime(s.last_listing_at) : '—'), h('div', { class: 'stat-l' }, 'last listing added'))
    ),
    s.brands.length ? h('div', { class: 'card-profiles' }, s.brands.slice(0, 10).map((b) => h('span', { class: 'chip' }, b))) : null,
    s.aesthetic ? h('p', { class: 'seller-aesthetic' }, s.aesthetic) : null,
    s.notes ? h('p', { class: 'seller-notes muted small' }, s.notes) : null,
    h('div', { class: 'seller-actions' },
      h('button', { class: 'btn small', onclick: () => markCheckedDialog(s, reload) }, icon('check'), 'Mark as checked'),
      h('button', { class: 'btn small', onclick: () => openListingForm({ prefill: { platform: s.platform, seller_id: s.id } }) }, icon('plus'), 'Add listing'),
      h('button', { class: 'btn small', onclick: () => ctx.navigate('recent', { seller: s.id }) }, 'View listings'),
      h('span', { class: 'spacer' }),
      h('button', { class: 'icon-btn', title: s.monitoring === 'active' ? 'Pause reminders' : 'Resume', onclick: async () => {
        try {
          await api.sellers.setMonitoring(s.id, s.monitoring === 'active' ? 'paused' : 'active');
          await store.refreshSellers();
          reload();
        } catch (err) { toastError(err); }
      } }, icon(s.monitoring === 'active' ? 'pause' : 'play')),
      h('button', { class: 'icon-btn', title: 'Edit', onclick: () => openSellerForm({ seller: s, onSaved: reload }) }, icon('edit')),
      h('button', { class: 'icon-btn danger', title: 'Delete seller', onclick: () => deleteSeller(s, reload) }, icon('trash'))
    )
  );
}

export function render(container, params, ctx) {
  const root = h('div', { class: 'view' });
  container.replaceChildren(root);
  const segWrap = h('div');
  const contentWrap = h('div');

  root.append(
    viewHead('Monitored Sellers', 'Sellers and accounts you follow. Registered is not the same as monitored: see each seller’s status.', [
      h('button', { class: 'btn primary', onclick: () => openSellerForm({ onSaved: load }) }, icon('plus'), 'Register seller'),
    ]),
    h('div', { class: 'banner info' }, icon('info'), h('span', null,
      h('strong', null, 'No platform is monitored automatically in this version. '),
      'Every source is manual-only: check accounts yourself, add listings you like, then “Mark as checked”. Active sellers get a reminder when a check is due. ',
      'Automated, permitted integrations are a future step (see docs/PLATFORM_RESEARCH.md).')),
    h('div', { class: 'toolbar' }, segWrap, h('div', { class: 'spacer' }), searchBox(state.search, (v) => { state.search = v; load(); }, 'Search sellers, brands, aesthetic…')),
    contentWrap
  );

  async function load() {
    try {
      await store.refreshSellers();
    } catch (err) {
      toastError(err);
      return;
    }
    const all = store.sellers;
    const q = state.search.toLowerCase();
    const matchesSearch = (s) => !q || [s.alias, s.handle, s.aesthetic, s.notes, ...(s.brands || [])].some((x) => x && x.toLowerCase().includes(q));
    const counts = {
      all: all.length,
      active: all.filter((s) => s.monitoring === 'active').length,
      due: all.filter((s) => s.check_overdue).length,
      paused: all.filter((s) => s.monitoring === 'paused').length,
    };
    segWrap.replaceChildren(segmented([
      { value: 'all', label: 'All', count: counts.all },
      { value: 'active', label: 'Active', count: counts.active },
      { value: 'due', label: 'Check due', count: counts.due },
      { value: 'paused', label: 'Paused', count: counts.paused },
    ], state.filter, (v) => { state.filter = v; load(); }));

    const list = all.filter(matchesSearch).filter((s) =>
      state.filter === 'all' ? true : state.filter === 'active' ? s.monitoring === 'active' : state.filter === 'due' ? s.check_overdue : s.monitoring === 'paused');
    if (!all.length) {
      contentWrap.replaceChildren(emptyState({
        iconName: 'users',
        title: 'No sellers registered',
        text: 'Register sellers you follow (an Instagram shop, a Carousell account, a Facebook page…) to keep their details, link their listings and get check reminders.',
        actions: [h('button', { class: 'btn primary', onclick: () => openSellerForm({ onSaved: load }) }, icon('plus'), 'Register seller')],
      }));
      return;
    }
    contentWrap.replaceChildren(list.length
      ? h('div', { class: 'seller-grid' }, list.map((s) => sellerCard(s, ctx, load)))
      : emptyState({ iconName: 'search', title: 'No sellers match' }));
  }

  load();
  return { refresh: (scope) => (scope === 'sellers' || scope === 'listings') && load() };
}
