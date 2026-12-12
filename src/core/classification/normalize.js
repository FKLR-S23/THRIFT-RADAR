'use strict';

/**
 * Text normalisation shared by profile terms and listing text, so both sides
 * are always compared in the same form.
 *
 *  - NFKC folds full-width/half-width Japanese and Latin forms (Ｙｏｈｊｉ -> Yohji, ｶ -> カ).
 *  - Latin diacritics are removed (garçons -> garcons) WITHOUT touching
 *    Japanese voiced marks (only U+0300–U+036F are stripped).
 *  - Everything except letters, digits and apostrophes becomes a space, so
 *    "comme-des-garcons", "(N)ine" and "#archive" tokenise consistently.
 */
function normalizeText(input) {
  if (input === null || input === undefined) return '';
  let s = String(input).normalize('NFKC').toLowerCase();
  s = s.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC');
  s = s.replace(/[‘’ʼ`´]/g, "'");
  s = s.replace(/[^\p{L}\p{N}']+/gu, ' ');
  // drop apostrophes that are not inside a word (e.g. quotes)
  s = s.replace(/(^|\s)'+|'+(?=\s|$)/g, '$1');
  return s.replace(/\s+/g, ' ').trim();
}

const CJK_RE = /[぀-ヿ㐀-鿿豈-﫿ｦ-ﾟ]/;

function hasCjk(s) {
  return CJK_RE.test(s);
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Builds a matcher for one normalised term.
 *  - CJK terms: plain substring match (Japanese has no spaces between words).
 *  - Latin terms: whole-word match, tolerant of a plural "s"/"es" on the last word.
 *  - Multi-word Latin terms (>= 6 letters when joined) also match a single
 *    hashtag-style token that starts with the joined form, e.g.
 *    "yohji yamamoto" matches "#yohjiyamamotopourhomme".
 */
function buildTermMatcher(term) {
  const t = normalizeText(term);
  if (!t) return null;
  if (hasCjk(t)) {
    const compact = t.replace(/\s+/g, '');
    return (doc) => doc.text.includes(t) || (compact !== t && doc.compact.includes(compact));
  }
  const words = t.split(' ');
  const last = words[words.length - 1];
  const pluralOk = /^[a-z]{3,}$/.test(last) && !last.endsWith('s');
  const pattern =
    words.slice(0, -1).map(escapeRegExp).join(' ') +
    (words.length > 1 ? ' ' : '') +
    escapeRegExp(last) +
    (pluralOk ? '(?:e?s)?' : '');
  const re = new RegExp(`(?:^| )${pattern}(?= |$)`);
  const joined = words.join('');
  const hashtagOk = words.length > 1 && joined.length >= 6;
  return (doc) => {
    if (re.test(doc.text)) return true;
    if (hashtagOk) {
      for (const tok of doc.tokens) {
        if (tok.length >= joined.length && tok.startsWith(joined)) return true;
      }
    }
    return false;
  };
}

/** Prepares a piece of listing text for repeated matching. */
function makeDoc(raw) {
  const text = normalizeText(raw);
  return {
    raw: raw || '',
    text,
    tokens: text ? text.split(' ') : [],
    compact: text.replace(/\s+/g, ''),
  };
}

function countWords(raw) {
  const t = normalizeText(raw);
  if (!t) return 0;
  let n = t.split(' ').length;
  // Japanese text has no spaces; approximate 1 "word" per 2 CJK characters.
  const cjk = (t.match(new RegExp(CJK_RE.source, 'g')) || []).length;
  if (cjk) n += Math.floor(cjk / 2);
  return n;
}

module.exports = { normalizeText, buildTermMatcher, makeDoc, countWords, hasCjk };
