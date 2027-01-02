// 品名の検索。DOM 非依存の純粋関数。
// fold: ひらがな/カタカナ・全角半角・大文字小文字・空白と「・」の違いを無視する
export const fold = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[\s・]+/g, '');
// loose: さらに、長音(ー)と小書き文字(ャ/ヤ・ッ/ツ)の違いも無視する
const SMALL = { ァ: 'ア', ィ: 'イ', ゥ: 'ウ', ェ: 'エ', ォ: 'オ', ッ: 'ツ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ', ヮ: 'ワ', ヵ: 'カ', ヶ: 'ケ' };
export const loose = (s) => fold(s).replace(/[ァィゥェォッャュョヮヵヶ]/g, (c) => SMALL[c]).replace(/[ー〜~\-‐–—]/g, '');

// name のどこか一部が、q と1文字違い(違う・足りない・余分)までで一致するか
function near(q, name) {
  const a = [...q], b = [...name]; let prev = b.map(() => 0); prev.push(0);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return Math.min(...prev) <= 1;
}
// 戻り値 { hits: 見つかった品, maybe: 見つからないときの「もしかして」(1文字違い。3文字以上のとき) }
export function search(items, q) {
  const f = fold(q), l = loose(q);
  if (!f) return { hits: items, maybe: [] };
  const hits = items.filter((i) => fold(i.name).includes(f) || (l && loose(i.name).includes(l)));
  return { hits, maybe: hits.length || [...l].length < 3 ? [] : items.filter((i) => near(l, loose(i.name))) };
}
