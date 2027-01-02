// 品の状態・取り消し・最近消した品・検索・早めに使うものの検査。  node js/state.test.mjs  (依存なし)
import assert from 'node:assert/strict';
import { isCounted, levelOf, stateOf, setLevel, useOne, skipBuying, stopBuying, undoChange, trashAdd } from './state.js';
import { search, loose, findSame, splitNames } from './search.js';
import { isLow, isNoBuy, isWanted, withLog, earlyUse, plan } from './optimize.js';

let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log(`NG  ${name}\n    ${e.message.split('\n').join('\n    ')}`); } };
const eq = assert.deepEqual, T = 1_800_000_000_000;

t('数える品: cnt が優先、無ければ minQty>0 か 2個以上', () => {
  eq([{}, { minQty: 1 }, { minQty: 1, cnt: false }, { cnt: true }, { minQty: '2' }, { qty: 6 }, { qty: 1 }, { qty: 6, cnt: false }].map(isCounted), [false, true, false, true, true, true, false, false]);
});
t('状態: 0個はない / ラインの数以下は少ない / それ以外ある', () => {
  eq([{ qty: 0 }, { qty: 1 }, { qty: 1, minQty: 1 }, { qty: 2, minQty: 1 }, { qty: -1 }, {}].map(stateOf), ['none', 'ok', 'low', 'ok', 'none', 'none']);
});
t('lv: 数量が同じ間だけ有効で、ラインより優先', () => {
  eq(stateOf({ qty: 1, minQty: 1, lv: { s: 'ok', q: 1, t: T } }), 'ok');
  eq(stateOf({ qty: 5, lv: { s: 'low', q: 5, t: T } }), 'low');
  eq(stateOf({ qty: 4, lv: { s: 'low', q: 5, t: T } }), 'ok');
  eq(stateOf({ qty: 0, lv: { s: 'ok', q: 0, t: T } }), 'none');
  eq(levelOf({ qty: 1, lv: { s: '??', q: 1, t: T } }), '');
});
t('lv: そのあと品を足していたら(古い版の端末でも)無効', () => {
  eq(stateOf({ qty: 1, lv: { s: 'low', q: 1, t: T }, lastAdd: { t: T + 1 } }), 'ok');
  eq(stateOf({ qty: 1, lv: { s: 'low', q: 1, t: T }, lastAdd: { t: T } }), 'low');
});
t('「少ない」: 数えない品は2個以上なら1に、数える品は数を変えない、0個なら1に', () => {
  const a = setLevel({ qty: 3, x: 9, cnt: false }, 'low', T); eq(a, { qty: 1, x: 9, cnt: false, lv: { s: 'low', q: 1, t: T } });
  eq(setLevel({ qty: 3, cnt: true }, 'low', T).qty, 3); eq(stateOf(setLevel({ qty: 3, cnt: true }, 'low', T)), 'low');
  eq(setLevel({ qty: 0 }, 'low', T).qty, 1);
});
t('「ある」: 0個なら1。買ったことにはしない(lastAdd・log は変えない)', () => {
  const i = { qty: 0, minQty: 2, lastAdd: { t: T - 5, n: 1 } }, a = setLevel(i, 'ok', T);
  eq(a.qty, 1); eq(a.lastAdd, i.lastAdd); eq(stateOf(a), 'ok'); eq(isLow(a), false);
  eq(setLevel({ qty: 4 }, 'ok', T).qty, 4);
  eq(stateOf(setLevel({ qty: 1, lastAdd: { t: T + 9999 } }, 'low', T)), 'low'); // 家族の端末の時計が進んでいても効く
});
t('「ない」: 0個。未知の項目は残す・元の品は書き換えない', () => {
  const i = { qty: 3, lv: { s: 'ok', q: 3, t: T }, future: { a: 1 } }, s = JSON.stringify(i);
  eq(setLevel(i, 'none', T), { qty: 0, future: { a: 1 } }); eq(JSON.stringify(i), s);
});
t('一覧のボタン: 数えない品は0、数える品は1つ減る', () => {
  eq(useOne({ qty: 1 }).qty, 0); eq(useOne({ qty: 6 }).qty, 5); eq(useOne({ qty: 3, cnt: false }).qty, 0); eq(useOne({ qty: 3, cnt: true }).qty, 2); eq(useOne({ qty: 0, cnt: true }).qty, 0); eq(useOne({ qty: 2, minQty: 1, cnt: false }).qty, 0);
});
t('買い物に出るか: 少ない・ないは出る / もう買わない品は出ない', () => {
  eq(isLow({ qty: 1, lv: { s: 'low', q: 1, t: T } }), true);
  eq(isLow({ qty: 1, lv: { s: 'low', q: 1, t: T }, noBuy: { t: T } }), false);
  eq(isLow({ qty: 0 }), true); eq(isLow({ qty: 0, noBuy: { t: T } }), false);
  eq(isLow({ qty: 1, minQty: 1, noBuy: { t: T } }), true); // 前の版で付けた印は、ラインのある品には効かない(従来どおり)
});
t('「ある/少ない」にしたら、書き足し(want)と、書いただけの品の印(memo)を外す', () => {
  const i = { qty: 0, want: { t: T }, memo: true, name: 'ラップ' };
  for (const s of ['ok', 'low']) { const a = setLevel(i, s, T); eq(['want' in a, 'memo' in a, a.qty], [false, false, 1]); } eq(isWanted(setLevel(i, 'none', T)), true);
});
t('今回だけ外す: minQty は変えず、次に数が変わるまで買い物に出ない', () => {
  const a = skipBuying({ qty: 0, minQty: 2, want: { t: T }, k: 1 }, T); eq([a.minQty, a.k, 'want' in a, stateOf(a), isLow(a), isNoBuy(a)], [2, 1, false, 'none', false, false]);
  eq(isLow({ ...a, qty: 1, lastAdd: { t: T + 1 } }), true); eq(isLow({ ...a, lastAdd: { t: T + 1 } }), true); // 買って、また使い切った(古い版の端末でも)
  eq(isLow(skipBuying({ qty: 1, minQty: 1 }, T)), false); eq(isLow(useOne(skipBuying({ qty: 1, minQty: 1 }, T))), true);
});
t('もう買わない: minQty は変えずに買い物から外れ、やめたら元どおり', () => {
  const a = stopBuying({ qty: 0, minQty: 2, want: { t: T }, k: 1 }, T); eq([a.minQty, a.k, isLow(a), isNoBuy(a), isWanted(a), isCounted(a)], [2, 1, false, true, false, true]);
  const { noBuy, ...b } = a; eq([b.minQty, isLow(b)], [2, true]); eq(isLow({ ...a, lastAdd: { t: T + 1 } }), true);
});
t('取り消し: 操作の前に戻る', () => {
  const b = { id: 'a', name: '牛乳', qty: 2, minQty: 1, want: { t: 1 }, log: [{ t: 1, d: 2 }] }, { want, ...r } = b;
  const a = withLog(b, { ...r, qty: 3, lastAdd: { t: T, by: 'A' }, boughtAt: '2027-01-02' }, T);
  eq(undoChange({ ...a, updatedAt: 5 }, b, a), { ...b, updatedAt: 5 });
  const rev = Object.fromEntries(Object.entries({ ...a, lastAdd: { by: 'A', t: T } }).reverse()); eq(undoChange(rev, b, a), b); // 項目の順番が変わって返ってきても同じ
});
t('取り消し: その間の家族の変更は残す', () => {
  const b = { id: 'a', name: '牛乳', qty: 1, location: '冷蔵庫' }, a = { ...b, qty: 2, lastAdd: { t: T } };
  eq(undoChange({ ...a, qty: 5, name: '牛乳 1L', memoX: 1, lastAdd: { t: T + 9 } }, b, a), { id: 'a', name: '牛乳 1L', qty: 4, location: '冷蔵庫', memoX: 1, lastAdd: { t: T + 9 } });
  eq(undoChange({ ...a, qty: 0 }, b, a).qty, 0);
});
t('取り消し: 新しく足した品は消す。家族が足していたらその分は残す', () => {
  const a = { id: 'n', qty: 1 }; eq(undoChange(a, null, a), null); eq(undoChange({ ...a, qty: 3 }, null, a).qty, 2);
});
t('最近消した品: 家ごとに30件・新しい順・同じ品は1つ', () => {
  let l = trashAdd(null, 'h2', { id: 'z' }, 1); for (let n = 0; n < 40; n++) l = trashAdd(l, 'h1', { id: 'i' + n }, n + 2);
  const h1 = l.filter((e) => e.hid === 'h1'); eq(h1.length, 30); eq(h1[0].item.id, 'i39'); eq(l.filter((e) => e.hid === 'h2').length, 1);
  eq(trashAdd(l, 'h1', { id: 'i39' }, 99).filter((e) => e.item.id === 'i39').length, 1);
});
const N = ['ミルクティー', 'シャンプー', 'トイレットペーパー', '牛乳 1L', 'たまご', '卵'].map((name) => ({ name })), names = (a) => a.map((i) => i.name).join();
t('検索: ひらがな・半角・長音・小書き文字の違いを無視', () => {
  for (const [q, want] of [['みるく', 'ミルクティー'], ['ｼｬﾝﾌﾟｰ', 'シャンプー'], ['しやんぷ', 'シャンプー'], ['といれつとぺぱ', 'トイレットペーパー'], ['ミルクテイ', 'ミルクティー'], ['牛乳1l', '牛乳 1L'], ['', names(N)]]) eq(names(search(N, q).hits), want, q);
  eq(loose('ペーパー'), 'ペパ');
});
t('検索: 1文字違いは「もしかして」。短い言葉・2文字違いは出さない', () => {
  for (const q of ['シャンブー', 'しゃぷー', 'シャンンプー', 'たまこ']) { const r = search(N, q); eq(r.hits.length, 0, q); eq(r.maybe.length, 1, q); }
  eq(names(search(N, 'シャンブー').maybe), 'シャンプー');
  for (const q of ['ざだ', 'チョコレート']) { const r = search(N, q); eq([r.hits.length, r.maybe.length], [0, 0], q); }
});
t('検索: 表記違い(漢字・かな・よく使う別の言い方)でも見つかる', () => {
  const L = ['卵 10個入り', 'しょうゆ', '歯磨き粉', 'サランラップ 30cm', 'トイレットペーパー', '単3電池', '玉ねぎ', '食器用洗剤', 'シャンプー'].map((name) => ({ name }));
  for (const [q, want] of [['たまご', 0], ['タマゴ', 0], ['玉子', 0], ['醤油', 1], ['しょう油', 1], ['ハミガキ', 2], ['はみがき粉', 2], ['ラップ', 3], ['クレラップ', 3], ['トイペ', 4], ['乾電池', 5], ['タマネギ', 6], ['台所洗剤', 7]]) eq(names(search(L, q).hits), L[want].name, q);
  eq(search(L, '塩').hits.length, 0);
});
t('同じ品か: ぴったり > 表記違い。別の品はまとめない', () => {
  const L = [{ name: '卵' }, { name: '醤油' }, { name: 'ラップ' }, { name: '牛乳 1L' }, { name: 'ごま' }, { name: '歯磨き粉' }], f = (n) => { const r = findSame(L, n); return r && [r.item.name, r.exact]; };
  for (const [n, w] of [['たまご', ['卵', false]], [' 卵 ', ['卵', true]], ['しょうゆ', ['醤油', false]], ['サランラップ', ['ラップ', false]], ['ハミガキ', ['歯磨き粉', false]], ['牛乳', null], ['ごま油', null], ['歯ブラシ', null], ['卵焼き', null], ['', null]]) eq(f(n), w, n);
});
t('品名を区切る: 「、」「,」「，」改行だけ。空白・「・」・桁区切り・登録済みの名前では分けない', () => {
  for (const [s, w] of [['卵、牛乳,パン，米\n酢\r\n塩', ['卵', '牛乳', 'パン', '米', '酢', '塩']], [' 卵 、、 牛乳、', ['卵', '牛乳']], ['ポン酢・ゆず 360ml', ['ポン酢・ゆず 360ml']], ['水 1,000ml', ['水 1,000ml']], ['水 1，000ml、茶', ['水 1，000ml', '茶']], ['卵2,牛乳', ['卵2', '牛乳']], ['電池,100均の皿', ['電池', '100均の皿']], ['卵', ['卵']], ['、', []], ['', []], [null, []]]) eq(splitNames(s), w, s);
  eq(splitNames('パン、6枚', [{ name: 'パン、6枚' }]), ['パン、6枚']);
});
t('早めに使うもの: 手入力・写真(と印のない古い品)の期限だけ。予測・前回・在庫なしは出さない', () => {
  const now = new Date(2027, 0, 2, 12).getTime(), mk = (name, expiry, expirySrc, qty = 1) => ({ id: name, name, qty, expiry, expirySrc });
  const l = [mk('a', '2027-01-09'), mk('b', '2027-01-01', '手入力'), mk('c', '2027-01-02', '写真'), mk('d', '2027-01-03', '予測'), mk('e', '2027-01-03', '前回'), mk('f', '2027-01-03', '写真', 0), mk('g', '2027-01-10')];
  eq(earlyUse(l, now).map((x) => x.item.id + x.days), ['b-1', 'c0', 'a7']);
  eq(plan(l, now).expiring.length, 5); // 分析の結果は変えない
});

console.log(`state: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
