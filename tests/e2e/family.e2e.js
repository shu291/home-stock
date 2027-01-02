// 家族共有の検査: 参加(?join)・家の切り替え・家族の変更と入力中の文字。  node tests/e2e/family.e2e.js
// 本物の Firebase には繋がない。設定を偽の値に、Firebase の部品をページ内の偽物(メモリだけ)に差し替える
const L = require('./lib.js');
const T = L.suite('family'), ok = T.ok;
const CFG = 'export const firebaseConfig = { apiKey: "fake", projectId: "fake" }; export const googleClientId = ""; export const yahooRelayUrl = ""; export const rakutenApi = { applicationId: "", accessKey: "" };';
const FAKE = {
  app: 'export const initializeApp = () => ({});',
  auth: `export const getAuth = () => ({}); export class GoogleAuthProvider {} let cb; const U = { uid: 'u-a', displayName: 'A', email: 'a@example.com' };
    export const onAuthStateChanged = (a, f) => { cb = f; setTimeout(() => f(localStorage.getItem('fake-in') ? U : null)); }; export const signInWithPopup = async () => { localStorage.setItem('fake-in', '1'); cb(U); }; export const signInWithRedirect = signInWithPopup; export const signOut = async () => { localStorage.removeItem('fake-in'); cb(null); };`,
  firestore: `const KEY = 'fake-fs', load = () => JSON.parse(localStorage.getItem(KEY) || '{}'), subs = new Set(), DEL = '__del', clone = (v) => JSON.parse(JSON.stringify(v));
    const sortKeys = (v) => (v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, sortKeys(v[k])])) : v); // 本物と同じく、項目の順番は変わる
    const put = (fn) => { const d = load(); fn(d); localStorage.setItem(KEY, JSON.stringify(d)); setTimeout(() => subs.forEach((f) => f())); };
    const noUndef = (v) => { if (v === undefined) throw new Error('undefined は保存できません'); if (v && typeof v === 'object') Object.values(v).forEach(noUndef); };
    window.__fs = { load, set: (p, v) => put((d) => { d[p] = v; }), del: (p) => put((d) => { delete d[p]; }) };
    export const initializeFirestore = () => ({}), getFirestore = initializeFirestore, persistentLocalCache = () => ({});
    export const collection = (db, ...s) => ({ p: s.join('/') }), doc = (a, ...s) => ({ p: [a.p, ...s].filter(Boolean).join('/') });
    const snap = (p) => { const v = load()[p]; return { id: p.split('/').pop(), exists: () => !!v, data: () => (v ? sortKeys(clone(v)) : undefined), metadata: { hasPendingWrites: false } }; };
    export const getDoc = async (r) => snap(r.p), setDoc = async (r, v) => { noUndef(v); put((d) => { d[r.p] = clone(v); }); }, deleteDoc = async (r) => put((d) => { delete d[r.p]; });
    export const arrayUnion = (x) => ({ __u: x }), deleteField = () => DEL;
    export const updateDoc = async (r, v) => { if (!load()[r.p]) throw new Error('not-found'); put((d) => { for (const [k, x] of Object.entries(v)) { const s = k.split('.'), l = s.pop(); let o = d[r.p]; for (const q of s) o = o[q] ||= {}; if (x === DEL) delete o[l]; else if (x && x.__u) o[l] = [...new Set([...(o[l] || []), x.__u])]; else o[l] = clone(x); } }); };
    export const onSnapshot = (r, o, cb) => { const isCol = r.p.split('/').length % 2, f = () => { if (!isCol) return cb(snap(r.p)); const docs = Object.keys(load()).filter((k) => k.startsWith(r.p + '/')).map(snap); cb({ docs, metadata: { hasPendingWrites: false } }); }; subs.add(f); setTimeout(f); return () => subs.delete(f); };`,
};
const H1 = 'HOUSEAAAAA', H2 = 'HOUSEBBBBB', path = (h, id) => `households/${h}/items/${id}`;

async function main(base) {
  const br = await L.launch();
  const it = (o) => L.item({ updatedAt: 1, updatedBy: 'B', ...o });
  const open = async (data, url = base, signed = true) => {
    const r = await L.newPage(br, { base, local: { 'fake-fs': JSON.stringify(data), ...(signed ? { 'fake-in': '1' } : {}) } });
    await r.page.route('**/js/config.js', (x) => x.fulfill({ contentType: 'text/javascript', body: CFG }));
    for (const [k, body] of Object.entries(FAKE)) await r.page.route(`**/firebase-${k}.js`, (x) => x.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body }));
    await r.page.goto(url); return r;
  };
  const db = (page) => page.evaluate(() => window.__fs.load());
  const remote = (page, p, patch) => page.evaluate(([p, patch]) => window.__fs.set(p, { ...window.__fs.load()[p], ...patch }), [p, patch]);
  const data = {
    [`households/${H1}`]: { name: 'A家', members: ['u-a', 'u-b'] }, [`households/${H2}`]: { name: 'B家', members: ['u-b'] },
    [path(H1, 'a1')]: it({ id: 'a1', name: 'A家の牛乳', qty: 2, cnt: true, location: '冷蔵庫' }), [path(H1, 'a2')]: it({ id: 'a2', name: 'A家の米', qty: 1, location: 'キッチン' }), [path(H1, 'a3')]: it({ id: 'a3', name: 'A家の油', qty: 0, location: 'キッチン' }),
    [path(H2, 'b1')]: it({ id: 'b1', name: 'B家の卵', qty: 1, location: '冷蔵庫' }),
  };
  const names = (page) => page.$$eval('.it .nm', (a) => a.map((e) => e.textContent).join());
  {
    // --- 誘いのリンクから参加 ---
    const { page, errs } = await open(data, `${base}?join=${H2}`, false);
    await page.click('#login'); await page.waitForSelector('#jc');
    ok((await page.inputValue('#jc')) === H2 && !(await page.isVisible('#tabs')), 'リンクのコードが入っている・メニューはまだ出ない');
    await page.click('#jn'); await page.waitForSelector('.it');
    ok((await names(page)) === 'B家の卵' && !/join/.test(page.url()), `参加した家の品が出る ${await names(page)}`);
    ok((await db(page))[`households/${H2}`].members.includes('u-a'), '家のメンバーに入る');
    await page.click('[data-go=family]'); ok(/HOUSEBBBBB/.test(await page.textContent('#code')) && /B家/.test(await page.textContent('#view')), '設定に家の名前とコード');
    ok(!errs.length, `エラーなし ${errs}`); await page.context().close();
  }
  {
    const { page, errs } = await open({ ...data, 'users/u-a': { hid: H1 } });
    await page.waitForSelector('.it'); const row = (id) => `#lst .it[data-id="${id}"]`, cur = async (id, h = H1) => (await db(page))[path(h, id)];
    // --- 家族の変更と、入力中の文字 ---
    await page.fill('#q', 'A家'); await remote(page, path(H1, 'a2'), { name: 'A家の米 5kg' }); await page.waitForTimeout(150);
    ok((await page.inputValue('#q')) === 'A家' && /米 5kg/.test(await names(page)), '検索中に家族が変えても、検索の文字は消えず、一覧は新しくなる'); await page.click('#qx');
    await page.click(`${row('a1')} [data-edit]`); await page.click('#s-more > summary'); await page.fill('#f-n', '書きかけ');
    await remote(page, path(H1, 'a1'), { qty: 5, location: 'パントリー' }); await page.waitForTimeout(150);
    ok((await page.inputValue('#f-n')) === '書きかけ' && (await page.inputValue('#f-q')) === '5' && (await page.inputValue('#f-l')) === 'パントリー', 'シートを開いている間の家族の変更が映り、書きかけの名前は消えない');
    await page.click('#cx'); await page.waitForTimeout(150); let a = await cur('a1'); ok(a.name === '書きかけ' && a.qty === 5 && a.location === 'パントリー', '閉じると名前だけ保存され、家族の変更は残る');
    // --- 取り消しは、自分の操作だけ ---
    await page.click(`${row('a1')} [data-use]`); await page.waitForTimeout(100); await remote(page, path(H1, 'a1'), { qty: 6, memoB: 'x' }); await page.waitForTimeout(650);
    await page.click(`${row('a1')} [data-undo]`); await page.waitForTimeout(150); a = await cur('a1'); ok(a.qty === 7 && a.memoB === 'x' && !a.log, `「元に戻す」で、その間の家族の変更は消えない ${a.qty}`);
    // --- 家族が消した品のシート ---
    await page.click(`${row('a2')} [data-edit]`); await page.evaluate((p) => window.__fs.del(p), path(H1, 'a2')); await page.waitForTimeout(200);
    ok(!(await page.evaluate(() => document.getElementById('dlg').open)) && !(await cur('a2')), '開いていた品を家族が消したら、シートを閉じる(生き返らない)');
    // --- 買い物・消した品の記録を持って、別の家へ ---
    await page.click(`${row('a1')} [data-edit]`); await page.click('#s-more > summary'); await page.click('#del'); await page.waitForTimeout(150); ok(!(await cur('a1')), '消した');
    await page.click('#tabs [data-tab=shop]'); await page.click('.li[data-id="a3"]'); await page.waitForTimeout(150); ok((await cur('a3')).qty === 1 && !!(await page.$('.li.done')), '買った');
    await page.fill('#wn', '書きかけの品'); await remote(page, path(H1, 'a4'), it({ id: 'a4', name: 'A家の塩', qty: 0 })); await page.waitForTimeout(150);
    ok((await page.inputValue('#wn')) === '書きかけの品' && /A家の塩/.test(await page.textContent('#wlist')), '買い物: 家族の更新が出て、書きかけの文字は消えない');
    await page.click('[data-go=family]'); page.on('dialog', (d) => d.accept());
    await page.click('#jo > summary'); await page.fill('#jc2', H2); await remote(page, path(H1, 'a4'), { qty: 1 }); await page.waitForTimeout(150); ok((await page.inputValue('#jc2')) === H2 && await page.isVisible('#jc2'), '設定: 入力中のコードは消えない');
    await page.click('#jn2'); await page.waitForFunction(() => /B家/.test(document.querySelector('#view').textContent)); await page.waitForTimeout(200);
    await page.click('.li[data-go=trash]'); ok(!/書きかけ/.test(await page.textContent('#view')), '別の家では、前の家で消した品を出さない');
    await page.click('#tabs [data-tab=shop]'); ok(!(await page.$('.li')) && !/A家/.test(await page.textContent('#view')), '別の家の買い物に、前の家の品・買った印は混ざらない');
    await page.click('#tabs [data-tab=stock]'); await page.waitForSelector('.it'); ok((await names(page)) === 'B家の卵', `別の家の品だけが出る ${await names(page)}`);
    const keys = Object.keys(await db(page)).filter((k) => k.startsWith(`households/${H2}/items/`)); ok(keys.length === 1, `前の家の品が、新しい家に保存されない ${keys}`);
    ok(!errs.length, `エラーなし ${errs}`); await page.context().close();
  }
  {
    // --- すでに家がある人が、別の家の誘いリンクを開く ---
    const { page } = await open({ ...data, 'users/u-a': { hid: H1 } }, `${base}?join=${H2}`);
    await page.waitForSelector('#jc2'); ok(await page.isVisible('#jc2') && (await page.inputValue('#jc2')) === H2, '設定の「別の家族に参加する」が開き、コードが入っている');
    await page.context().close();
  }
  await br.close();
  return T.done();
}
(async () => {
  const s = await L.serve(); let code = 1;
  try { code = await main(s.base); } catch (e) { console.error(e); } finally { s.stop(); }
  process.exit(code);
})();
