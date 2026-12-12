import { h, options } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';
import { openModal } from './modal.js';

const PRIORITY_CLASS = { 1: 'p-low', 2: 'p-med', 3: 'p-high', 4: 'p-ess' };

function norm(s) {
  return String(s || '').normalize('NFKC').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();
}

/** Built-in spellings for a value (from the shared vocabulary), if any. */
export function builtInAliases(kind, value) {
  const meta = store.meta;
  const group = meta?.kindToGroup?.[kind];
  if (!group) return [];
  const entries = meta.vocabulary?.[group] || {};
  const v = norm(value);
  for (const [canonical, aliases] of Object.entries(entries)) {
    if (norm(canonical) === v || aliases.some((a) => norm(a) === v)) return [canonical, ...aliases].filter((a) => norm(a) !== v);
  }
  return [];
}

function editAliases(item, onDone) {
  const input = h('input', { type: 'text', value: (item.aliases || []).join(', '), placeholder: 'Comma-separated alternative spellings' });
  const builtIn = builtInAliases(item.kind, item.value);
  const m = openModal({
    title: `Aliases · ${item.value}`,
    size: 'narrow',
    body: h('div', null,
      h('div', { class: 'field' }, h('label', null, 'Your aliases'), input,
        h('div', { class: 'hint' }, 'Other spellings to match, e.g. abbreviations, Japanese spellings, common typos.')),
      builtIn.length ? h('p', { class: 'muted small' }, 'Already matched automatically: ', builtIn.join(', ')) : null
    ),
    footer: [
      h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Cancel'),
      h('button', { class: 'btn primary', onclick: () => {
        item.aliases = input.value.split(',').map((s) => s.trim()).filter(Boolean);
        m.close(true);
        onDone();
      } }, 'Apply'),
    ],
  });
}

/**
 * Chip editor for one criterion kind.
 * @param {object} opts { kind, label, items (array, mutated in place), onChange, exclusion }
 */
export function criteriaEditor({ kind, label, items, onChange, exclusion = false, help = '' }) {
  const meta = store.meta;
  const priorities = meta.priorities;
  const group = meta.kindToGroup[kind];
  const listId = `dl-${kind}`;
  const datalist = group ? h('datalist', { id: listId }, (meta.suggestions[group] || []).map((s) => h('option', { value: s }))) : null;

  const chips = h('div', { class: 'crit-chips' });
  const countEl = h('span', { class: 'crit-count' });
  const input = h('input', { type: 'text', placeholder: exclusion ? 'Add exclusion…' : 'Add… (Enter; commas for several)', list: datalist ? listId : null });
  const prioritySel = exclusion
    ? null
    : h('select', { class: 'crit-priority-select', title: 'Priority for new entries' }, options(Object.entries(priorities).map(([v, p]) => ({ value: v, label: `${p.label} · ${p.points} pt${p.points > 1 ? 's' : ''}` })), '2'));

  function renderChips() {
    const mine = items.filter((i) => i.kind === kind);
    countEl.textContent = mine.length ? String(mine.length) : '';
    chips.replaceChildren(
      ...mine.map((item) => {
        const builtIn = builtInAliases(kind, item.value);
        const tip = [
          builtIn.length ? `Also matches: ${builtIn.slice(0, 8).join(', ')}${builtIn.length > 8 ? '…' : ''}` : null,
          item.aliases?.length ? `Your aliases: ${item.aliases.join(', ')}` : null,
          'Double-click to edit aliases',
        ].filter(Boolean).join('\n');
        const chip = h('span', { class: ['crit-chip', exclusion && 'excl'], title: tip });
        if (!exclusion) {
          const p = priorities[item.priority] || priorities[2];
          const pb = h('button', { class: ['crit-p', PRIORITY_CLASS[item.priority]], type: 'button', title: `Priority: ${p.label} (${p.points} pts) — click to change` }, p.short);
          pb.addEventListener('click', () => {
            item.priority = (item.priority % 4) + 1;
            renderChips();
            onChange();
          });
          chip.appendChild(pb);
        }
        chip.appendChild(h('span', { class: 'crit-v' }, item.value));
        if (item.aliases?.length) chip.appendChild(h('span', { class: 'crit-alias' }, `+${item.aliases.length}`));
        chip.appendChild(h('button', { class: 'crit-x', type: 'button', title: 'Remove', onclick: () => {
          items.splice(items.indexOf(item), 1);
          renderChips();
          onChange();
        } }, icon('x')));
        chip.addEventListener('dblclick', () => editAliases(item, () => { renderChips(); onChange(); }));
        return chip;
      })
    );
    if (!mine.length) chips.appendChild(h('span', { class: 'muted small' }, exclusion ? 'None' : 'Nothing yet'));
  }

  function add() {
    const values = input.value.split(',').map((s) => s.trim()).filter(Boolean);
    let added = 0;
    for (const value of values) {
      if (items.some((i) => i.kind === kind && i.value.toLowerCase() === value.toLowerCase())) continue;
      items.push({ kind, value: value.slice(0, 120), priority: exclusion ? 0 : Number(prioritySel.value), aliases: [] });
      added += 1;
    }
    input.value = '';
    if (added) {
      renderChips();
      onChange();
    }
  }
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      add();
    }
  });

  renderChips();
  return h('div', { class: ['crit-group', exclusion && 'excl'] },
    h('div', { class: 'crit-head' }, h('span', { class: 'crit-label' }, label), countEl, help ? h('span', { class: 'crit-help muted small' }, help) : null),
    chips,
    h('div', { class: 'crit-add' }, input, prioritySel, h('button', { class: 'btn small', type: 'button', onclick: add }, 'Add')),
    datalist
  );
}
