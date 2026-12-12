import { h, options } from '../dom.js';
import { api } from '../api.js';
import { store } from '../store.js';
import { openModal, confirmDialog } from './modal.js';
import { toast, toastError } from './toast.js';
import { platformOptions } from './listingForm.js';

/** Register / edit a monitored seller. */
export function openSellerForm({ seller = null, onSaved } = {}) {
  const editing = Boolean(seller);
  const s = seller || { platform: 'instagram', monitoring: 'active', check_interval_days: store.settings?.sellers?.defaultCheckIntervalDays || 3, brands: [] };

  const f = {
    alias: h('input', { type: 'text', value: s.alias || '', placeholder: 'Your name for this seller, e.g. “Archive Room MNL”' }),
    platform: h('select', null, platformOptions(s.platform)),
    url: h('input', { type: 'url', value: s.account_url || '', placeholder: 'https://www.instagram.com/handle' }),
    handle: h('input', { type: 'text', value: s.handle || '', placeholder: '@handle (optional — read from the URL if empty)' }),
    brands: h('input', { type: 'text', value: (s.brands || []).join(', '), list: 'dl-seller-brands', placeholder: 'Comma-separated, e.g. Yohji Yamamoto, Kapital' }),
    aesthetic: h('textarea', { rows: 3, placeholder: 'e.g. mostly black Japanese tailoring, asymmetric pieces, some workwear' }),
    notes: h('textarea', { rows: 2, placeholder: 'Shipping, sizing, how they post, when they drop…' }),
    monitoring: h('select', null, options([{ value: 'active', label: 'Active — remind me to check' }, { value: 'paused', label: 'Paused — no reminders' }], s.monitoring)),
    interval: h('input', { type: 'number', min: 1, max: 365, value: s.check_interval_days }),
  };
  f.aesthetic.value = s.aesthetic || '';
  f.notes.value = s.notes || '';

  const platformHint = h('div', { class: 'hint' });
  const updateHint = () => {
    const p = store.platform(f.platform.value);
    platformHint.textContent = `${p.statusLabel}. ${p.automationNote || ''}`;
  };
  f.platform.addEventListener('change', updateHint);
  updateHint();

  const field = (label, input, extra = null, cls = '') => h('div', { class: ['field', cls] }, h('label', null, label), input, extra);
  const body = h('form', { onsubmit: (e) => { e.preventDefault(); save(); } },
    h('datalist', { id: 'dl-seller-brands' }, (store.meta?.suggestions?.brand || []).map((b) => h('option', { value: b }))),
    h('div', { class: 'banner info' },
      h('span', null, 'Registering a seller does ', h('strong', null, 'not'), ' make Thrift Radar monitor them automatically. In this version every platform is manual-only: the app keeps their profile, links their listings, uses their described aesthetic as light context, and reminds you to check them.')),
    h('div', { class: 'form-grid' },
      field('Alias', f.alias),
      field('Platform', f.platform, platformHint),
      field('Account URL', f.url),
      field('Handle', f.handle),
      field('Brands commonly sold', f.brands, null, 'span-2'),
      field('Style & aesthetic', f.aesthetic, h('div', { class: 'hint' }, 'Used only as context: it can add at most a few points and never outweighs your own profiles.'), 'span-2'),
      field('Notes', f.notes, null, 'span-2'),
      field('Monitoring status', f.monitoring),
      field('Check reminder every (days)', f.interval)
    ),
    h('button', { type: 'submit', class: 'hidden' })
  );

  const saveBtn = h('button', { class: 'btn primary', onclick: () => save() }, editing ? 'Save changes' : 'Register seller');
  const modal = openModal({
    title: editing ? `Edit seller · ${s.alias}` : 'Register seller',
    body,
    footer: [h('button', { class: 'btn ghost', onclick: () => modal.close() }, 'Cancel'), saveBtn],
  });

  async function save() {
    const data = {
      alias: f.alias.value,
      platform: f.platform.value,
      account_url: f.url.value.trim(),
      handle: f.handle.value,
      brands: f.brands.value,
      aesthetic: f.aesthetic.value,
      notes: f.notes.value,
      monitoring: f.monitoring.value,
      check_interval_days: Number(f.interval.value),
    };
    saveBtn.disabled = true;
    try {
      if (editing) {
        await api.sellers.update(seller.id, data);
        toast('Seller updated', { type: 'success' });
      } else {
        const res = await api.sellers.create(data);
        toast(res.linkedListings ? `Seller registered · linked ${res.linkedListings} existing listing(s)` : 'Seller registered', { type: 'success' });
      }
      await store.refreshSellers();
      await modal.close(true);
      onSaved && onSaved();
    } catch (err) {
      toastError(err);
    } finally {
      saveBtn.disabled = false;
    }
  }
  return modal;
}

export async function deleteSeller(seller, onDone) {
  const ok = await confirmDialog(`Delete the seller profile “${seller.alias}”?`, {
    title: 'Delete seller',
    confirmLabel: 'Delete seller',
    danger: true,
    detail: `Their ${seller.listing_count} listing(s) are kept and simply unlinked from this seller.`,
  });
  if (!ok) return;
  try {
    await api.sellers.remove(seller.id);
    await store.refreshSellers();
    toast('Seller deleted');
    onDone && onDone();
  } catch (err) {
    toastError(err);
  }
}
