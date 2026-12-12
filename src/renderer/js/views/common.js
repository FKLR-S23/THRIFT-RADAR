import { h, options } from '../dom.js';
import { icon } from '../icons.js';
import { store } from '../store.js';

export function viewHead(title, subtitle, actions = []) {
  return h('div', { class: 'view-head' },
    h('div', null, h('h1', null, title), subtitle ? h('div', { class: 'subtitle' }, subtitle) : null),
    h('div', { class: 'actions' }, actions)
  );
}

export function emptyState({ iconName = 'radar', title, text, actions = [] }) {
  return h('div', { class: 'empty' }, icon(iconName), h('h3', null, title), text ? h('p', null, text) : null, actions.length ? h('div', { class: 'actions' }, actions) : null);
}

export function platformFilter(value, onChange) {
  const sel = h('select', { title: 'Platform' }, options([{ value: '', label: 'All platforms' }, ...store.platforms.map((p) => ({ value: p.key, label: p.name.replace(/ \(.*\)$/, '') }))], value || ''));
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

export function selectFilter(list, value, onChange, title) {
  const sel = h('select', { title }, options(list, value ?? ''));
  sel.addEventListener('change', () => onChange(sel.value));
  return sel;
}

export function searchBox(value, onChange, placeholder = 'Search title, caption, brand, seller…') {
  const input = h('input', { type: 'search', placeholder, value: value || '' });
  let t;
  input.addEventListener('input', () => {
    clearTimeout(t);
    t = setTimeout(() => onChange(input.value.trim()), 250);
  });
  return input;
}

export function checkFilter(label, checked, onChange) {
  const cb = h('input', { type: 'checkbox', checked });
  cb.addEventListener('change', () => onChange(cb.checked));
  return h('label', { class: 'check-row small' }, cb, label);
}

export function segmented(items, active, onChange) {
  const wrap = h('div', { class: 'segmented', role: 'tablist' });
  for (const it of items) {
    const b = h('button', { class: it.value === active ? 'active' : '', role: 'tab', type: 'button', dataset: { value: it.value } }, it.label, it.count !== undefined ? h('span', { class: 'n' }, String(it.count)) : null);
    b.addEventListener('click', () => onChange(it.value));
    wrap.appendChild(b);
  }
  return wrap;
}

/** Keeps the scroll position of the main pane across a re-render. */
export async function preserveScroll(fn) {
  const main = document.getElementById('main');
  const top = main.scrollTop;
  await fn();
  main.scrollTop = top;
}
