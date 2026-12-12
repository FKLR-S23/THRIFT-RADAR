import { h, options, debounce } from '../dom.js';
import { icon } from '../icons.js';
import { api, imageUrl } from '../api.js';
import { store } from '../store.js';
import { toLocalInput, AVAILABILITY_LABELS } from '../format.js';
import { openModal, confirmDialog } from './modal.js';
import { toast, toastError } from './toast.js';

const CURRENCIES = ['PHP', 'JPY', 'USD', 'EUR', 'GBP', 'KRW', 'CNY', 'HKD', 'SGD', 'MYR', 'AUD', 'CAD'];

export function platformOptions(selected, { includeAuto = false } = {}) {
  const list = store.platforms.map((p) => ({ value: p.key, label: `${p.name} — ${p.statusLabel.toLowerCase()}` }));
  if (includeAuto) list.unshift({ value: '', label: 'Detect from URL' });
  return options(list, selected ?? '');
}

/** Image picker used by the listing form: files, drag & drop, and image URLs. */
function imageManager(initial) {
  const images = initial.map((i) => ({ ...i }));
  const thumbs = h('div', { class: 'thumbs' });
  const urlInput = h('input', { type: 'url', placeholder: 'Paste an image URL (https://…) and press Add' });
  const status = h('div', { class: 'dz-hint' });
  const cacheOn = store.settings?.images?.cacheRemoteImages !== false;

  function renderThumbs() {
    thumbs.replaceChildren(
      ...images.map((img, idx) => {
        const src = img.thumb_file ? imageUrl(img.thumb_file) : img.file ? imageUrl(img.file) : img.original_url;
        const el = h('div', { class: 'thumb', title: img.original_url || '' },
          h('img', { src, alt: '', referrerpolicy: 'no-referrer' }),
          h('button', { class: 'icon-btn x', type: 'button', title: 'Remove image', onclick: () => { images.splice(idx, 1); renderThumbs(); } }, icon('x')),
          idx === 0 ? h('span', { class: 'badge cover' }, 'Cover') : null,
          !img.file ? h('div', { class: 'uncached', title: 'Only the link is stored; it may expire.' }, 'link only') : null
        );
        if (idx > 0) {
          el.addEventListener('dblclick', () => { images.unshift(...images.splice(idx, 1)); renderThumbs(); });
          el.title = 'Double-click to make this the cover image';
        }
        return el;
      })
    );
  }

  function addResults(results) {
    let failed = 0;
    for (const r of results) {
      if (r.ok) {
        if (!images.some((i) => i.file && i.file === r.image.file)) images.push(r.image);
      } else {
        failed += 1;
        toast(`${r.path ? r.path.split(/[\\/]/).pop() : 'Image'}: ${r.error}`, { type: 'error' });
      }
    }
    if (images.length > 12) images.length = 12;
    renderThumbs();
    return failed;
  }

  async function addUrl() {
    const url = urlInput.value.trim();
    if (!url) return;
    status.textContent = cacheOn ? 'Downloading image…' : 'Adding link…';
    try {
      const res = await api.images.stageUrl(url);
      images.push(res.image);
      urlInput.value = '';
      if (res.cached) status.textContent = 'Image downloaded and stored locally.';
      else if (res.error) status.textContent = `Could not download (${res.error}). The link was kept instead.`;
      else status.textContent = 'Link added (local caching is off in Settings).';
      renderThumbs();
    } catch (err) {
      status.textContent = '';
      toastError(err);
    }
  }
  urlInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      addUrl();
    }
  });

  const zone = h('div', { class: 'dropzone' },
    h('div', { class: 'dz-row' },
      h('button', { class: 'btn', type: 'button', onclick: async () => { try { addResults(await api.images.pick()); } catch (err) { toastError(err); } } }, icon('upload'), 'Choose files'),
      h('span', { class: 'dz-hint' }, 'or drop image files here'),
    ),
    h('div', { class: 'dz-row', style: { marginTop: '10px' } }, urlInput, h('button', { class: 'btn', type: 'button', onclick: addUrl }, 'Add')),
    status,
    thumbs
  );
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('over'));
  zone.addEventListener('drop', async (e) => {
    e.preventDefault();
    zone.classList.remove('over');
    const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
    if (!paths.length) {
      const url = e.dataTransfer.getData('text/uri-list') || e.dataTransfer.getData('text/plain');
      if (url && /^https?:\/\//i.test(url.trim())) {
        urlInput.value = url.trim().split('\n')[0];
        addUrl();
      }
      return;
    }
    try { addResults(await api.images.stagePaths(paths)); } catch (err) { toastError(err); }
  });
  renderThumbs();
  return { el: zone, get: () => images };
}

/**
 * Add / edit listing form.
 * @param {object} opts { listing (for edit), prefill, onSaved(id) }
 */
export function openListingForm({ listing = null, prefill = {}, onSaved } = {}) {
  const editing = Boolean(listing);
  const src = listing || { currency: store.settings?.general?.currency || 'PHP', availability: 'available', ...prefill };
  const sug = store.meta?.suggestions || {};

  const f = {
    url: h('input', { type: 'url', value: src.url || '', placeholder: 'https://www.instagram.com/p/… (optional but recommended)' }),
    platform: h('select', null, platformOptions(editing ? src.platform : src.platform || '', { includeAuto: !editing })),
    title: h('input', { type: 'text', value: src.title || '', placeholder: 'e.g. Yohji Yamamoto pour homme wool jacket' }),
    description: h('textarea', { rows: 5, placeholder: 'Paste the caption / description. It is what the matching engine reads.' }),
    brand: h('input', { type: 'text', value: src.brand || '', list: 'dl-brands', placeholder: 'Optional' }),
    category: h('input', { type: 'text', value: src.category || '', list: 'dl-categories', placeholder: 'Optional, e.g. jacket' }),
    size: h('input', { type: 'text', value: src.size || '', placeholder: 'Optional' }),
    condition: h('input', { type: 'text', value: src.condition || '', placeholder: 'Optional' }),
    price: h('input', { type: 'text', inputmode: 'decimal', value: src.price_amount ?? '', placeholder: 'e.g. 8500' }),
    currency: h('select', null, options(CURRENCIES.includes(src.currency) ? CURRENCIES : [src.currency, ...CURRENCIES], src.currency)),
    priceNote: h('input', { type: 'text', value: src.price_note || '', placeholder: 'e.g. PM for price, negotiable' }),
    sellerId: h('select', null),
    sellerName: h('input', { type: 'text', value: src.seller_name || '', placeholder: 'Name or @handle shown on the listing' }),
    postedAt: h('input', { type: 'datetime-local', value: toLocalInput(src.posted_at) }),
    availability: h('select', null, options(Object.entries(AVAILABILITY_LABELS).map(([value, label]) => ({ value, label })), src.availability)),
    notes: h('textarea', { rows: 2, placeholder: 'Private notes (not used for matching)' }),
  };
  f.description.value = src.description || '';
  f.notes.value = src.notes || '';

  function fillSellers() {
    const plat = f.platform.value;
    const list = store.sellers
      .slice()
      .sort((a, b) => (a.platform === plat ? 0 : 1) - (b.platform === plat ? 0 : 1) || a.alias.localeCompare(b.alias));
    f.sellerId.replaceChildren(...options([{ value: '', label: '— Not a registered seller —' }, ...list.map((s) => ({ value: s.id, label: `${s.alias} · ${s.platform_name}` }))], src.seller_id ?? ''));
  }
  fillSellers();
  f.platform.addEventListener('change', () => {
    const keep = f.sellerId.value;
    fillSellers();
    f.sellerId.value = keep;
    inspect();
  });

  const urlHint = h('div', { class: 'hint' });
  const platformHint = h('div', { class: 'hint' });
  const inspect = debounce(async () => {
    const url = f.url.value.trim();
    const p = store.platform(f.platform.value);
    platformHint.textContent = f.platform.value
      ? `${p.statusLabel}: ${p.automationNote || ''}`
      : 'Platform will be detected from the URL. No platform is monitored automatically in this version.';
    if (!url) {
      urlHint.textContent = 'Without a URL, duplicates can only be avoided by you.';
      urlHint.className = 'hint';
      return;
    }
    try {
      const r = await api.listings.inspectUrl(url, f.platform.value || null);
      if (!r.valid) {
        urlHint.textContent = 'Not a valid web address.';
        urlHint.className = 'hint error';
        return;
      }
      const parts = [`Platform: ${store.platformName(r.platform)}`];
      if (r.sourceListingId) parts.push(`listing ID ${r.sourceListingId}`);
      if (!f.platform.value && r.detectedPlatform) parts[0] = `Detected: ${store.platformName(r.detectedPlatform)}`;
      urlHint.className = 'hint';
      urlHint.replaceChildren(parts.join(' · '));
      if (r.duplicateOf && (!editing || r.duplicateOf !== listing.id)) {
        urlHint.className = 'hint warn';
        urlHint.replaceChildren(
          'Already in Thrift Radar. ',
          h('a', { href: '#', onclick: (e) => { e.preventDefault(); openExisting(r.duplicateOf); } }, 'Open the existing listing')
        );
      }
    } catch {
      /* hint only */
    }
  }, 250);
  f.url.addEventListener('input', inspect);

  const imgs = imageManager(editing ? (listing.images || []) : []);
  const field = (label, input, extra = null, cls = '') => h('div', { class: ['field', cls] }, h('label', null, label), input, extra);

  const body = h('form', { class: 'listing-form', onsubmit: (e) => { e.preventDefault(); save(); } },
    h('datalist', { id: 'dl-brands' }, (sug.brand || []).map((b) => h('option', { value: b }))),
    h('datalist', { id: 'dl-categories' }, (sug.category || []).map((b) => h('option', { value: b }))),
    h('div', { class: 'form-section' },
      h('h3', null, 'Source'),
      h('div', { class: 'form-grid' },
        field('Listing URL', f.url, urlHint, 'span-2'),
        field('Platform', f.platform, platformHint),
        field('Posted on platform (optional)', f.postedAt, h('div', { class: 'hint' }, editing ? 'Original posting time, if known.' : '“First seen” is recorded automatically as now.'))
      )
    ),
    h('div', { class: 'form-section' }, h('h3', null, 'Images'), imgs.el),
    h('div', { class: 'form-section' },
      h('h3', null, 'Listing'),
      h('div', { class: 'form-grid' },
        field('Title', f.title, null, 'span-2'),
        field('Description / caption', f.description, null, 'span-2'),
        field('Brand', f.brand),
        field('Category', f.category),
        field('Size', f.size),
        field('Condition', f.condition)
      )
    ),
    h('div', { class: 'form-section' },
      h('h3', null, 'Price & seller'),
      h('div', { class: 'form-grid-3' },
        field('Price', f.price),
        field('Currency', f.currency),
        field('Price note', f.priceNote)
      ),
      h('div', { class: 'form-grid', style: { marginTop: '14px' } },
        field('Registered seller', f.sellerId, h('div', { class: 'hint' }, 'Linking a seller adds their described aesthetic as (capped) context.')),
        field('Seller name / handle', f.sellerName),
        field('Availability', f.availability),
        field('Notes', f.notes)
      )
    ),
    h('button', { type: 'submit', class: 'hidden' })
  );

  const saveBtn = h('button', { class: 'btn primary', onclick: () => save() }, editing ? 'Save changes' : 'Add listing');
  const initialSnapshot = JSON.stringify(collect());
  const modal = openModal({
    title: editing ? 'Edit listing' : 'Add listing',
    size: 'wide',
    body,
    footer: [
      h('div', { class: 'left' }, editing ? null : h('span', null, 'Saved as MANUAL · scored against your enabled profiles')),
      h('button', { class: 'btn ghost', onclick: () => modal.close() }, 'Cancel'),
      saveBtn,
    ],
    beforeClose: async () => {
      if (JSON.stringify(collect()) === initialSnapshot) return true;
      return confirmDialog('Discard the changes in this form?', { title: 'Discard changes', confirmLabel: 'Discard', danger: true });
    },
  });
  inspect();

  function collect() {
    return {
      url: f.url.value.trim(),
      platform: f.platform.value,
      title: f.title.value,
      description: f.description.value,
      brand: f.brand.value,
      category: f.category.value,
      size: f.size.value,
      condition: f.condition.value,
      price_amount: f.price.value.trim(),
      currency: f.currency.value,
      price_note: f.priceNote.value,
      seller_id: f.sellerId.value || null,
      seller_name: f.sellerName.value,
      posted_at: f.postedAt.value ? new Date(f.postedAt.value).toISOString() : null,
      availability: f.availability.value,
      notes: f.notes.value,
      images: imgs.get().map((i) => ({
        file: i.file || null, thumb_file: i.thumb_file || null, original_url: i.original_url || null,
        sha256: i.sha256 || null, mime: i.mime || null, width: i.width || null, height: i.height || null,
      })),
    };
  }

  async function openExisting(existingId) {
    await modal.close(true);
    const { openListingDetail } = await import('./listingDetail.js');
    openListingDetail(existingId);
  }

  async function save() {
    const data = collect();
    if (!data.platform) delete data.platform;
    saveBtn.disabled = true;
    try {
      if (editing) {
        await api.listings.update(listing.id, data);
        toast('Listing updated', { type: 'success' });
        await modal.close(true);
        onSaved && onSaved(listing.id);
        return;
      }
      const res = await api.listings.create(data);
      if (res.status === 'duplicate') {
        toast(`This listing is already in Thrift Radar (matched by ${res.by === 'url' ? 'URL' : 'listing ID'}).`, {
          type: 'error',
          action: { label: 'Open', onClick: () => openExisting(res.id) },
        });
        return;
      }
      const created = await api.listings.get(res.id);
      const profiles = (created.matched_profiles || []).map((p) => p.name).join(', ');
      const msg = created.bucket === 'match'
        ? `Added · relevance ${created.overall_score}${profiles ? ` · ${profiles}` : ''}`
        : created.bucket === 'excluded'
          ? 'Added · excluded by your profiles (visible in Recent Listings)'
          : created.bucket === 'unscored'
            ? 'Added · not scored (no enabled profiles)'
            : `Added · ${created.bucket === 'explore' ? 'in “Worth a look”' : 'low relevance'} (${created.overall_score ?? 0})`;
      toast(msg, {
        type: 'success',
        action: { label: 'View', onClick: async () => { const { openListingDetail } = await import('./listingDetail.js'); openListingDetail(res.id); } },
      });
      await modal.close(true);
      onSaved && onSaved(res.id);
    } catch (err) {
      toastError(err);
    } finally {
      saveBtn.disabled = false;
    }
  }
  return modal;
}
