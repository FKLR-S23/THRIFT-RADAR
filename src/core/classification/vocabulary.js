'use strict';

const { normalizeText } = require('./normalize');

/**
 * Built-in alias vocabulary. When a profile criterion's value matches a
 * canonical name OR any alias here, all of that entry's spellings are used
 * for matching automatically (in addition to the user's own aliases).
 *
 * Includes common abbreviations, Japanese (katakana/kanji) spellings and
 * Filipino/Taglish words that appear in PH secondhand listings.
 * Extend freely; this is plain data.
 */
const VOCABULARY = {
  brand: {
    'Yohji Yamamoto': ['yohji', 'yohji yamamoto pour homme', 'yamamoto yohji', 'yy pour homme', 'ヨウジヤマモト', 'ヨウジ ヤマモト', '山本耀司'],
    "Y's": ["y's yohji yamamoto", "y's for men", "y's red label", 'ワイズ'],
    'Comme des Garçons': ['cdg', 'comme des garcons', 'commes des garcons', 'comme de garcons', 'comme des garçon', 'コムデギャルソン', 'コム デ ギャルソン', '川久保玲'],
    'Comme des Garçons Homme Plus': ['cdg homme plus', 'comme des garcons homme plus', 'homme plus', 'コムデギャルソンオムプリュス', 'オムプリュス'],
    'Comme des Garçons Homme': ['cdg homme', 'comme des garcons homme', 'コムデギャルソンオム'],
    'Junya Watanabe': ['junya', 'junya watanabe man', 'jw cdg', 'ジュンヤワタナベ', 'ジュンヤ ワタナベ', '渡辺淳弥'],
    'Issey Miyake': ['issey', 'issey miyake men', 'イッセイミヤケ', 'イッセイ ミヤケ', '三宅一生'],
    'Pleats Please': ['pleats please issey miyake', 'プリーツプリーズ'],
    'Homme Plissé Issey Miyake': ['homme plisse', 'homme plissé', 'オムプリッセ'],
    'Undercover': ['under cover', 'undercoverism', 'jun takahashi', 'アンダーカバー', '高橋盾'],
    'Number (N)ine': ['number nine', 'numbernine', 'number n ine', 'n(n)', 'ナンバーナイン', '宮下貴裕'],
    'Takahiromiyashita The Soloist': ['the soloist', 'takahiromiyashita', 'ソロイスト'],
    'Kapital': ['kapital kountry', 'キャピタル'],
    'Hysteric Glamour': ['hysteric', 'ヒステリックグラマー'],
    'Final Home': ['ファイナルホーム'],
    'Maison Mihara Yasuhiro': ['mihara yasuhiro', 'miharayasuhiro', 'ミハラヤスヒロ'],
    'If Six Was Nine': ['ifsixwasnine', 'イフシックスワズナイン'],
    'L.G.B.': ['lgb', 'le grand bleu', 'ルグランブルー'],
    '14th Addiction': ['fourteenth addiction', 'フォーティーンスアディクション'],
    'Kosuke Tsumura': ['tsumura kosuke', '津村耕佑'],
    'Ground Y': ['グラウンドワイ'],
    'Limi Feu': ['limi', 'リミフゥ'],
    'Noir Kei Ninomiya': ['kei ninomiya', 'ノワールケイニノミヤ', 'ノワール ケイ ニノミヤ'],
    'Sacai': ['サカイ'],
    'Visvim': ['ビズビム'],
    '45rpm': ['45r', '45 rpm', 'フォーティーファイブアールピーエム'],
    'Tao Comme des Garçons': ['tao cdg', 'タオ コムデギャルソン'],
    'Tricot Comme des Garçons': ['tricot cdg', 'トリココムデギャルソン'],
    'Ganryu': ['ganryu comme des garcons', 'ガンリュウ'],
    'Ann Demeulemeester': ['ann d', 'demeulemeester', 'アンドゥムルメステール'],
    'Rick Owens': ['rick owens drkshdw', 'drkshdw', 'rick owens lilies', 'リックオウエンス'],
    'Julius': ['julius 7', 'nilos', 'ユリウス'],
    'Carol Christian Poell': ['ccp', 'carol christian poell', 'キャロルクリスチャンポエル'],
    'Boris Bidjan Saberi': ['bbs', 'boris bidjan', '11 by bbs', 'ボリスビジャンサベリ'],
    'Paul Harnden': ['paul harnden shoemakers', 'ポールハーデン'],
    'Guidi': ['グイディ'],
    'Label Under Construction': ['luc', 'ラベルアンダーコンストラクション'],
    'Isaac Sellam': ['isaac sellam experience', 'アイザックセラム'],
    'Leon Emanuel Blanck': ['leb', 'leon emanuel blanck'],
    'Masnada': ['マスナダ'],
    'The Viridi-anne': ['viridi anne', 'viridianne', 'ヴィリディアン'],
    'Devoa': ['デヴォア'],
    'Damir Doma': ['ダミールドーマ'],
    'Maison Margiela': ['margiela', 'martin margiela', 'maison martin margiela', 'mmm', 'マルジェラ', 'マルタンマルジェラ'],
    'Shein': [],
  },
  category: {
    jacket: ['jaket', 'blouson', 'bomber', 'jacket', 'ジャケット', 'ブルゾン'],
    coat: ['overcoat', 'trench', 'trench coat', 'duster', 'topcoat', 'コート'],
    blazer: ['tailored jacket', 'sport coat', 'sportcoat', 'suit jacket', 'テーラードジャケット'],
    vest: ['gilet', 'waistcoat', 'tsaleko', 'ベスト'],
    shirt: ['button up', 'button down', 'blouse', 'polo', 'shirt jacket', 'シャツ', 'ブラウス'],
    't-shirt': ['t shirt', 'tee', 'tshirt', 'tシャツ', 'カットソー'],
    knitwear: ['knit', 'sweater', 'jumper', 'cardigan', 'pullover', 'ニット', 'セーター', 'カーディガン'],
    hoodie: ['sweatshirt', 'crewneck', 'pullover hoodie', 'パーカー', 'スウェット'],
    trousers: ['pants', 'slacks', 'pantalon', 'wide pants', 'cargo pants', 'trouser', 'パンツ', 'スラックス', 'ズボン'],
    jeans: ['denim pants', 'maong', 'ジーンズ', 'ジーパン'],
    shorts: ['short pants', 'ショーツ', 'ハーフパンツ'],
    skirt: ['palda', 'スカート'],
    dress: ['bestida', 'ワンピース', 'ドレス'],
    jumpsuit: ['overalls', 'coverall', 'boilersuit', 'オールインワン', 'つなぎ'],
    bag: ['tote', 'backpack', 'shoulder bag', 'bayong', 'バッグ', 'かばん', '鞄'],
    footwear: ['shoes', 'boots', 'sneakers', 'sapatos', 'derby', 'loafers', 'sandals', '靴', 'ブーツ', 'スニーカー'],
    headwear: ['hat', 'cap', 'beanie', 'sombrero', '帽子', 'キャップ', 'ハット'],
    accessories: ['scarf', 'belt', 'wallet', 'gloves', 'stole', 'マフラー', 'ストール', 'ベルト'],
    jewelry: ['ring', 'necklace', 'bracelet', 'pendant', 'jewellery', 'earring', 'ネックレス', 'リング'],
  },
  color: {
    black: ['itim', 'kuro', 'noir', 'jet black', 'all black', '黒', 'ブラック'],
    white: ['puti', 'shiro', '白', 'ホワイト'],
    grey: ['gray', 'abo', 'kulay abo', 'グレー', '灰色'],
    charcoal: ['charcoal grey', 'charcoal gray', 'チャコール'],
    navy: ['navy blue', 'dark navy', 'ネイビー', '紺'],
    brown: ['kayumanggi', 'chocolate', 'ブラウン', '茶色'],
    beige: ['tan', 'sand', 'ベージュ'],
    khaki: ['カーキ'],
    olive: ['olive drab', 'オリーブ'],
    ecru: ['off white', 'off-white', 'cream', 'natural', 'undyed', 'kirinari', 'エクリュ', '生成り', '生成'],
    red: ['pula', 'レッド', '赤'],
    burgundy: ['bordeaux', 'oxblood', 'maroon', 'wine', 'ボルドー', 'バーガンディ'],
    green: ['berde', 'グリーン', '緑'],
    blue: ['asul', 'ブルー', '青'],
    indigo: ['aizome', 'インディゴ', '藍'],
    purple: ['violet', 'lila', 'パープル', '紫'],
    yellow: ['dilaw', 'mustard', 'イエロー', '黄色'],
  },
  fabric: {
    wool: ['wool blend', 'virgin wool', 'lana', 'ウール'],
    cotton: ['koton', 'コットン', '綿'],
    linen: ['lino', 'flax', 'リネン', '麻'],
    silk: ['seda', 'シルク', '絹'],
    cashmere: ['カシミア'],
    mohair: ['モヘア'],
    leather: ['katad', 'balat', 'lambskin', 'cowhide', 'horsehide', 'レザー', '革'],
    suede: ['スエード'],
    nylon: ['ナイロン'],
    polyester: ['poly', 'ポリエステル'],
    rayon: ['viscose', 'レーヨン'],
    cupro: ['キュプラ'],
    denim: ['maong', 'デニム'],
    gabardine: ['wool gabardine', 'ギャバジン'],
    corduroy: ['cord', 'コーデュロイ'],
    velvet: ['velour', 'ベルベット'],
    jersey: ['ジャージ'],
    canvas: ['キャンバス'],
    tweed: ['ツイード'],
    gauze: ['ガーゼ'],
    hemp: ['ヘンプ'],
  },
  silhouette: {
    oversized: ['oversize', 'big silhouette', 'over size', 'ビッグシルエット', 'オーバーサイズ'],
    boxy: ['boxy fit', 'square cut', 'ボクシー'],
    wide: ['wide leg', 'wide fit', 'ワイド'],
    cropped: ['crop', 'クロップド'],
    longline: ['long length', 'maxi', 'ロング丈', 'ロング'],
    drape: ['draped', 'draping', 'drapey', 'ドレープ'],
    relaxed: ['loose', 'loose fit', 'relaxed fit', 'ゆったり'],
    slim: ['slim fit', 'skinny', 'スリム'],
    tapered: ['taper', 'テーパード'],
    balloon: ['バルーン'],
    cocoon: ['コクーン'],
    'a-line': ['a line', 'flared skirt', 'aライン'],
    sarouel: ['drop crotch', 'harem', 'harem pants', 'サルエル'],
    flared: ['flare', 'bootcut', 'フレア'],
    layered: ['layering', 'layer', 'レイヤード'],
  },
  construction: {
    asymmetric: ['asymmetrical', 'asymmetry', 'asym', 'アシンメトリー', 'アシメ', '左右非対称'],
    deconstructed: ['deconstruction', 'reconstructed', '脱構築'],
    'raw hem': ['raw edge', 'raw edges', 'unfinished hem', 'cut off hem', '切りっぱなし'],
    'exposed seams': ['exposed seam', 'inside out seams', 'outseam'],
    patchwork: ['patched', 'パッチワーク'],
    pleated: ['pleats', 'plisse', 'plissé', 'プリーツ'],
    distressed: ['destroyed', 'damaged', 'ダメージ加工'],
    boro: ['襤褸', 'ボロ'],
    sashiko: ['刺し子'],
    'garment dyed': ['garment dye', 'overdyed', 'product dyed', '後染め', '製品染め'],
    reversible: ['リバーシブル'],
    bondage: ['bondage straps', 'ボンデージ'],
    paneled: ['panelled', 'panel', 'panels', 'paneling'],
    quilted: ['quilting', 'キルティング'],
    'hand dyed': ['hand-dyed', 'hand dye', '手染め'],
    wrap: ['wrap front', 'wrap closure', 'ラップ'],
  },
  style_tag: {
    'japanese archive': ['archive', 'archival', 'japanese designer', 'japan archive', 'jp archive', 'アーカイブ'],
    'avant-garde': ['avant garde', 'avantgarde', 'conceptual', 'アヴァンギャルド', 'アバンギャルド'],
    darkwear: ['dark wear', 'all black', 'goth ninja', 'techwear dark'],
    mode: ['mode kei', 'モード', 'モード系'],
    minimalist: ['minimal', 'minimalism', 'ミニマル'],
    workwear: ['work wear', 'chore', 'ワーク'],
    military: ['army', 'military surplus', 'ミリタリー'],
    grunge: ['グランジ'],
    punk: ['パンク'],
    vintage: ['vtg', 'ヴィンテージ', 'ビンテージ'],
  },
};

/** Which vocabulary group a criterion kind uses. */
const KIND_TO_GROUP = {
  brand: 'brand',
  exclude_brand: 'brand',
  category: 'category',
  exclude_category: 'category',
  color: 'color',
  fabric: 'fabric',
  silhouette: 'silhouette',
  construction: 'construction',
  style_tag: 'style_tag',
  keyword: null,
  exclude_keyword: null,
};

// Index: group -> normalised spelling -> canonical
const INDEX = {};
for (const [group, entries] of Object.entries(VOCABULARY)) {
  const idx = new Map();
  for (const [canonical, aliases] of Object.entries(entries)) {
    for (const spelling of [canonical, ...aliases]) {
      const key = normalizeText(spelling);
      if (key && !idx.has(key)) idx.set(key, canonical);
    }
  }
  INDEX[group] = idx;
}

/** Returns { canonical, spellings[] } for a criterion value, or null if unknown. */
function lookup(kind, value) {
  const group = KIND_TO_GROUP[kind];
  if (!group) return null;
  const canonical = INDEX[group].get(normalizeText(value));
  if (!canonical) return null;
  return { canonical, spellings: [canonical, ...VOCABULARY[group][canonical]] };
}

/** Detects garment categories mentioned in a text (used for display + filtering). */
function detectCategories(text) {
  const norm = ` ${normalizeText(text)} `;
  const found = new Set();
  for (const [key, canonical] of INDEX.category) {
    if (norm.includes(` ${key} `)) found.add(canonical);
  }
  return [...found];
}

/** Suggestions for the UI (canonical names per group). */
function suggestions() {
  const out = {};
  for (const [group, entries] of Object.entries(VOCABULARY)) out[group] = Object.keys(entries);
  return out;
}

module.exports = { VOCABULARY, KIND_TO_GROUP, lookup, detectCategories, suggestions };
