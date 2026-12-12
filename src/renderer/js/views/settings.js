import { h } from '../dom.js';
import { icon } from '../icons.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { viewHead } from './common.js';

function numberField(label, value, { min = 0, max = 100, step = 1, hint = '' } = {}, onCommit) {
  const input = h('input', { type: 'number', min, max, step, value });
  input.addEventListener('change', () => {
    const n = Number(input.value);
    if (!Number.isFinite(n) || n < min || n > max) {
      toast(`${label}: enter a number between ${min} and ${max}`, { type: 'error' });
      input.value = value;
      return;
    }
    onCommit(n);
  });
  return h('div', { class: 'field' }, h('label', null, label), input, hint ? h('div', { class: 'hint' }, hint) : null);
}

function toggleRow(label, checked, hint, onCommit) {
  const cb = h('input', { type: 'checkbox', checked });
  cb.addEventListener('change', () => onCommit(cb.checked));
  return h('div', { class: 'setting-row' },
    h('label', { class: 'switch' }, cb, h('span', { class: 'slider' })),
    h('div', null, h('div', null, label), hint ? h('div', { class: 'muted small' }, hint) : null));
}

export function render(container, params, ctx) {
  const root = h('div', { class: 'view settings-view' });
  container.replaceChildren(root);

  async function update(patch, message = 'Settings saved') {
    try {
      store.settings = await api.settings.update(patch);
      toast(message);
      load();
    } catch (err) {
      toastError(err);
    }
  }

  async function load() {
    let info;
    try {
      [info] = await Promise.all([api.data.info(), store.refreshSettings()]);
    } catch (err) {
      toastError(err);
      return;
    }
    const s = store.settings;
    const sc = s.scoring;
    const ns = s.notifications;

    const quietStart = h('input', { type: 'time', value: ns.quietHours.start });
    const quietEnd = h('input', { type: 'time', value: ns.quietHours.end });
    const commitQuiet = () => update({ notifications: { quietHours: { start: quietStart.value || '22:00', end: quietEnd.value || '08:00' } } });
    quietStart.addEventListener('change', commitQuiet);
    quietEnd.addEventListener('change', commitQuiet);

    const currency = h('input', { type: 'text', value: s.general.currency, maxlength: 3 });
    currency.style.textTransform = 'uppercase';
    currency.addEventListener('change', () => {
      const v = currency.value.trim().toUpperCase();
      if (!/^[A-Z]{3}$/.test(v)) { toast('Currency must be a 3-letter code', { type: 'error' }); currency.value = s.general.currency; return; }
      update({ general: { currency: v } });
    });

    root.replaceChildren(
      viewHead('Settings', 'Everything is stored locally on this computer.'),

      h('section', { class: 'settings-card' },
        h('h2', null, 'Scoring'),
        h('p', { class: 'muted small' }, 'How listing text is turned into a 0–100 relevance score. Changing these re-scores every listing.'),
        h('div', { class: 'form-grid-3' },
          numberField('Match threshold', sc.matchThreshold, { hint: 'Text score needed to appear under “Matches”.' }, (v) => update({ scoring: { matchThreshold: v } }, 'Saved · listings re-scored')),
          numberField('“Worth a look” minimum', sc.exploreMin, { hint: 'Weak-signal listings at or above this go to exploration.' }, (v) => update({ scoring: { exploreMin: v } }, 'Saved · listings re-scored')),
          numberField('Profile attribution minimum', sc.attributionMin, { hint: 'A profile is shown on a card from this score.' }, (v) => update({ scoring: { attributionMin: v } }, 'Saved · listings re-scored')),
          numberField('High relevance from', sc.highThreshold, {}, (v) => update({ scoring: { highThreshold: v } }, 'Saved · listings re-scored')),
          numberField('Medium relevance from', sc.mediumThreshold, {}, (v) => update({ scoring: { mediumThreshold: v } }, 'Saved · listings re-scored')),
          numberField('Curve (saturation)', sc.saturation, { min: 1, max: 30, step: 0.5, hint: 'Higher = more matches needed for a high score.' }, (v) => update({ scoring: { saturation: v } }, 'Saved · listings re-scored')),
          numberField('Seller context cap', sc.sellerContextCap, { max: 30, hint: 'Max points a seller’s described aesthetic can add.' }, (v) => update({ scoring: { sellerContextCap: v } }, 'Saved · listings re-scored')),
          numberField('Excluded keyword penalty', sc.excludeKeywordPenalty, { hint: 'Points removed per excluded keyword found.' }, (v) => update({ scoring: { excludeKeywordPenalty: v } }, 'Saved · listings re-scored')),
          numberField('Image weight (future)', sc.imageWeight, { max: 10, step: 0.5, hint: 'Ignored until image analysis exists.' }, (v) => update({ scoring: { imageWeight: v } }))
        )
      ),

      h('section', { class: 'settings-card' },
        h('h2', null, 'Notifications'),
        h('div', { class: 'form-grid-3' },
          numberField('Inbox threshold', ns.inboxThreshold, { hint: 'New matches at or above this are added to Notifications.' }, (v) => update({ notifications: { inboxThreshold: v } })),
          numberField('Windows pop-up threshold', ns.nativeThreshold, { hint: 'Matches at or above this also show a Windows notification.' }, (v) => update({ notifications: { nativeThreshold: v } }))
        ),
        h('div', { class: 'settings-toggles' },
          toggleRow('Windows desktop notifications', ns.nativeEnabled, 'Native pop-ups for strong matches and seller reminders.', (v) => update({ notifications: { nativeEnabled: v } })),
          toggleRow('Pop-ups for listings I add by hand', ns.nativeForManual, 'Turn off if notifications for your own manual entries feel redundant (they still go to the inbox).', (v) => update({ notifications: { nativeForManual: v } })),
          toggleRow('Seller check reminders', ns.sellerReminders, 'Remind me when an active seller hasn’t been checked within their interval.', (v) => update({ notifications: { sellerReminders: v } })),
          toggleRow('Quiet hours', ns.quietHours.enabled, 'No Windows pop-ups during these hours (the inbox still records everything).', (v) => update({ notifications: { quietHours: { enabled: v } } })),
          h('div', { class: 'inline quiet-times' }, h('span', { class: 'muted small' }, 'From'), quietStart, h('span', { class: 'muted small' }, 'to'), quietEnd)
        ),
        h('button', { class: 'btn', onclick: async () => {
          try {
            const r = await api.notifications.sendTest();
            toast(r.native ? 'Test notification sent' : `Inbox only: ${r.reason}`, { type: r.native ? 'success' : 'info' });
          } catch (err) { toastError(err); }
        } }, icon('bell'), 'Send test notification')
      ),

      h('section', { class: 'settings-card' },
        h('h2', null, 'Listings, images & sellers'),
        h('div', { class: 'form-grid-3' },
          h('div', { class: 'field' }, h('label', null, 'Default currency'), currency, h('div', { class: 'hint' }, 'Used when a listing has no currency. Prices are never converted.')),
          numberField('Max image download (MB)', s.images.maxDownloadMB, { min: 1, max: 50 }, (v) => update({ images: { maxDownloadMB: v } })),
          numberField('Default seller check interval (days)', s.sellers.defaultCheckIntervalDays, { min: 1, max: 365 }, (v) => update({ sellers: { defaultCheckIntervalDays: v } }))
        ),
        h('div', { class: 'settings-toggles' },
          toggleRow('Store a local copy of images added by URL', s.images.cacheRemoteImages,
            'Recommended: Instagram/Facebook image links expire. This only downloads the image URL you paste — Thrift Radar never fetches listing pages or link previews.',
            (v) => update({ images: { cacheRemoteImages: v } })))
      ),

      h('section', { class: 'settings-card' },
        h('h2', null, 'Sources & integrations'),
        h('p', { class: 'muted small' }, 'Status of each platform. In this version every platform is manual-only: nothing is collected automatically.'),
        h('table', { class: 'table' },
          h('thead', null, h('tr', null, ['Platform', 'Status', 'Collection', 'Automated integration'].map((t) => h('th', null, t)))),
          h('tbody', null, store.platforms.map((p) => h('tr', null,
            h('td', null, h('strong', null, p.name)),
            h('td', null, h('span', { class: 'badge' }, p.statusLabel)),
            h('td', null, p.collectionMethod),
            h('td', null, h('div', null, p.automationLabel), h('div', { class: 'muted small' }, p.automationNote))
          ))))
      ),

      h('section', { class: 'settings-card' },
        h('h2', null, 'Data'),
        h('dl', { class: 'kv' },
          h('dt', null, 'Data folder'), h('dd', { class: 'mono small' }, info.dataDir),
          h('dt', null, 'Database'), h('dd', { class: 'mono small' }, info.dbPath),
          h('dt', null, 'Schema version'), h('dd', null, String(info.schemaVersion)),
          h('dt', null, 'Contents'), h('dd', null, `${info.counts.total || 0} listings (${info.counts.manual || 0} manual, ${info.counts.sample || 0} sample, ${info.counts.collected || 0} collected) · ${info.sellers} sellers · ${info.profiles} profiles · ${info.notifications} notifications`)
        ),
        h('div', { class: 'settings-actions' },
          h('button', { class: 'btn', onclick: () => api.data.openFolder().catch(toastError) }, icon('folder'), 'Open data folder'),
          h('button', { class: 'btn', onclick: async () => {
            try { const p = await api.data.backup(); if (p) toast(`Backup written to ${p}`, { type: 'success' }); } catch (err) { toastError(err); }
          } }, icon('download'), 'Back up database…'),
          h('button', { class: 'btn', onclick: async () => {
            try { const p = await api.data.exportJson(); if (p) toast(`Exported to ${p}`, { type: 'success' }); } catch (err) { toastError(err); }
          } }, icon('download'), 'Export as JSON…')
        ),
        h('h3', { class: 'settings-sub' }, 'Sample data'),
        h('p', { class: 'muted small' }, 'Ten fictional listings and two fictional sellers for trying the app. They are badged SAMPLE, have no real links, never trigger notifications, and can be removed in one click.'),
        h('div', { class: 'settings-actions' },
          info.hasSampleData
            ? h('button', { class: 'btn danger', onclick: async () => {
                if (!(await confirmDialog('Remove all sample listings and sample sellers?', { title: 'Remove sample data', confirmLabel: 'Remove', danger: true, detail: 'Your own listings, sellers and profiles are not touched.' }))) return;
                try { const r = await api.data.removeSamples(); await store.refreshSellers(); toast(`Removed ${r.removed} sample listings`); load(); } catch (err) { toastError(err); }
              } }, icon('trash'), 'Remove sample data')
            : h('button', { class: 'btn', onclick: async () => {
                try { const r = await api.data.loadSamples(); await store.refreshSellers(); toast(`Loaded ${r.created} sample listings`, { type: 'success', action: { label: 'View', onClick: () => ctx.navigate('for-you') } }); load(); } catch (err) { toastError(err); }
              } }, icon('plus'), 'Load sample listings')
        )
      ),

      h('section', { class: 'settings-card' },
        h('h2', null, 'About'),
        h('p', { class: 'muted small' },
          `Thrift Radar ${store.appInfo.version} · Electron ${store.appInfo.electron} · ${store.appInfo.platform}${store.appInfo.packaged ? '' : ' · development mode'}`),
        h('p', { class: 'muted small' }, 'Image analysis, semantic matching, automated discovery, browser extension and mobile sync are planned for later versions (see docs/ROADMAP.md).')
      )
    );
  }

  load();
  return { refresh: (scope) => scope === 'settings' && false };
}
