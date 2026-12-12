import { h, options, debounce, mount } from '../dom.js';
import { icon } from '../icons.js';
import { api, imageUrl } from '../api.js';
import { store } from '../store.js';
import { criteriaEditor } from '../components/criteriaEditor.js';
import { confirmDialog } from '../components/modal.js';
import { toast, toastError } from '../components/toast.js';
import { scorePill } from '../components/listingCard.js';
import { emptyState } from './common.js';

const KIND_HELP = {
  style_tag: 'Aesthetic labels sellers use (archive, avant-garde, darkwear…)',
  keyword: 'Any word or phrase, e.g. “made in japan”, “runway”',
  brand: 'Designers and labels; common spellings are matched automatically',
  category: 'Garment types',
  fabric: 'Materials',
  color: 'Colours (English, Filipino and Japanese spellings)',
  silhouette: 'Shapes and fits',
  construction: 'Construction and design details',
};

const EXCLUSION_HELP = {
  exclude_keyword: 'Each match lowers the score (does not hide)',
  exclude_brand: 'In the brand field or title → hidden from For You; in the description → lowers the score',
  exclude_category: 'In the category field or title → hidden from For You',
};

const REF_KIND_LABELS = { garment: 'Garment', outfit: 'Outfit', moodboard: 'Moodboard', texture: 'Fabric / texture', silhouette: 'Silhouette', other: 'Other' };

let lastSelectedId = null;

function blankProfile() {
  return { id: null, name: 'New profile', description: '', enabled: true, criteria: [], references: [] };
}

function toDraft(p) {
  return {
    id: p.id,
    name: p.name,
    description: p.description || '',
    enabled: Boolean(p.enabled),
    criteria: (p.criteria || []).map((c) => ({ kind: c.kind, value: c.value, priority: c.priority, aliases: [...(c.aliases || [])] })),
    references: p.references || [],
  };
}

const snapshot = (d) => JSON.stringify({ n: d.name, d: d.description, e: d.enabled, c: d.criteria });

export function render(container, params, ctx) {
  const root = h('div', { class: 'view studio-view' });
  container.replaceChildren(root);

  let draft = null;
  let saved = '';
  let selectedId = params.id ? Number(params.id) : lastSelectedId;

  const listEl = h('div', { class: 'studio-list' });
  const editorEl = h('div', { class: 'studio-editor' });
  root.append(
    h('div', { class: 'view-head' },
      h('div', null, h('h1', null, 'Algorithm Studio'),
        h('div', { class: 'subtitle' }, 'Define what the discovery engine looks for. Each enabled profile scores every listing independently; a listing can match several profiles.')),
      h('div', { class: 'actions' }, h('button', { class: 'btn primary', onclick: () => newProfile() }, icon('plus'), 'New profile'))
    ),
    h('div', { class: 'banner info' }, icon('info'), h('span', null,
      'Algorithm Studio defines ', h('strong', null, 'what you want'), '. It does not give access to social-media listings by itself — listings come from what you add (and, in the future, supported integrations).')),
    h('div', { class: 'studio' }, listEl, editorEl)
  );

  const isDirty = () => draft && snapshot(draft) !== saved;

  async function confirmLeave() {
    if (!isDirty()) return true;
    return confirmDialog(`You have unsaved changes to “${draft.name}”.`, { title: 'Discard changes?', confirmLabel: 'Discard changes', danger: true });
  }

  async function renderList() {
    await store.refreshProfiles();
    const profiles = store.profiles;
    mount(listEl,
      ...profiles.map((p) => {
        const sw = h('input', { type: 'checkbox', checked: p.enabled });
        sw.addEventListener('click', (e) => e.stopPropagation());
        sw.addEventListener('change', async () => {
          try {
            await api.profiles.setEnabled(p.id, sw.checked);
            toast(`${p.name} ${sw.checked ? 'enabled' : 'disabled'} · listings re-scored`);
            if (draft && draft.id === p.id) {
              // keep any other unsaved edits; only the enabled flag is now persisted
              const savedObj = JSON.parse(saved);
              savedObj.e = sw.checked;
              saved = JSON.stringify(savedObj);
              draft.enabled = sw.checked;
              renderEditor();
            }
            renderList();
          } catch (err) { toastError(err); sw.checked = !sw.checked; }
        });
        return h('div', { class: ['studio-item', draft && draft.id === p.id && 'active', !p.enabled && 'disabled'], onclick: () => select(p.id) },
          h('div', { class: 'studio-item-main' },
            h('div', { class: 'studio-item-name' }, p.name),
            h('div', { class: 'muted small' }, `${p.criteria_count} criteria · ${p.reference_count} ref. images · ${p.matched_count} matched`)
          ),
          h('label', { class: 'switch', title: p.enabled ? 'Enabled — click to disable' : 'Disabled — click to enable', onclick: (e) => e.stopPropagation() }, sw, h('span', { class: 'slider' }))
        );
      }),
      draft && !draft.id ? h('div', { class: 'studio-item active' }, h('div', { class: 'studio-item-main' }, h('div', { class: 'studio-item-name' }, draft.name || 'New profile'), h('div', { class: 'muted small' }, 'Not saved yet'))) : null,
      !profiles.length && !(draft && !draft.id) ? h('p', { class: 'muted small', style: { padding: '8px' } }, 'No profiles. Create one to start ranking listings.') : null
    );
  }

  async function select(id) {
    if (draft && draft.id === id) return;
    if (!(await confirmLeave())) return;
    try {
      const p = await api.profiles.get(id);
      draft = toDraft(p);
      saved = snapshot(draft);
      lastSelectedId = id;
      history.replaceState(null, '', `#/studio/${id}`);
      renderList();
      renderEditor();
    } catch (err) {
      toastError(err);
    }
  }

  async function newProfile() {
    if (!(await confirmLeave())) return;
    draft = blankProfile();
    saved = '';
    renderList();
    renderEditor();
  }

  function markDirty() {
    const dirty = isDirty();
    editorEl.querySelectorAll('[data-save]').forEach((b) => { b.disabled = !dirty; });
    const ind = editorEl.querySelector('.dirty-ind');
    if (ind) ind.textContent = dirty ? 'Unsaved changes' : draft.id ? 'All changes saved' : '';
    runPreview();
  }

  async function save() {
    try {
      const payload = { name: draft.name, description: draft.description, enabled: draft.enabled, criteria: draft.criteria };
      const res = draft.id ? await api.profiles.update(draft.id, payload) : await api.profiles.create(payload);
      draft = toDraft(res);
      saved = snapshot(draft);
      lastSelectedId = draft.id;
      history.replaceState(null, '', `#/studio/${draft.id}`);
      toast('Profile saved · all listings re-scored', { type: 'success' });
      await renderList();
      renderEditor();
    } catch (err) {
      toastError(err);
    }
  }

  async function revert() {
    if (!draft.id) {
      draft = null;
      saved = '';
      await renderList();
      if (store.profiles.length) select(store.profiles[0].id);
      else renderEditor();
      return;
    }
    const p = await api.profiles.get(draft.id);
    draft = toDraft(p);
    saved = snapshot(draft);
    renderEditor();
  }

  async function duplicate() {
    if (!(await confirmLeave())) return;
    try {
      const copy = await api.profiles.duplicate(draft.id);
      toast(`Duplicated as “${copy.name}” (disabled)`);
      draft = toDraft(copy);
      saved = snapshot(draft);
      await renderList();
      renderEditor();
    } catch (err) { toastError(err); }
  }

  async function remove() {
    const ok = await confirmDialog(`Delete the profile “${draft.name}”?`, {
      title: 'Delete profile',
      confirmLabel: 'Delete profile',
      danger: true,
      detail: 'Its criteria and reference images are removed and all listings are re-scored. Listings themselves are not deleted.',
    });
    if (!ok) return;
    try {
      await api.profiles.remove(draft.id);
      toast('Profile deleted');
      draft = null;
      saved = '';
      lastSelectedId = null;
      await renderList();
      if (store.profiles.length) select(store.profiles[0].id);
      else renderEditor();
    } catch (err) { toastError(err); }
  }

  // ---- test panel ----------------------------------------------------------------
  const testTitle = h('input', { type: 'text', placeholder: 'Title, e.g. “Yohji asymmetric black wool coat”' });
  const testDesc = h('textarea', { rows: 4, placeholder: 'Paste a caption to see how this profile (with unsaved changes) would score it.' });
  const testOut = h('div', { class: 'test-out' });
  const runPreview = debounce(async () => {
    if (!draft) return;
    const title = testTitle.value.trim();
    const description = testDesc.value.trim();
    if (!title && !description) {
      testOut.replaceChildren(h('p', { class: 'muted small' }, 'Type or paste something to test.'));
      return;
    }
    try {
      const r = await api.profiles.previewText({ id: draft.id, name: draft.name, criteria: draft.criteria }, { title, description });
      const bucketLabel = r.excluded ? 'Would be hidden (excluded)' : { match: 'Would be a match', explore: 'Would go to “Worth a look”', low: 'Low relevance', unscored: 'Not scored' }[r.bucket];
      testOut.replaceChildren(
        h('div', { class: 'test-score' }, scorePill(r.excluded ? 0 : r.overall, r.excluded ? 'excluded' : r.bucket), h('div', null, h('div', null, bucketLabel), h('div', { class: 'muted small' }, `${r.points} points · confidence ${Math.round(r.confidence * 100)}%`))),
        h('div', { class: 'chips-wrap' },
          r.matches.map((m) => h('span', { class: 'chip', title: `${m.kindLabel} · ${m.priorityLabel} · matched “${m.matched}” in ${m.field}` }, `${m.value} +${m.points}`)),
          r.penalties.map((p) => h('span', { class: 'chip', title: `matched “${p.matched}”` }, `✕ ${p.value} ${p.points}`)),
          r.exclusions.map((x) => h('span', { class: 'badge danger' }, `excluded: ${x.value}`)),
          !r.matches.length && !r.penalties.length && !r.exclusions.length ? h('span', { class: 'muted small' }, 'Nothing matched.') : null
        )
      );
    } catch (err) {
      testOut.replaceChildren(h('p', { class: 'muted small' }, err.message));
    }
  }, 220);
  testTitle.addEventListener('input', runPreview);
  testDesc.addEventListener('input', runPreview);

  // ---- reference images ------------------------------------------------------------
  function referencesSection() {
    const wrap = h('div', { class: 'studio-card' });
    const head = h('div', { class: 'studio-card-head' },
      h('h3', null, 'Reference images'),
      h('span', { class: 'badge off', title: 'Visual similarity is planned for a later version' }, 'Not used in scoring yet'));
    if (!draft.id) {
      wrap.append(head, h('p', { class: 'muted small' }, 'Save the profile first, then add reference images.'));
      return wrap;
    }
    const kindSel = h('select', { title: 'Type for new images' }, options(Object.entries(REF_KIND_LABELS).map(([value, label]) => ({ value, label })), 'garment'));
    kindSel.style.width = 'auto';
    const afterAdd = (res) => {
      const failed = res.results.filter((r) => !r.ok);
      const dup = res.results.filter((r) => r.ok && r.duplicate).length;
      for (const f of failed) toast(`${f.path.split(/[\\/]/).pop()}: ${f.error}`, { type: 'error' });
      const added = res.results.filter((r) => r.ok && !r.duplicate).length;
      if (added) toast(`Added ${added} reference image${added > 1 ? 's' : ''}`);
      if (dup) toast(`${dup} image${dup > 1 ? 's were' : ' was'} already in this profile`);
      draft.references = res.profile.references;
      renderList();
      wrap.replaceWith(referencesSection());
    };
    const grid = h('div', { class: 'ref-grid' },
      draft.references.map((r) => {
        const sel = h('select', null, options(Object.entries(REF_KIND_LABELS).map(([value, label]) => ({ value, label })), r.kind));
        sel.addEventListener('change', () => api.profiles.updateReference(r.id, { kind: sel.value }).catch(toastError));
        const note = h('input', { type: 'text', value: r.note || '', placeholder: 'Note' });
        note.addEventListener('change', () => api.profiles.updateReference(r.id, { note: note.value }).catch(toastError));
        return h('div', { class: 'ref-tile' },
          h('div', { class: 'ref-img' }, h('img', { src: imageUrl(r.thumb_file || r.file), alt: '' }),
            h('button', { class: 'icon-btn x', title: 'Remove reference image', onclick: async () => {
              try {
                await api.profiles.removeReference(r.id);
                draft.references = draft.references.filter((x) => x.id !== r.id);
                renderList();
                wrap.replaceWith(referencesSection());
              } catch (err) { toastError(err); }
            } }, icon('x'))),
          sel, note);
      })
    );
    const zone = h('div', { class: 'dropzone' },
      h('div', { class: 'dz-row' },
        h('button', { class: 'btn', onclick: async () => { try { afterAdd(await api.profiles.pickReferences(draft.id, { kind: kindSel.value })); } catch (err) { toastError(err); } } }, icon('upload'), 'Add images'),
        h('span', { class: 'dz-hint' }, 'as'), kindSel,
        h('span', { class: 'dz-hint' }, '— or drop files here. Garments, outfits, moodboards, textures, silhouettes.')),
      draft.references.length ? grid : null
    );
    zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
    zone.addEventListener('dragleave', () => zone.classList.remove('over'));
    zone.addEventListener('drop', async (e) => {
      e.preventDefault();
      zone.classList.remove('over');
      const paths = [...e.dataTransfer.files].map((f) => api.pathForFile(f)).filter(Boolean);
      if (!paths.length) return;
      try { afterAdd(await api.profiles.addReferencePaths(draft.id, paths, { kind: kindSel.value })); } catch (err) { toastError(err); }
    });
    wrap.append(head,
      h('p', { class: 'muted small' }, 'Stored locally in your data folder and prepared for future visual-similarity matching (image embeddings). They do ', h('strong', null, 'not'), ' influence discovery or scores in this version.'),
      zone);
    return wrap;
  }

  // ---- editor ---------------------------------------------------------------------
  function renderEditor() {
    if (!draft) {
      editorEl.replaceChildren(emptyState({
        iconName: 'sliders',
        title: 'No profile selected',
        text: 'Create a search profile to tell Thrift Radar what to prioritise.',
        actions: [h('button', { class: 'btn primary', onclick: () => newProfile() }, icon('plus'), 'New profile')],
      }));
      return;
    }
    const name = h('input', { type: 'text', class: 'profile-name-input', value: draft.name, placeholder: 'Profile name' });
    name.addEventListener('input', () => { draft.name = name.value; markDirty(); });
    const desc = h('textarea', { rows: 3, placeholder: 'Describe the aesthetic in your own words…' });
    desc.value = draft.description;
    desc.addEventListener('input', () => { draft.description = desc.value; markDirty(); });
    const enabled = h('input', { type: 'checkbox', checked: draft.enabled });
    enabled.addEventListener('change', () => { draft.enabled = enabled.checked; markDirty(); });

    const meta = store.meta;
    const positive = meta.positiveKinds.map((kind) => criteriaEditor({ kind, label: meta.kindLabels[kind], items: draft.criteria, onChange: markDirty, help: KIND_HELP[kind] }));
    const exclusions = meta.excludeKinds.map((kind) => criteriaEditor({ kind, label: meta.kindLabels[kind], items: draft.criteria, onChange: markDirty, exclusion: true, help: EXCLUSION_HELP[kind] }));

    const legend = h('div', { class: 'priority-legend small' },
      h('span', { class: 'muted' }, 'Priority (click a chip’s letter to change):'),
      Object.entries(meta.priorities).map(([lvl, p]) => h('span', { class: 'legend-item' }, h('span', { class: ['crit-p', { 1: 'p-low', 2: 'p-med', 3: 'p-high', 4: 'p-ess' }[lvl]] }, p.short), `${p.label} = ${p.points} pt${p.points > 1 ? 's' : ''}`)),
      h('span', { class: 'muted' }, '· Score = 100 × (1 − e^(−points ÷ 7)): a few strong matches already score high.'));

    const saveBtn = h('button', { class: 'btn primary', dataset: { save: '1' }, onclick: save, disabled: !isDirty() && Boolean(draft.id) }, icon('check'), draft.id ? 'Save' : 'Create profile');
    editorEl.replaceChildren(
      h('div', { class: 'studio-editor-head' },
        name,
        h('label', { class: 'check-row', title: 'Disabled profiles do not affect ranking' }, h('span', { class: 'switch' }, enabled, h('span', { class: 'slider' })), 'Enabled'),
        h('span', { class: 'dirty-ind muted small' }),
        h('div', { class: 'spacer' }),
        draft.id ? h('button', { class: 'btn ghost', onclick: duplicate, title: 'Duplicate profile' }, icon('copy'), 'Duplicate') : null,
        draft.id ? h('button', { class: 'btn ghost', onclick: remove, title: 'Delete profile' }, icon('trash'), 'Delete') : null,
        h('button', { class: 'btn', dataset: { save: '1' }, onclick: revert, disabled: !isDirty() && Boolean(draft.id) }, draft.id ? 'Revert' : 'Cancel'),
        saveBtn
      ),
      h('div', { class: 'studio-columns' },
        h('div', { class: 'studio-main' },
          h('div', { class: 'studio-card' },
            h('div', { class: 'studio-card-head' }, h('h3', null, 'Description'), h('span', { class: 'badge off', title: 'Semantic matching is planned for a later version' }, 'Saved for future semantic matching')),
            desc,
            h('p', { class: 'muted small' }, 'Write the aesthetic in plain language. It is stored for future semantic (meaning-based) matching; today’s scores come from the criteria below.')),
          h('div', { class: 'studio-card' },
            h('div', { class: 'studio-card-head' }, h('h3', null, 'What to look for')),
            legend,
            positive),
          h('div', { class: 'studio-card' },
            h('div', { class: 'studio-card-head' }, h('h3', null, 'Exclusions')),
            exclusions),
          referencesSection()
        ),
        h('div', { class: 'studio-side' },
          h('div', { class: 'studio-card sticky' },
            h('div', { class: 'studio-card-head' }, h('h3', null, 'Test a caption'), icon('flask')),
            h('div', { class: 'field' }, testTitle),
            h('div', { class: 'field', style: { marginTop: '8px' } }, testDesc),
            testOut)
        )
      )
    );
    markDirty();
  }

  (async () => {
    await renderList();
    const ids = store.profiles.map((p) => p.id);
    if (selectedId && ids.includes(selectedId)) await select(selectedId);
    else if (ids.length) await select(ids[0]);
    else renderEditor();
  })();

  return {
    canLeave: confirmLeave,
    refresh: (scope) => {
      if (scope === 'profiles' && !isDirty()) renderList();
    },
  };
}
