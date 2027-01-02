// 品の状態(ある/少ない/ない)と、買い物・取り消し・最近消した品の計算。DOM/Firestore 非依存の純粋関数。
// 品目に足す任意の項目は2つだけ(古い版の端末は無視するだけなので、混ざっても矛盾しない):
//   lv:  { s: 'ok'|'low', q: 決めたときの数量, t: 時刻ms }  人が選んだ「ある/少ない」。数量が変わるか、そのあと品を足したら無効
//   cnt: true|false  数をかぞえる品か(無ければ、買い足しの数 minQty があるか、2個以上ある品を数える)
// 0個の品の lv {s:'ok', q:0} は「今回だけ買い物から外す」の印(状態は「ない」のまま。次に数が変わるまで有効)
const num = (v) => +v || 0;
// Firestore は項目の順番を並べ替えて返すので、順番によらない比べ方をする
export const stable = (v) => JSON.stringify(v, (k, x) => (x && typeof x === 'object' && !Array.isArray(x) ? Object.fromEntries(Object.keys(x).sort().map((n) => [n, x[n]])) : x));
const same = (a, b) => stable(a) === stable(b);

export const isCounted = (i) => (typeof i?.cnt === 'boolean' ? i.cnt : num(i?.minQty) > 0 || num(i?.qty) >= 2);

// いま有効な lv の状態。無効・なしは ''
export function levelOf(i) {
  const lv = i?.lv;
  if (!lv || (lv.s !== 'ok' && lv.s !== 'low') || num(lv.q) !== num(i.qty) || num(i.lastAdd?.t) > num(lv.t)) return '';
  return lv.s;
}
// 'none'(ない) | 'low'(少ない) | 'ok'(ある)
export function stateOf(i) {
  if (num(i?.qty) <= 0) return 'none';
  return levelOf(i) || (num(i.minQty) > 0 && num(i.qty) <= num(i.minQty) ? 'low' : 'ok');
}
// 「ある/少ない/ない」を選んだあとの品。「少ない」は、数えない品なら2個以上でも1にする。「ある」は0個なら1にする(買ったことにはしない)
// 「ある/少ない」にしたら、もう在庫の品なので、買い物の書き足し(want)と「書いただけの品」の印(memo)は外す
export function setLevel(i, s, now = Date.now()) {
  const { lv, ...rest } = i;
  if (s === 'none') return { ...rest, qty: 0 };
  delete rest.want; delete rest.memo;
  const q = num(i.qty), qty = s === 'low' && !isCounted(i) ? 1 : Math.max(1, q);
  return { ...rest, qty, lv: { s, q: qty, t: Math.max(now, num(i.lastAdd?.t)) } };
}
// 一覧のボタン: 数える品は1つ減らす(使った)。数えない品は0にする(なくなった)
export const useOne = (i) => { const { lv, ...rest } = i; return { ...rest, qty: isCounted(i) ? Math.max(0, num(i.qty) - 1) : 0 }; };

// 「今回だけ外す」: 書き足しを消し、いまの数のあいだだけ買い物に出さない。次に買うか使うかして数が変われば、また出る
export function skipBuying(i, now = Date.now()) {
  const { want, memo, ...rest } = i;
  return { ...rest, lv: { s: 'ok', q: num(i.qty), t: Math.max(now, num(i.lastAdd?.t)) } };
}
// 「もう買わない」。買い足しの数 minQty は変えない(やめたら元どおり)。all: minQty がある品にも効かせる印(前の版の noBuy は minQty が0の品だけに効く)
export function stopBuying(i, now = Date.now()) {
  const { want, memo, ...rest } = i;
  return { ...rest, noBuy: { t: Math.max(now, num(i.lastAdd?.t)), all: true } };
}

// 1回の操作(before → after)だけを、いまの品 cur の上で取り消す。その間の家族の変更は残す。before=null は新しく足した品。
// 戻り値: 取り消したあとの品 / null=品ごと消す
const SKIP = new Set(['id', 'qty', 'log', 'updatedAt', 'updatedBy']);
export function undoChange(cur, before, after) {
  const qty = Math.max(0, num(cur.qty) + num(before?.qty) - num(after.qty));
  if (!before) return qty > 0 ? { ...cur, qty } : null;
  const out = { ...cur, qty };
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (SKIP.has(k) || same(before[k], after[k]) || !same(cur[k], after[k])) continue;
    if (before[k] === undefined) delete out[k]; else out[k] = before[k];
  }
  const B = before.log || [], A = after.log || [], has = (a, e) => a.some((x) => x.t === e.t && x.d === e.d);
  const log = [...(cur.log || []).filter((e) => !has(A, e) || has(B, e)), ...B.filter((e) => !has(A, e))].sort((a, b) => a.t - b.t);
  if (log.length) out.log = log; else delete out.log;
  return out;
}

// 最近消した品 [{hid: 家, t: 消した時刻, item}](新しい順)。家ごとに max 件
export const TRASH_MAX = 30;
export function trashAdd(list, hid, item, now = Date.now(), max = TRASH_MAX) {
  let n = 0;
  return [{ hid, t: now, item }, ...(Array.isArray(list) ? list : []).filter((e) => e?.item?.id && !(e.hid === hid && e.item.id === item.id))].filter((e) => e.hid !== hid || ++n <= max);
}
