'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeText, buildTermMatcher, makeDoc } = require('../../src/core/classification/normalize');
const { canonicalizeUrl, detectPlatform, extractSourceId, extractHandle } = require('../../src/core/discovery/urls');
const { normalizeListingInput } = require('../../src/core/discovery/listingInput');

const matches = (term, text) => buildTermMatcher(term)(makeDoc(text));

test('normalizeText folds width, case and Latin accents but keeps Japanese marks', () => {
  assert.equal(normalizeText('ＣＯＭＭＥ des Garçons'), 'comme des garcons');
  assert.equal(normalizeText('Comme-des-Garçons / Homme_Plus'), 'comme des garcons homme plus');
  assert.equal(normalizeText('ギャルソン'), 'ギャルソン');
  assert.equal(normalizeText("“Y’s” for men"), "y's for men");
});

test('term matching: whole words, plurals, CJK substrings and hashtags', () => {
  assert.ok(matches('jacket', 'Vintage jackets lot'));
  assert.ok(!matches('cap', 'capsule collection'));
  assert.ok(matches('yohji yamamoto', '#yohjiyamamotopourhomme archive'));
  assert.ok(matches('ヨウジヤマモト', 'ヨウジヤマモトのジャケット'));
  assert.ok(matches('Number (N)ine', 'number (n)ine hoodie'));
  assert.ok(matches("y's", "Y's for men coat"));
  assert.ok(!matches('black', 'blackish'));
});

test('URL canonicalisation removes tracking noise but keeps identity', () => {
  assert.equal(canonicalizeUrl('https://www.instagram.com/p/ABC123/?igsh=xyz&utm_source=ig'), 'https://instagram.com/p/ABC123');
  assert.equal(canonicalizeUrl('instagram.com/p/ABC123'), 'https://instagram.com/p/ABC123');
  assert.equal(canonicalizeUrl('https://m.facebook.com/marketplace/item/123/?ref=share#x'), 'https://facebook.com/marketplace/item/123');
  assert.equal(canonicalizeUrl('https://shop.example.com/item?id=5&b=2'), 'https://shop.example.com/item?b=2&id=5');
  assert.equal(canonicalizeUrl('javascript:alert(1)'), null);
});

test('platform detection and source ids', () => {
  assert.equal(detectPlatform('https://www.carousell.ph/p/yohji-coat-1234567/'), 'carousell');
  assert.equal(extractSourceId('carousell', 'https://www.carousell.ph/p/yohji-coat-1234567/'), '1234567');
  assert.equal(extractSourceId('instagram', 'https://www.instagram.com/reel/Cx_9a-B/'), 'Cx_9a-B');
  assert.equal(extractSourceId('mercari_jp', 'https://jp.mercari.com/item/m12345678901'), 'm12345678901');
  assert.equal(extractSourceId('shopee', 'https://shopee.ph/Yohji-coat-i.111.222'), '111.222');
  assert.equal(extractSourceId('facebook', 'https://www.facebook.com/marketplace/item/998877/'), '998877');
  assert.equal(detectPlatform('https://someshop.ph/item/1'), 'website');
  assert.equal(extractHandle('instagram', 'https://www.instagram.com/archive.room/'), 'archive.room');
  assert.equal(extractHandle('instagram', 'https://www.instagram.com/p/ABC/'), null);
});

test('listing input validation', () => {
  const r = normalizeListingInput({ url: 'instagram.com/p/XYZ', title: '', description: 'CDG coat\nsize M, PM for price' });
  assert.equal(r.platform, 'instagram');
  assert.equal(r.source_listing_id, 'XYZ');
  assert.equal(r.title, 'CDG coat');
  assert.equal(r.price_note, 'PM for price');
  assert.equal(r.currency, 'PHP');
  for (const caption of ['PM is the key', 'pmik po', 'Price? DM me', 'price via PM']) {
    assert.equal(normalizeListingInput({ title: 'Kapital jacket', description: caption }).price_note, 'PM for price', caption);
  }
  assert.equal(normalizeListingInput({ title: 'Kapital jacket', description: 'pm me for measurements', price_amount: 900 }).price_note, '');
  assert.equal(normalizeListingInput({ title: 'Kapital jacket', description: 'shipped by 5pm' }).price_note, '');
  assert.equal(normalizeListingInput({ title: 'x', price_amount: '12,500' }).price_amount, 12500);
  assert.throws(() => normalizeListingInput({}), /at least a title/);
  assert.throws(() => normalizeListingInput({ title: 'x', price_amount: 'abc' }), /number/);
  assert.throws(() => normalizeListingInput({ title: 'x', currency: 'PESO' }), /3-letter/);
  assert.throws(() => normalizeListingInput({ title: 'x', url: 'notaurl with spaces' }), /valid/);
  assert.throws(() => normalizeListingInput({ title: 'x', origin: 'scraped' }), /origin/);
});
