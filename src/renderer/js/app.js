import { h, debounce } from './dom.js';
import { icon } from './icons.js';
import { api } from './api.js';
import { store } from './store.js';
import { toastError } from './components/toast.js';
import { openListingDetail } from './components/listingDetail.js';
import { openListingForm } from './components/listingForm.js';
import { openSellerForm } from './components/sellerForm.js';
import * as forYou from './views/forYou.js';
import * as recent from './views/recent.js';
import * as studio from './views/studio.js';
import * as sellers from './views/sellers.js';
import * as saved from './views/saved.js';
import * as notifications from './views/notifications.js';
import * as settings from './views/settings.js';

const ROUTES = [
  { key: 'for-you', label: 'For You', icon: 'radar', view: forYou },
  { key: 'recent', label: 'Recent Listings', icon: 'clock', view: recent },
  { key: 'studio', label: 'Algorithm Studio', icon: 'sliders', view: studio },
  { key: 'sellers', label: 'Monitored Sellers', icon: 'users', view: sellers },
  { key: 'saved', label: 'Saved Listings', icon: 'bookmark', view: saved },
  { key: 'notifications', label: 'Notifications', icon: 'bell', view: notifications },
  { key: 'settings', label: 'Settings', icon: 'settings', view: settings },
];

let current = null; // { key, instance }
const navLinks = new Map();
const counts = { saved: h('span', { class: 'count' }), notifications: h('span', { class: 'count' }), matches: h('span', { class: 'count' }) };

function parseHash() {
  const raw = location.hash.replace(/^#\/?/, '');
  const [path, qs] = raw.split('?');
  const [key, id] = path.split('/');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  if (id) params.id = id;
  const route = ROUTES.find((r) => r.key === key) || ROUTES[0];
  return { route, params };
}

export function navigate(key, params = {}) {
  const qs = new URLSearchParams(Object.entries(params).filter(([k]) => k !== 'id')).toString();
  const hash = `#/${key}${params.id ? `/${params.id}` : ''}${qs ? `?${qs}` : ''}`;
  if (location.hash === hash) renderRoute(true);
  else location.hash = hash;
}

const ctx = {
  navigate,
  openListing: (id) => openListingDetail(id),
  addListing: (prefill) => openListingForm({ prefill }),
};

let lastHash = location.hash;
let rendering = false;
async function renderRoute(force = false) {
  if (rendering) return;
  const { route, params } = parseHash();
  if (current && !force && current.instance && current.instance.canLeave && current.key !== route.key) {
    rendering = true;
    const ok = await current.instance.canLeave();
    rendering = false;
    if (!ok) {
      history.replaceState(null, '', lastHash);
      return;
    }
  }
  if (current && current.instance && current.instance.destroy) current.instance.destroy();
  lastHash = location.hash;
  for (const [key, a] of navLinks) a.classList.toggle('active', key === route.key);
  const main = document.getElementById('main');
  main.scrollTop = 0;
  current = { key: route.key, instance: route.view.render(main, params, ctx) };
  document.title = `${route.label} · Thrift Radar`;
}

async function refreshCounts() {
  try {
    const [c, unread] = await Promise.all([api.listings.counts(), api.notifications.unreadCount()]);
    counts.saved.textContent = c.saved ? String(c.saved) : '';
    counts.matches.textContent = c.matches ? String(c.matches) : '';
    counts.notifications.textContent = unread ? String(unread) : '';
    counts.notifications.classList.toggle('unread', unread > 0);
  } catch {
    /* counts are cosmetic */
  }
}

function buildSidebar() {
  const nav = h('nav', { class: 'nav' });
  for (const r of ROUTES) {
    if (r.key === 'studio') nav.appendChild(h('div', { class: 'nav-section-label' }, 'Configure'));
    if (r.key === 'saved') nav.appendChild(h('div', { class: 'nav-section-label' }, 'Library'));
    const a = h('a', { href: `#/${r.key}`, dataset: { route: r.key } }, icon(r.icon), r.label,
      r.key === 'saved' ? counts.saved : r.key === 'notifications' ? counts.notifications : r.key === 'for-you' ? counts.matches : null);
    navLinks.set(r.key, a);
    nav.appendChild(a);
  }
  const sidebar = document.getElementById('sidebar');
  sidebar.replaceChildren(
    h('div', { class: 'brand' }, icon('radar', 'brand-mark'), h('span', { class: 'brand-name' }, 'THRIFT RADAR')),
    h('button', { class: 'btn primary btn-add', onclick: () => ctx.addListing(), title: 'Add listing (Ctrl+N)' }, icon('plus'), 'Add listing'),
    nav,
    h('div', { class: 'sidebar-foot' },
      h('div', { class: 'status-line', title: 'No platform is monitored automatically in this version' }, h('span', { class: 'dot' }), 'Manual collection only'),
      h('div', { class: 'status-line' }, `Local · v${store.appInfo?.version || ''}`))
  );
}

async function boot() {
  try {
    await store.init();
  } catch (err) {
    document.getElementById('main').replaceChildren(h('div', { class: 'view' }, h('div', { class: 'banner warn' }, icon('alert'), h('span', null, `Thrift Radar could not load its data: ${err.message}`))));
    return;
  }
  buildSidebar();
  window.addEventListener('hashchange', () => renderRoute());
  if (!location.hash) history.replaceState(null, '', '#/for-you');
  await renderRoute(true);
  refreshCounts();

  const pending = new Set();
  const flush = debounce(async () => {
    const scopes = [...pending];
    pending.clear();
    if (scopes.includes('sellers')) await store.refreshSellers().catch(() => {});
    if (scopes.includes('profiles')) await store.refreshProfiles().catch(() => {});
    if (scopes.includes('settings')) await store.refreshSettings().catch(() => {});
    refreshCounts();
    if (current && current.instance && current.instance.refresh) {
      for (const s of scopes) current.instance.refresh(s);
    }
  }, 120);
  api.on('data:changed', ({ scope }) => {
    pending.add(scope);
    flush();
  });

  api.on('navigate', ({ listingId, sellerId, notificationId }) => {
    if (notificationId) api.notifications.markRead(notificationId).catch(() => {});
    if (listingId) ctx.openListing(listingId);
    else if (sellerId) navigate('sellers');
    else navigate('notifications');
  });

  api.on('menu:command', ({ command }) => {
    if (command === 'addListing') ctx.addListing();
    if (command === 'addSeller') openSellerForm({});
  });

  window.addEventListener('unhandledrejection', (e) => {
    toastError(e.reason || 'Unexpected error');
  });
  // keyboard: "/" focuses the search box of the current view
  document.addEventListener('keydown', (e) => {
    if (e.key === '/' && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement.tagName) && !document.querySelector('.modal-backdrop')) {
      const s = document.querySelector('.main input[type=search]');
      if (s) {
        e.preventDefault();
        s.focus();
      }
    }
  });
  // Drag-dropping files on the window must never navigate away.
  window.addEventListener('dragover', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
}

boot();
