// 直した不具合が戻っていないかの検査(データが壊れる・二重になる)。  node tests/e2e/regress.e2e.js  (README 参照)
const L = require('./lib.js');
const T = L.suite('regress'), ok = T.ok, I = L.item;
const SLOW = 650, H = 'HOUSEAAAAA', row = (id) => `#lst .it[data-id="${id}"]`;
const shut = (p) => p.waitForFunction(() => !document.getElementById('dlg').open);
const get = async (p, id) => (await L.items(p)).find((i) => i.id === id);
const go = (p, t) => p.click(`#tabs [data-tab=${t}]`);
const sheet = async (p, id, more) => { if (await p.$('#out:not([open])')) await p.click('#out > summary'); await p.click(`${row(id)} [data-edit]`); await p.waitForSelector('#s-lv'); if (more) await p.click('#s-more > summary'); };
const close = async (p) => { await p.click('#cx'); await shut(p); };
const typeNo = async (p, n) => { await p.click('#addnav'); await p.waitForSelector('#b-man'); await L.wait(400); if (!(await p.isVisible('#bn'))) await p.click('#b-man > summary'); await p.fill('#bn', n); await p.click('#bg'); };
const trash = async (p) => (await p.evaluate(() => JSON.parse(localStorage.getItem('hs-trash') || '[]'))).map((e) => e.item.id);
const today = new Date(), iso = (n) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };

const TESTS = {
  async '7 続けて操作しても、前の変更を消さない(届くのが遅い家族共有)'({ cloud }) {
    for (const lag of [0, 50, 150, 300]) {
      const { page: p, cg } = await cloud([{ id: 'x', name: '米', qty: 5, cnt: true }], lag);
      await sheet(p, 'x', true); if (await p.$('#s-nm')) await p.click('#s-nm'); await p.fill('#f-n', '新しい名前'); await p.click('#f-qp', { delay: 80 }); await p.click('#f-qp'); await p.click('#f-qp'); await L.wait(900);
      const i = await cg('x'); ok(i.name === '新しい名前' && i.qty === 8, `7 遅れ${lag}ms: 名前も数も残る ${i.name}/${i.qty}`); await close(p);
      await p.click(`${row('x')} [data-use]`); await p.click(`${row('x')} [data-use]`); await L.wait(900); ok((await cg('x')).qty === 6, `7b 遅れ${lag}ms: 一覧で「使った」を2回 ${(await cg('x')).qty}`);
      await p.context().close();
    }
  },
  async '登録フォームは、保存する時点の品に足す'({ cloud }) {
    const { page: p, cg, rem } = await cloud([{ id: 'x', name: '牛乳', qty: 3, cnt: true, barcode: '4901234567894', lastAdd: { t: Date.now() - L.DAY, by: 'B', u: 'u-b', n: 1 } }]);
    await typeNo(p, '4901234567894'); await p.waitForSelector('#b-form'); await rem('x', { qty: 1, location: '物置' }); await L.wait(150); await p.click('#bok'); await L.wait(800);
    const i = await cg('x'); ok(i.qty === 2 && i.location === '物置', `家族が3→1にしたあと+1で2 ${i.qty}/${i.location}`);
  },
  async '5 最近消した品から戻しても、いまの品を上書きしない'({ cloud }) {
    const { page: p, cg } = await cloud([{ id: 'x', name: '米', qty: 5, cnt: true }, { id: 'y', name: '油' }]);
    await p.evaluate(() => { window.__off = true; }); await sheet(p, 'x', true); await p.click('#del'); await L.wait(200); ok((await trash(p)).join() === 'x', '5a 消すと最近消した品に入る');
    await p.click('#toast button'); await L.wait(200); ok((await cg('x')).qty === 5 && !(await trash(p)).length, '5b 圏外(保存の完了が返らない)でも、戻したら記録から消える');
    await p.evaluate(() => localStorage.setItem('hs-trash', JSON.stringify([{ hid: 'HOUSEAAAAA', t: 1, item: { id: 'x', name: '米', qty: 99 } }])));
    await p.click('[data-go=family]'); await p.click('.li[data-go=trash]'); await p.click('.li[data-id=x] button'); await L.wait(200);
    ok((await cg('x')).qty === 5 && /もう家にある/.test(await p.textContent('#toast')) && !(await trash(p)).length, '5c 同じ品があれば上書きしない');
  },
  async '8 まとめて消える側も残る・元に戻すは家族の変更を消さない'({ cloud }) {
    const { page: p, cg, rem } = await cloud([{ id: 'a', name: '牛乳1L', qty: 2, log: [{ t: 1, d: 1 }] }, { id: 'b', name: '牛乳 1L', qty: 1 }]);
    await p.click('[data-go=family]'); await p.click('.li[data-go=ai]'); await p.click('details[data-g=dup] [data-ok]'); await L.wait(200);
    ok((await cg('a')).qty === 3 && !(await cg('b')) && (await trash(p)).join() === 'b', `8a 消えた側が最近消した品に入る ${await trash(p)}`);
    await rem('a', { qty: 4, location: '物置' }); await L.wait(150); await p.click('#toast button'); await L.wait(200); const a = await cg('a');
    ok(a.qty === 3 && a.location === '物置' && (await cg('b'))?.qty === 1 && !(await trash(p)).length, `8b 元に戻すと2品に分かれ、家族の変更(+1・場所)は残る ${a.qty}/${a.location}`);
  },
  async '期限をまとめて入れる・1つ前にもどるも、家族の変更を消さない'({ cloud }) {
    const { page: p, cg, rem } = await cloud([{ id: 'a', name: '牛乳', qty: 1, cnt: true, category: '食品', location: '冷蔵庫' }]);
    await p.click('[data-go=family]'); await p.click('.li[data-go=ai]');
    await p.click('#xr-bulk'); await p.click('#exb [data-ok]'); await L.wait(200); ok(!!(await cg('a')).expiry, '入った'); await rem('a', { qty: 7 }); await L.wait(150); await p.click('#toast button'); await L.wait(200);
    let a = await cg('a'); ok(a.qty === 7 && !a.expiry && !a.expirySrc, `まとめて予測の取り消し ${a.qty}/${a.expiry}`);
    await p.click('#xr-go'); await p.click('#exr [data-a=pred]'); await L.wait(150); await rem('a', { qty: 9 }); await L.wait(150); await p.click('#exr [data-a=back]'); await L.wait(200);
    a = await cg('a'); ok(a.qty === 9 && !a.expiry, `1つ前にもどる ${a.qty}/${a.expiry}`);
  },
  async '間取りの改名を戻しても、家族の変更を消さない'({ cloud }) {
    const { page: p, cg, rem } = await cloud([{ id: 'a', name: '歯ブラシ', qty: 2, location: '洗面所' }]);
    await p.click('[data-go=family]'); await p.click('.li[data-go=plan]'); await p.click('.fpk [data-t="1K"]'); await p.waitForSelector('.fpr'); await p.click('[data-a=mode][data-v=edit]'); await p.click('.fpr >> text=洗面所');
    await p.click('.fpmore summary'); await p.fill('#fp-nm', 'せんめん'); await p.press('#fp-nm', 'Enter'); await p.click('dialog[open] .b.p'); await L.wait(300); ok((await cg('a')).location === 'せんめん', `改名で品の場所も変わる ${(await cg('a')).location}`);
    await rem('a', { qty: 8 }); await L.wait(150); await p.click('#toast button'); await L.wait(300); const a = await cg('a'); ok(a.location === '洗面所' && a.qty === 8, `取り消し ${a.location}/${a.qty}`);
  },
//NEXT
};

(async () => {
  const s = await L.serve(), br = await L.launch(), base = s.base, only = process.argv[2]; let code = 1;
  const local = async (seed, o = {}) => { const r = await L.newPage(br, { base, seed, ...o }); await r.page.goto(base); await r.page.waitForSelector('#lst, #e-add'); return r; };
  const cloud = async (its, lag = 0) => {
    const k = (id) => `households/${H}/items/${id}`, data = { [`households/${H}`]: { name: 'A家', members: ['u-a'] }, 'users/u-a': { hid: H } };
    for (const i of its) data[k(i.id)] = I({ updatedAt: 1, updatedBy: 'B', ...i });
    const r = await L.cloudPage(br, { base, data }); await r.page.waitForSelector('.it'); await r.page.evaluate((n) => { window.__lag = n; }, lag);
    return { ...r, cg: (id) => r.page.evaluate((p) => window.__fs.load()[p], k(id)), rem: (id, x) => r.page.evaluate(([p, x]) => window.__fs.set(p, { ...window.__fs.load()[p], ...x }), [k(id), x]) };
  };
  try {
    for (const [name, fn] of Object.entries(TESTS)) { if (only && !name.includes(only)) continue; const open = []; const keep = (f) => async (...a) => { const r = await f(...a); open.push(r); return r; };
      try { await fn({ local: keep(local), cloud: keep(cloud) }); } catch (e) { ok(false, `${name}: ${e.message.split('\n')[0]}`); }
      for (const r of open) { ok(!r.errs.length, `${name}: ページエラー ${r.errs}`); await r.page.context().close().catch(() => {}); } }
    code = T.done();
  } finally { await br.close(); s.stop(); }
  process.exit(code);
})();
