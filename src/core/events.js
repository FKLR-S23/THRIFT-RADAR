'use strict';

/**
 * Minimal synchronous event bus used to keep modules decoupled
 * (discovery -> classification -> notifications -> UI refresh).
 * A failing listener is logged and never breaks the emitter or other listeners.
 *
 * Events:
 *   listing:created     { id, origin }
 *   listing:updated     { id }
 *   listing:classified  { id, isNew }
 *   listings:rescored   { count }
 *   notification:created{ id, type }
 *   data:changed        { scope }
 */
function createEventBus(log = () => {}) {
  const listeners = new Map();
  return {
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, []);
      listeners.get(name).push(fn);
      return () => listeners.set(name, listeners.get(name).filter((f) => f !== fn));
    },
    emit(name, payload) {
      for (const fn of listeners.get(name) || []) {
        try {
          fn(payload);
        } catch (err) {
          log(`Event listener for "${name}" failed: ${err && err.stack ? err.stack : err}`);
        }
      }
    },
  };
}

module.exports = { createEventBus };
