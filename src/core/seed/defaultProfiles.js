'use strict';

/**
 * Profiles created on first launch only. They are ordinary profiles:
 * fully editable, removable, and never re-created once deleted.
 * Priority: 1 Low · 2 Medium · 3 High · 4 Essential.
 */

const c = (kind, priority, values) => values.map((value) => ({ kind, priority, value }));

const JAPANESE_ARCHIVE = {
  name: 'Japanese Archive',
  description:
    'Japanese archive clothing, experimental tailoring, darkwear, asymmetrical construction, layered silhouettes, and unusual garment proportions.',
  enabled: true,
  color: '#b9a16b',
  criteria: [
    ...c('style_tag', 3, ['japanese archive']),
    ...c('style_tag', 2, ['avant-garde', 'darkwear']),
    ...c('style_tag', 1, ['mode']),
    ...c('keyword', 2, ['made in japan', 'runway', 'collection piece']),
    ...c('brand', 3, [
      'Yohji Yamamoto', 'Comme des Garçons', 'Comme des Garçons Homme Plus', 'Junya Watanabe', 'Issey Miyake',
      'Undercover', 'Number (N)ine',
    ]),
    ...c('brand', 2, [
      "Y's", 'Comme des Garçons Homme', 'Pleats Please', 'Homme Plissé Issey Miyake', 'Kapital', 'Final Home',
      'Maison Mihara Yasuhiro', 'If Six Was Nine', 'L.G.B.', '14th Addiction', 'Kosuke Tsumura', 'Ground Y',
      'Limi Feu', 'Noir Kei Ninomiya', 'Takahiromiyashita The Soloist', 'Tao Comme des Garçons', 'Ganryu',
    ]),
    ...c('brand', 1, ['Hysteric Glamour', 'Sacai', 'Visvim', '45rpm', 'Tricot Comme des Garçons']),
    ...c('category', 2, ['jacket', 'coat', 'trousers']),
    ...c('category', 1, ['shirt', 'knitwear', 'blazer']),
    ...c('fabric', 1, ['wool', 'linen', 'gabardine', 'rayon']),
    ...c('color', 3, ['black']),
    ...c('color', 2, ['charcoal']),
    ...c('color', 1, ['grey', 'navy']),
    ...c('silhouette', 3, ['layered']),
    ...c('silhouette', 2, ['oversized', 'wide', 'drape', 'sarouel', 'longline']),
    ...c('silhouette', 1, ['cocoon', 'boxy']),
    ...c('construction', 3, ['asymmetric', 'deconstructed']),
    ...c('construction', 2, ['raw hem', 'exposed seams', 'pleated']),
    ...c('construction', 1, ['patchwork', 'boro', 'sashiko', 'garment dyed']),
    ...c('exclude_keyword', 0, ['inspired', 'dupe', 'replica', 'fake', 'bootleg']),
    ...c('exclude_brand', 0, ['Shein']),
  ],
};

const AVANT_GARDE_DARK = {
  name: 'Avant-garde / Dark',
  description:
    'Western and European avant-garde and dark-label designers: draped, elongated, monochrome pieces with artisanal or deconstructed details.',
  enabled: false,
  color: '#7d8a99',
  criteria: [
    ...c('style_tag', 3, ['avant-garde', 'darkwear']),
    ...c('brand', 3, ['Rick Owens', 'Ann Demeulemeester', 'Carol Christian Poell', 'Boris Bidjan Saberi', 'Paul Harnden']),
    ...c('brand', 2, [
      'Julius', 'Guidi', 'Label Under Construction', 'Isaac Sellam', 'Leon Emanuel Blanck', 'Masnada',
      'The Viridi-anne', 'Devoa', 'Damir Doma', 'Maison Margiela',
    ]),
    ...c('category', 2, ['coat', 'trousers', 'footwear', 'jacket']),
    ...c('fabric', 1, ['leather', 'linen', 'wool']),
    ...c('color', 3, ['black']),
    ...c('color', 1, ['grey', 'ecru']),
    ...c('silhouette', 2, ['drape', 'longline', 'layered', 'sarouel']),
    ...c('construction', 2, ['asymmetric', 'raw hem', 'hand dyed', 'deconstructed']),
    ...c('exclude_keyword', 0, ['inspired', 'dupe', 'fake']),
    ...c('exclude_brand', 0, ['Shein']),
  ],
};

module.exports = { DEFAULT_PROFILES: [JAPANESE_ARCHIVE, AVANT_GARDE_DARK] };
