import { h } from '../dom.js';
import { icon } from '../icons.js';
import { api, imageUrl } from '../api.js';
import { store } from '../store.js';
import { dateTime, relTime } from '../format.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { viewHead, emptyState, segmented } from './common.js';

const state = { filter: 'all' };
const TYPE_LABEL = { listing_match: 'Match', seller_reminder: 'Seller check', system: 'System' };

export function render(container, params, ctx) {
  const root = h('div', { class: 'view' });
  container.replaceChildren(root);
  const segWrap = h('div');
  const contentWrap = h('div');

  root.append(
    viewHead('Notifications', 'History of matches and reminders. Windows notifications are a supplement; everything is also kept here.', [
      h('button', { class: 'btn', onclick: async () => {
        try {
          const r = await api.notifications.sendTest();
          toast(r.native ? 'Test notification sent to Windows' : `Saved to inbox only: ${r.reason}`, { type: r.native ? 'success' : 'info' });
        } catch (err) { toastError(err); }
      } }, icon('bell'), 'Send test'),
      h('button', { class: 'btn', onclick: async () => { await api.notifications.markAllRead().catch(toastError); } }, icon('check'), 'Mark all read'),
      h('button', { class: 'btn ghost', onclick: async () => {
        if (!(await confirmDialog('Clear the whole notification history?', { title: 'Clear notifications', confirmLabel: 'Clear all', danger: true }))) return;
        await api.notifications.clearAll().catch(toastError);
      } }, icon('trash'), 'Clear all'),
    ]),
    h('div', { class: 'toolbar' }, segWrap, h('div', { class: 'spacer' }),
      h('span', { class: 'muted small' }, `Inbox ≥ ${store.settings.notifications.inboxThreshold} · Windows pop-up ≥ ${store.settings.notifications.nativeThreshold}`,
        ' · ', h('a', { href: '#/settings' }, 'change thresholds'))),
    contentWrap
  );

  async function open(n) {
    if (!n.read_at) await api.notifications.markRead(n.id).catch(() => {});
    if (n.listing_id) ctx.openListing(n.listing_id);
    else if (n.seller_id) ctx.navigate('sellers');
  }

  async function load() {
    let res;
    let unread;
    try {
      [res, unread] = await Promise.all([
        api.notifications.list({
          unreadOnly: state.filter === 'unread',
          type: state.filter === 'matches' ? 'listing_match' : state.filter === 'reminders' ? 'seller_reminder' : null,
          limit: 300,
        }),
        api.notifications.unreadCount(),
      ]);
    } catch (err) {
      toastError(err);
      return;
    }
    segWrap.replaceChildren(segmented([
      { value: 'all', label: 'All' },
      { value: 'unread', label: 'Unread', count: unread },
      { value: 'matches', label: 'Matches' },
      { value: 'reminders', label: 'Seller checks' },
    ], state.filter, (v) => { state.filter = v; load(); }));

    if (!res.items.length) {
      contentWrap.replaceChildren(emptyState({
        iconName: 'bell',
        title: 'No notifications',
        text: 'When a listing you add scores above the inbox threshold, or a seller check is due, it shows up here.',
      }));
      return;
    }
    contentWrap.replaceChildren(h('div', { class: 'notif-list' }, res.items.map((n) => {
      const thumb = n.thumb_file ? h('img', { src: imageUrl(n.thumb_file), alt: '' }) : h('div', { class: 'notif-icon' }, icon(n.type === 'seller_reminder' ? 'users' : n.type === 'system' ? 'info' : 'radar'));
      return h('div', { class: ['notif', !n.read_at && 'unread'], onclick: () => open(n) },
        h('div', { class: 'notif-thumb' }, thumb),
        h('div', { class: 'notif-main' },
          h('div', { class: 'notif-title' },
            !n.read_at ? h('span', { class: 'unread-dot' }) : null,
            n.title,
            n.relevance_level ? h('span', { class: ['badge', n.relevance_level === 'high' ? 'accent' : ''] }, n.relevance_level) : null,
            h('span', { class: 'badge off' }, TYPE_LABEL[n.type] || n.type)),
          h('div', { class: 'notif-body' }, n.body),
          h('div', { class: 'notif-meta muted small' },
            n.seller_name ? `${n.seller_name} · ` : '',
            n.platform ? `${store.platformName(n.platform)} · ` : '',
            h('span', { title: dateTime(n.created_at) }, relTime(n.created_at)),
            n.native_shown ? ' · shown in Windows' : '',
            n.listing_id === null && n.type === 'listing_match' ? ' · listing deleted' : '')
        ),
        h('div', { class: 'notif-actions', onclick: (e) => e.stopPropagation() },
          n.url ? h('button', { class: 'icon-btn', title: 'Open source URL', onclick: () => api.app.openExternal(n.url).catch(toastError) }, icon('external')) : null,
          !n.read_at ? h('button', { class: 'icon-btn', title: 'Mark as read', onclick: () => api.notifications.markRead(n.id).catch(toastError) }, icon('check')) : null,
          h('button', { class: 'icon-btn danger', title: 'Delete', onclick: () => api.notifications.remove(n.id).catch(toastError) }, icon('trash'))
        )
      );
    })));
  }

  load();
  return { refresh: (scope) => (scope === 'notifications' || scope === 'listings') && load() };
}
