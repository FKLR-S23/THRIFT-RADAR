'use strict';

/**
 * Optional demo data, loaded only when you press "Load sample listings" in
 * Settings. Every item has origin = 'sample', is badged SAMPLE in the UI, has
 * no real URL, never triggers notifications, and can be removed in one click.
 * Sellers, titles and prices are fictional.
 */

const SHAPES = {
  jacket: 'M120 110 L172 88 L200 128 L228 88 L280 110 L344 210 L312 232 L292 200 L292 410 L108 410 L108 200 L88 232 L56 210 Z',
  coat: 'M124 100 L174 80 L200 130 L226 80 L276 100 L340 220 L310 240 L294 212 L306 462 L94 462 L106 212 L90 240 L60 220 Z',
  trousers: 'M128 86 L272 86 L298 456 L222 456 L200 196 L178 456 L102 456 Z',
  shirt: 'M126 106 L176 90 L200 114 L224 90 L274 106 L334 186 L306 206 L290 182 L290 392 L110 392 L110 182 L94 206 L66 186 Z',
  knit: 'M130 104 Q200 84 270 104 L338 230 L308 246 L286 206 L286 396 Q200 410 114 396 L114 206 L92 246 L62 230 Z',
  boots: 'M150 116 L222 116 L224 352 L306 376 L310 430 L148 430 Z',
  bag: 'M110 190 L290 190 L306 430 L94 430 Z M156 190 Q156 112 200 112 Q244 112 244 190 L230 190 Q230 128 200 128 Q170 128 170 190 Z',
};

function sampleSvg(shape, fill, label) {
  const safe = String(label).replace(/[<>&"]/g, '');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="500" viewBox="0 0 400 500">
<rect width="400" height="500" fill="#1a1a1c"/>
<rect x="12" y="12" width="376" height="476" fill="none" stroke="#2c2c30" stroke-width="2"/>
<path d="${SHAPES[shape] || SHAPES.jacket}" fill="${fill}" fill-rule="evenodd" stroke="#3a3a3f" stroke-width="2"/>
<text x="24" y="40" font-family="Consolas, monospace" font-size="14" letter-spacing="3" fill="#6f6f76">SAMPLE</text>
<text x="200" y="484" text-anchor="middle" font-family="Consolas, monospace" font-size="13" letter-spacing="2" fill="#56565c">${safe}</text>
</svg>`;
}

const hoursAgo = (h) => new Date(Date.now() - h * 3600000).toISOString();

const SAMPLE_SELLERS = [
  {
    alias: 'Sample · Archive Room MNL',
    platform: 'instagram',
    handle: 'sample_archive_room',
    brands: ['Yohji Yamamoto', 'Comme des Garçons', 'Issey Miyake'],
    aesthetic: 'Japanese archive, mostly black tailoring and asymmetric pieces',
    notes: 'SAMPLE SELLER — fictional, created by “Load sample listings”.',
  },
  {
    alias: 'Sample · Ukay Finds QC',
    platform: 'facebook',
    handle: 'sample_ukay_finds',
    brands: ['Kapital', 'Hysteric Glamour'],
    aesthetic: 'Mixed ukay bales, workwear and Japanese brands',
    notes: 'SAMPLE SELLER — fictional, created by “Load sample listings”.',
  },
];

const SAMPLE_LISTINGS = [
  {
    seller: 0, platform: 'instagram', shape: 'jacket', fill: '#0f0f10', label: 'JACKET',
    title: 'Yohji Yamamoto Pour Homme AD1998 asymmetric wool gabardine jacket',
    description: 'Black wool gabardine, asymmetric front closure, raw hem cuffs. Size 3. Made in Japan. Good condition.',
    brand: 'Yohji Yamamoto', category: 'jacket', size: '3', price_amount: 8900, posted: 30,
  },
  {
    seller: 0, platform: 'instagram', shape: 'coat', fill: '#141416', label: 'COAT',
    title: 'CDG Homme Plus deconstructed long coat',
    description: 'Comme des Garçons Homme Plus, layered panels, exposed seams, charcoal. AD2004.',
    brand: 'Comme des Garçons Homme Plus', category: 'coat', size: 'M', price_amount: 14500, posted: 52,
  },
  {
    seller: 1, platform: 'facebook', shape: 'trousers', fill: '#2a2620', label: 'TROUSERS',
    title: 'Kapital sashiko patchwork wide pants',
    description: 'Indigo boro sashiko patchwork, wide leg. Size 2. PM for price.',
    brand: 'Kapital', category: 'trousers', size: '2', price_amount: null, posted: 6,
  },
  {
    seller: 0, platform: 'carousell', shape: 'shirt', fill: '#d8d3c8', label: 'SHIRT',
    title: 'Issey Miyake pleated shirt',
    description: 'Ecru pleated cotton shirt, boxy fit.',
    brand: 'Issey Miyake', category: 'shirt', size: '2', price_amount: 3200, posted: 80,
  },
  {
    seller: null, seller_name: 'sample_closet_clearout', platform: 'carousell', shape: 'knit', fill: '#3b3b40', label: 'KNIT',
    title: 'Grey knit sweater', description: 'Soft knit, oversized.', brand: '', category: 'knitwear', size: 'L', price_amount: 450, posted: 4,
  },
  {
    seller: 1, platform: 'facebook', shape: 'jacket', fill: '#1d1d20', label: 'UKAY',
    title: 'ukay find', description: '', brand: '', category: '', size: '', price_amount: 350, posted: 2,
  },
  {
    seller: null, seller_name: 'sample_mercari_buyer', platform: 'mercari_jp', shape: 'trousers', fill: '#121213', label: 'SAROUEL',
    title: 'ヨウジヤマモト サルエルパンツ 黒', description: 'Yohji Yamamoto sarouel trousers, black. Japanese listing.',
    brand: '', category: '', size: '2', price_amount: 18000, currency: 'JPY', posted: 20,
  },
  {
    seller: null, seller_name: 'sample_fast_fashion', platform: 'shopee', shape: 'coat', fill: '#2b2b2b', label: 'EXCLUDED',
    title: 'Shein Yohji inspired drape coat', description: 'Inspired by Japanese designers. Brand new.', brand: 'Shein',
    category: 'coat', size: 'M', price_amount: 900, posted: 1,
  },
  {
    seller: 0, platform: 'instagram', shape: 'boots', fill: '#0c0c0d', label: 'BOOTS',
    title: 'Undercover leather boots', description: 'Black leather, worn a few times. Size 27.', brand: 'Undercover',
    category: 'footwear', size: '27', price_amount: 6800, posted: 12, availability: 'reserved',
  },
  {
    seller: null, seller_name: 'sample_tokyo_select', platform: 'grailed', shape: 'bag', fill: '#26241f', label: 'BAG',
    title: 'Number (N)ine canvas bag', description: 'Canvas tote, distressed. Archive.', brand: 'Number (N)ine',
    category: 'bag', size: 'OS', price_amount: 95, currency: 'USD', posted: 140, availability: 'sold',
  },
];

module.exports = { SAMPLE_SELLERS, SAMPLE_LISTINGS, sampleSvg, hoursAgo };
