// 品名の検索と、同じ品の見分け。DOM 非依存の純粋関数。
import { norm } from './parse.js';
// fold: ひらがな/カタカナ・全角半角・大文字小文字・空白と「・」の違いを無視する
export const fold = (s) => String(s ?? '').normalize('NFKC').toLowerCase().replace(/[ぁ-ゖ]/g, (c) => String.fromCharCode(c.charCodeAt(0) + 96)).replace(/[\s・]+/g, '');
// loose: さらに、長音(ー)と小書き文字(ャ/ヤ・ッ/ツ)の違いも無視する
const SMALL = { ァ: 'ア', ィ: 'イ', ゥ: 'ウ', ェ: 'エ', ォ: 'オ', ッ: 'ツ', ャ: 'ヤ', ュ: 'ユ', ョ: 'ヨ', ヮ: 'ワ', ヵ: 'カ', ヶ: 'ケ' };
export const loose = (s) => fold(s).replace(/[ァィゥェォッャュョヮヵヶ]/g, (c) => SMALL[c]).replace(/[ー〜~\-‐–—]/g, '');

// 同じ品の、よくある書き方の違い(1行=同じ品。先頭が代表)。ひらがな/カタカナ・長音・小書き文字の違いは loose で消えるので書かなくてよい
const SAME = `卵 たまご 玉子 鶏卵|醤油 しょうゆ しょう油 正油|味噌 みそ|塩 しお 食塩|砂糖 さとう お砂糖|酢 お酢|米 お米 こめ 白米|牛乳 ぎゅうにゅう|豆腐 とうふ|納豆 なっとう|海苔 のり
油揚げ 油あげ あぶらあげ|サラダ油 サラダオイル 食用油|ごま油 胡麻油|ごま 胡麻|小麦粉 こむぎこ|片栗粉 かたくりこ|パン粉 ぱんこ|胡椒 こしょう|みりん 味醂|マヨネーズ マヨ|ケチャップ トマトケチャップ|鰹節 かつおぶし かつお節
カップ麺 カップラーメン カップめん|素麺 そうめん|うどん 饂飩|そば 蕎麦|食パン しょくぱん|コーヒー 珈琲|麦茶 むぎちゃ|緑茶 りょくちゃ
玉ねぎ たまねぎ 玉葱|ねぎ 葱|人参 にんじん|じゃがいも じゃが芋 馬鈴薯|大根 だいこん|きゅうり 胡瓜|生姜 しょうが|にんにく 大蒜|椎茸 しいたけ|キャベツ きゃべつ|りんご 林檎|みかん 蜜柑
鶏肉 とり肉 とりにく 鳥肉|豚肉 ぶた肉 ぶたにく|牛肉 ぎゅうにく|ひき肉 挽肉 挽き肉 ミンチ|鮭 しゃけ
歯磨き粉 歯みがき粉 ハミガキ粉 歯磨き 歯みがき ハミガキ 歯磨 練り歯磨き|歯ブラシ はぶらし|石鹸 せっけん 石けん|ボディソープ ボディシャンプー|リンス コンディショナー|綿棒 めんぼう|絆創膏 ばんそうこう バンドエイド カットバン|おむつ 紙おむつ
ラップ サランラップ クレラップ ラップフィルム 食品用ラップ|アルミホイル アルミ箔|キッチンペーパー キッチンタオル|トイレットペーパー トイペ トイレ紙 トイレの紙|ティッシュ ティッシュペーパー ティシュー テッシュ ちり紙|電池 乾電池|保存袋 ジップロック ジッパー袋 フリーザーバッグ
洗濯洗剤 洗濯用洗剤 衣料用洗剤 洗濯せっけん|食器用洗剤 食器洗剤 台所洗剤 台所用洗剤 食器洗い洗剤|柔軟剤 柔軟仕上げ剤`.split(/[|\n]/).map((l) => l.split(' ').map(loose));
const REP = new Map(SAME.flatMap((g) => g.map((w) => [w, g[0]])));
const WORDS = new RegExp([...REP.keys()].sort((a, b) => b.length - a.length).join('|'), 'g');
// 書き方の違いを代表の言葉にそろえた名前
export const canon = (s) => loose(s).replace(WORDS, (w) => REP.get(w));
// 同じ名前の品。ぴったり同じ名前が無ければ、書き方だけ違う品を探す。戻り値 { item, exact } / 無ければ null
export function findSame(items, name) {
  const n = norm(String(name ?? '')); if (!n) return null;
  const a = items.find((i) => norm(i.name) === n); if (a) return { item: a, exact: true };
  const c = canon(name), b = c && items.find((i) => canon(i.name) === c); return b ? { item: b, exact: false } : null;
}

// 「卵、牛乳」のように「、」「,」「，」改行で区切った文字を品名に分ける(空白と「・」は品名に使うので区切らない)
// 「1,000ml」のような桁区切りと、区切り文字の入った登録済みの品名は、分けない
export function splitNames(text, items = []) {
  const s = String(text ?? '').trim(); if (!s) return [];
  if (items.some((i) => String(i.name ?? '').trim() === s)) return [s];
  return s.replace(/([0-9０-９])([,，])(?=[0-9０-９]{3}(?![0-9０-９]))/g, (m, n, c) => n + (c === ',' ? '\u0001' : '\u0002')).split(/[、,，\r\n]+/)
    .map((x) => x.replace(/\u0001/g, ',').replace(/\u0002/g, '，').trim()).filter(Boolean);
}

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
  const f = fold(q), l = loose(q), c = canon(q);
  if (!f) return { hits: items, maybe: [] };
  const hits = items.filter((i) => fold(i.name).includes(f) || (l && loose(i.name).includes(l)) || (c && canon(i.name).includes(c)));
  return { hits, maybe: hits.length || [...l].length < 3 ? [] : items.filter((i) => near(l, loose(i.name))) };
}
