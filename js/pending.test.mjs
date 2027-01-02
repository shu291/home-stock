// 保存してから一覧に届くまでの重ね合わせの検査。  node js/pending.test.mjs  (依存なし)
import assert from 'node:assert/strict';
import { createPending } from './pending.js';
let pass = 0, fail = 0;
const t = (name, fn) => { try { fn(); pass++; } catch (e) { fail++; console.log(`NG  ${name}\n    ${e.message.split('\n').join('\n    ')}`); } };
const eq = assert.deepEqual, A = { id: 'a', qty: 5 }, B = { id: 'b', qty: 1 };
const start = () => { const p = createPending(); p.receive([A, B]); return p; };
t('保存した変更は、届く前から見える。届いたら一覧に従う', () => {
  const p = start(); p.push('a', { id: 'a', qty: 6 }); eq(p.list(), [{ id: 'a', qty: 6 }, B]);
  p.receive([{ qty: 6, id: 'a', updatedAt: 9, updatedBy: 'x' }, B]); eq(p.list()[0].updatedAt, 9);
});
t('続けて保存して、1つめだけ届いても、2つめが見えたまま', () => {
  const p = start(); p.push('a', { id: 'a', qty: 6 }); p.push('a', { id: 'a', qty: 7 });
  p.receive([{ id: 'a', qty: 6 }, B]); eq(p.list()[0].qty, 7); p.receive([{ id: 'a', qty: 7 }, B]); p.receive([{ id: 'a', qty: 3 }, B]); eq(p.list()[0].qty, 3);
});
t('ほかの品だけ届いたときは、待っている変更を残す', () => { const p = start(); p.push('a', { id: 'a', qty: 6 }); p.receive([A, { id: 'b', qty: 2 }]); eq(p.list(), [{ id: 'a', qty: 6 }, { id: 'b', qty: 2 }]); });
t('その品に家族の変更が届いたら、そちらに従う', () => { const p = start(); p.push('a', { id: 'a', qty: 6 }); p.receive([{ id: 'a', qty: 1 }, B]); eq(p.list()[0].qty, 1); });
t('足した品・消した品・家族が消した品', () => {
  const p = start(); p.push('n', { id: 'n', qty: 1 }); p.push('b', null); eq(p.list().map((i) => i.id), ['a', 'n']);
  p.receive([A, { id: 'n', qty: 1 }]); eq(p.list().map((i) => i.id), ['a', 'n']); p.push('a', { id: 'a', qty: 9 }); p.receive([{ id: 'n', qty: 1 }]); eq(p.list().map((i) => i.id), ['n']);
});
t('失敗した保存は取り下げる', () => { const p = start(), k = p.push('a', { id: 'a', qty: 6 }); p.drop(k); eq(p.list(), [A, B]); });
console.log(`pending: ${pass} passed, ${fail} failed`);
if (fail) process.exitCode = 1;
