'use strict';

/** Small shared helpers for the core. No Electron imports allowed in src/core. */

function nowIso() {
  return new Date().toISOString();
}

function parseJson(text, fallback) {
  if (text === null || text === undefined || text === '') return fallback;
  try {
    return JSON.parse(text);
  } catch {
    return fallback;
  }
}

function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

function str(v, max = 10000) {
  if (v === null || v === undefined) return '';
  return String(v).trim().slice(0, max);
}

function optStr(v, max = 10000) {
  const s = str(v, max);
  return s === '' ? null : s;
}

/** Returns an ISO string for a parseable date input, or null. */
function optDate(v) {
  if (v === null || v === undefined || v === '') return null;
  const d = new Date(v);
  if (Number.isNaN(d.getTime())) throw new ValidationError(`Invalid date: ${v}`);
  return d.toISOString();
}

function optNumber(v, { min = -Infinity, max = Infinity, label = 'value' } = {}) {
  if (v === null || v === undefined || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).replace(/[,\s]/g, ''));
  if (!Number.isFinite(n)) throw new ValidationError(`${label} must be a number`);
  if (n < min || n > max) throw new ValidationError(`${label} must be between ${min} and ${max}`);
  return n;
}

function isHttpUrl(v) {
  try {
    const u = new URL(v);
    return u.protocol === 'http:' || u.protocol === 'https:';
  } catch {
    return false;
  }
}

class ValidationError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ValidationError';
    this.userFacing = true;
  }
}

class NotFoundError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFoundError';
    this.userFacing = true;
  }
}

class NotSupportedError extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotSupportedError';
    this.userFacing = true;
  }
}

module.exports = {
  nowIso,
  parseJson,
  clamp,
  str,
  optStr,
  optDate,
  optNumber,
  isHttpUrl,
  ValidationError,
  NotFoundError,
  NotSupportedError,
};
