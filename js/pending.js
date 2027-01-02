// 保存したのに、まだ一覧に届いていない変更を、届いた一覧に重ねる。DOM/Firestore 非依存。
// クラウドでは保存から一覧に届くまでに間がある。そのあいだに続けて操作しても、古い品をもとに保存して前の変更を消さないようにする
import { stable } from './state.js';
const sig = (i) => (i ? stable({ ...i, updatedAt: 0, updatedBy: '' }) : '');
export function createPending() {
  const wait = new Map(); let raw = []; // id → [{rec}](古い順。rec=null は消した) / いちばん新しく届いた一覧
  const of = (list, id) => list.find((i) => i.id === id);
  return {
    push(id, rec) { const e = { id, rec }; wait.set(id, [...(wait.get(id) || []), e]); return e; },
    // 保存に失敗した変更を取り下げる
    drop(e) { const a = (wait.get(e.id) || []).filter((x) => x !== e); a.length ? wait.set(e.id, a) : wait.delete(e.id); },
    receive(list) {
      for (const [id, a] of wait) {
        const now = sig(of(list, id)); if (now === sig(of(raw, id))) continue; // この品はまだ何も届いていない
        let k = a.length - 1; while (k >= 0 && sig(a[k].rec) !== now) k--;
        const rest = k >= 0 ? a.slice(k + 1) : []; // k まで届いた。どれでもなければ、ほかの人の変更が届いたので、そちらに従う
        rest.length ? wait.set(id, rest) : wait.delete(id);
      }
      raw = list;
    },
    list() {
      const top = new Map([...wait].map(([id, a]) => [id, a[a.length - 1].rec])), out = [];
      for (const i of raw) { if (!top.has(i.id)) out.push(i); else { if (top.get(i.id)) out.push(top.get(i.id)); top.delete(i.id); } }
      for (const r of top.values()) if (r) out.push(r);
      return out;
    },
  };
}
