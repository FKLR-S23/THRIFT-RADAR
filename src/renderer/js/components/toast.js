import { h } from '../dom.js';
import { icon } from '../icons.js';

export function toast(message, { type = 'info', action = null, timeout = 3800 } = {}) {
  const root = document.getElementById('toast-root');
  const el = h(
    'div',
    { class: ['toast', type], role: type === 'error' ? 'alert' : 'status' },
    icon(type === 'error' ? 'alert' : type === 'success' ? 'check' : 'info'),
    h('span', null, message),
    action ? h('button', { class: 'btn small toast-action', onclick: () => { action.onClick(); el.remove(); } }, action.label) : null
  );
  el.querySelector('svg').style.width = '15px';
  el.querySelector('svg').style.flex = 'none';
  root.appendChild(el);
  setTimeout(() => el.remove(), type === 'error' ? Math.max(timeout, 6000) : timeout);
  return el;
}

export function toastError(err) {
  toast(err && err.message ? err.message : String(err), { type: 'error' });
}
