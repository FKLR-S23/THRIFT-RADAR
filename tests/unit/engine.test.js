'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { classify } = require('../../src/core/classification/engine');
const { DEFAULTS } = require('../../src/core/repositories/settings');

const scoring = { ...DEFAULTS.scoring };
const profile = {
  id: 1,
  name: 'Japanese Archive',
  criteria: [
    { kind: 'brand', value: 'Yohji Yamamoto', priority: 3 },
    { kind: 'brand', value: 'Comme des Garçons', priority: 3 },
    { kind: 'construction', value: 'asymmetric', priority: 3 },
    { kind: 'color', value: 'black', priority: 2 },
    { kind: 'category', value: 'jacket', priority: 2 },
    { kind: 'silhouette', value: 'oversized', priority: 2 },
    { kind: 'color', value: 'grey', priority: 1 },
    { kind: 'category', value: 'knitwear', priority: 1 },
    { kind: 'exclude_keyword', value: 'inspired', priority: 0 },
    { kind: 'exclude_brand', value: 'Shein', priority: 0 },
    { kind: 'exclude_category', value: 'footwear', priority: 0 },
  ],
};
const other = { id: 2, name: 'Workwear', criteria: [{ kind: 'brand', value: 'Kapital', priority: 4 }] };
const run = (listing, extra = {}) => classify(listing, { profiles: [profile], scoring, ...extra });

test('strong text match is a high-relevance match with an explanation', () => {
  const r = run({ title: 'Yohji Yamamoto asymmetric black jacket', description: 'Made in Japan, size 3, good condition overall' });
  assert.equal(r.bucket, 'match');
  assert.equal(r.relevanceLevel, 'high');
  assert.ok(r.overall >= 70);
  assert.equal(r.imageScore, null, 'image stage is not available in V1');
  assert.deepEqual(r.matchedProfiles.map((p) => p.name), ['Japanese Archive']);
  assert.ok(r.explanation.some((e) => e.type === 'match' && e.text.startsWith('Yohji Yamamoto')));
  assert.ok(r.explanation.some((e) => e.type === 'note' && /Text-only/.test(e.text)));
});

test('aliases: Japanese, abbreviations and Filipino colour words match', () => {
  const r = run({ title: 'CDG ジャケット', description: 'itim, asymmetrical hem' });
  const values = r.perProfile[0].matches.map((m) => m.value).sort();
  assert.deepEqual(values, ['Comme des Garçons', 'asymmetric', 'black', 'jacket']);
});

test('more priority points never lowers the score (monotonic)', () => {
  const a = run({ title: 'Yohji Yamamoto coat' }).overall;
  const b = run({ title: 'Yohji Yamamoto black coat' }).overall;
  const c = run({ title: 'Yohji Yamamoto black asymmetric coat' }).overall;
  assert.ok(a < b && b < c, `${a} < ${b} < ${c}`);
  assert.ok(c <= 100);
});

test('hard exclusion via brand/title hides the listing; description mention only penalises', () => {
  const hard = run({ title: 'Shein asymmetric black jacket' });
  assert.equal(hard.bucket, 'excluded');
  assert.equal(hard.perProfile[0].excluded, true);

  const soft = run({ title: 'Yohji Yamamoto asymmetric black jacket', description: 'not from Shein, the real thing, made in Japan' });
  assert.equal(soft.perProfile[0].excluded, false);
  assert.equal(soft.perProfile[0].penalties.length, 1);
  const clean = run({ title: 'Yohji Yamamoto asymmetric black jacket', description: 'the real thing, made in Japan' });
  assert.ok(soft.overall < clean.overall);

  const kw = run({ title: 'Yohji inspired asymmetric black jacket' });
  assert.equal(kw.perProfile[0].excluded, false, 'excluded keywords never hide');
  assert.ok(kw.explanation.some((e) => e.type === 'penalty'));
});

test('excluded category only applies to the title/category field, not passing mentions', () => {
  assert.equal(run({ title: 'Yohji boots', category: 'footwear' }).bucket, 'excluded');
  const r = run({ title: 'Yohji Yamamoto jacket', description: 'pairs well with boots' });
  assert.notEqual(r.bucket, 'excluded');
});

test('a listing can match several profiles; an exclusion in one does not hide it from the other', () => {
  const r = classify({ title: 'Shein x Kapital boro jacket' }, { profiles: [profile, other], scoring });
  assert.equal(r.perProfile.find((p) => p.profileId === 1).excluded, true);
  assert.equal(r.bucket, 'match');
  assert.deepEqual(r.matchedProfiles.map((p) => p.name), ['Workwear']);

  const both = classify({ title: 'Kapital x Yohji Yamamoto asymmetric jacket' }, { profiles: [profile, other], scoring });
  assert.equal(both.matchedProfiles.length, 2);
});

test('generic attributes alone go to "Worth a look", not Matches', () => {
  const r = run({ title: 'Grey knit sweater', description: 'soft, oversized' });
  assert.ok(r.perProfile[0].textScore >= scoring.matchThreshold, 'scores above the match threshold…');
  assert.equal(r.bucket, 'explore', '…but without a distinctive signal it is exploration');
});

test('low-information listings are explored, not discarded', () => {
  const r = run({ title: 'ukay find' });
  assert.equal(r.confidence < 0.5, true);
  assert.equal(r.bucket, 'explore');
  const rich = run({ title: 'Plain blue denim shorts', description: 'summer collection for beach and casual daily wear, size M, great condition' });
  assert.equal(rich.bucket, 'low');
});

test('seller context adds a capped boost but can never create a match on its own', () => {
  const seller = { brands: ['Yohji Yamamoto', 'Comme des Garçons'], aesthetic: 'asymmetric, black, oversized pieces' };
  const r = run({ title: 'nice top for sale', description: 'message me for details and measurements please' }, { seller });
  assert.equal(r.perProfile[0].textScore, 0);
  assert.equal(r.perProfile[0].sellerBoost, scoring.sellerContextCap);
  assert.equal(r.bucket, 'explore');
  assert.ok(r.explanation.some((e) => e.type === 'seller'));

  const withText = run({ title: 'Yohji Yamamoto jacket' }, { seller });
  const without = run({ title: 'Yohji Yamamoto jacket' });
  assert.ok(withText.overall > without.overall);
  assert.ok(withText.overall - without.overall <= scoring.sellerContextCap);
});

test('no enabled profiles -> unscored', () => {
  const r = classify({ title: 'Yohji jacket' }, { profiles: [], scoring });
  assert.equal(r.bucket, 'unscored');
  assert.equal(r.overall, null);
});

test('image scores are combined separately when a future image stage provides them', () => {
  const imageStage = { available: true, status: 'ok', scoreListing: () => ({ score: 100 }) };
  const r = classify({ title: 'Yohji Yamamoto coat' }, { profiles: [profile], scoring: { ...scoring, textWeight: 1, imageWeight: 1 }, imageStage });
  const p = r.perProfile[0];
  assert.equal(p.imageScore, 100);
  assert.equal(p.overall, Math.round((p.textScore + 100) / 2));
});
