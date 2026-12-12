import { h } from '../dom.js';
import { icon } from '../icons.js';

const stack = [];

/**
 * Opens a modal. `body` and `footer` are nodes (or arrays of nodes).
 * Returns { close, el, setTitle }. Escape closes the top-most modal unless
 * `beforeClose` returns false.
 */
export function openModal({ title, body, footer, size = '', onClose, beforeClose, headExtra } = {}) {
  const root = document.getElementById('modal-root');
  const titleEl = h('h2', null, title || '');
  const modal = h(
    'div',
    { class: ['modal', size], role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'modal-head' }, titleEl, headExtra || null, h('button', { class: 'icon-btn', title: 'Close (Esc)', onclick: () => api.close() }, icon('x'))),
    h('div', { class: 'modal-body' }, body),
    footer ? h('div', { class: 'modal-foot' }, footer) : null
  );
  const backdrop = h('div', { class: 'modal-backdrop' }, modal);
  let downOnBackdrop = false;
  backdrop.addEventListener('mousedown', (e) => {
    downOnBackdrop = e.target === backdrop;
  });
  backdrop.addEventListener('mouseup', (e) => {
    if (downOnBackdrop && e.target === backdrop) api.close();
  });

  const api = {
    el: modal,
    closed: false,
    async close(force = false) {
      if (api.closed) return;
      if (!force && beforeClose && (await beforeClose()) === false) return;
      api.closed = true;
      backdrop.remove();
      const i = stack.indexOf(api);
      if (i >= 0) stack.splice(i, 1);
      if (onClose) onClose();
    },
    setTitle(t) {
      titleEl.textContent = t;
    },
  };
  stack.push(api);
  root.appendChild(backdrop);
  const first = modal.querySelector('input:not([type=hidden]), textarea, select');
  if (first) setTimeout(() => first.focus(), 30);
  return api;
}

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && stack.length) {
    e.preventDefault();
    stack[stack.length - 1].close();
  }
});

export function confirmDialog(message, { title = 'Are you sure?', confirmLabel = 'Confirm', danger = false, detail = null } = {}) {
  return new Promise((resolve) => {
    let result = false;
    const m = openModal({
      title,
      size: 'narrow',
      body: h('div', null, h('p', { style: { margin: '0 0 6px' } }, message), detail ? h('p', { class: 'muted small' }, detail) : null),
      footer: [
        h('button', { class: 'btn ghost', onclick: () => m.close() }, 'Cancel'),
        h('button', { class: ['btn', danger ? 'danger' : 'primary'], onclick: () => { result = true; m.close(); } }, confirmLabel),
      ],
      onClose: () => resolve(result),
    });
  });
}
