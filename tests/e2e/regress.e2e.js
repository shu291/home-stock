// 直した不具合が戻っていないかの検査(データが壊れる・二重になる)と、まとめて追加・＋1・リストを送る・場所のボタン(28-)の検査。  node tests/e2e/regress.e2e.js  (README 参照)
const L = require('./lib.js');
const T = L.suite('regress'), ok = T.ok, I = L.item;
const SLOW = 650, H = 'HOUSEAAAAA', row = (id) => `#view .it[data-id="${id}"]`;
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
      await sheet(p, 'x', true); await p.click('#s-nm'); await p.fill('#f-n', '新しい名前'); await p.click('#f-qp', { delay: 80 }); await p.click('#f-qp'); await p.click('#f-qp'); await L.wait(900);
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
  async '1 書いただけの品も、在庫になったら消えない'({ local }) {
    const { page: p } = await local([I({ id: 'o', name: '油' })]);
    const memo = async (name) => { await go(p, 'shop'); await p.fill('#wn', name); await p.press('#wn', 'Enter'); await L.wait(150); return (await L.items(p)).find((i) => i.name === name).id; };
    for (const lv of ['ok', 'low']) {
      const id = await memo(`ラップ${lv}`); await go(p, 'stock'); await sheet(p, id); await p.click(`[data-lv=${lv}]`); await L.wait(100);
      let i = await get(p, id); ok(!i.want && !i.memo && (await p.isChecked('#s-want')) === (lv === 'low'), `1a ${lv} にしたら書き足しの印が外れる`); await close(p);
      await L.wait(SLOW); await p.click(`${row(id)} [data-use]`); await go(p, 'shop'); await p.click('[data-mode]'); await p.click(`.li[data-id="${id}"] [data-off]`); await L.wait(150); await p.click('[data-mode]');
      ok(!!(await get(p, id)), `1b ${lv}: 使い切って買い物から外しても、品は残る`);
    }
    const id = await memo('書いただけ'); await p.click('[data-mode]'); await p.click(`.li[data-id="${id}"] [data-off]`); await L.wait(150); ok(!(await get(p, id)) && (await trash(p)).includes(id), '1c 書いただけの品は消えるが、最近消した品に入る');
    await p.click('#toast button'); await L.wait(150); ok(!!(await get(p, id)) && !(await trash(p)).includes(id), '1d 元に戻す'); await p.click('[data-mode]');
    await p.click('#addnav'); await p.click('#b-name'); await p.fill('#f-n', '足して戻す'); await p.click('#ok'); await L.wait(SLOW + 200); const nid = (await L.items(p)).find((i) => i.name === '足して戻す').id; await p.click('#sa-undo'); await L.wait(150); ok((await trash(p)).includes(nid), '1e 追加の取り消しで消えた品も、最近消した品に入る');
  },
  async '2 量を選び直したあとの「元に戻す」で、数が増えない'({ local }) {
    const { page: p } = await local([I({ id: 'x', name: '電池', qty: 12, cnt: false })]);
    await p.click(`${row('x')} [data-use]`); await sheet(p, 'x'); await p.click('[data-lv=ok]'); await L.wait(100); await close(p); await L.wait(SLOW); ok((await get(p, 'x')).qty === 1, '2a なくなった→ある で1');
    await p.click(`${row('x')} [data-undo]`); await L.wait(100); ok((await get(p, 'x')).qty === 0, `2b 元に戻すと、選び直す前(0) ${(await get(p, 'x')).qty}`);
    await sheet(p, 'x', true); if (await p.isHidden('#f-q')) { await p.click('#s-cnt'); } await p.fill('#f-q', '4'); await p.press('#f-q', 'Enter'); await close(p); await L.wait(SLOW); await p.click(`${row('x')} [data-undo]`); await L.wait(100); ok((await get(p, 'x')).qty === 0, `2c 数を直したあとの元に戻すも、増えない ${(await get(p, 'x')).qty}`);
  },
  async '3 「少ない」の押し間違いから、元の数に戻せる'({ local }) {
    const { page: p } = await local([I({ id: 'x', name: '電池', qty: 12, cnt: false })]);
    await sheet(p, 'x'); await p.click('[data-lv=low]'); await p.click('[data-lv=ok]'); await L.wait(100); ok((await get(p, 'x')).qty === 1, '3a 少ない→ある で1');
    await p.click('#s-undo'); await p.click('#s-undo'); await L.wait(100); let i = await get(p, 'x'); ok(i.qty === 12 && !i.lv && await p.isHidden('#s-undo'), `3b シートで2回戻すと12 ${i.qty}`);
    await p.click('[data-lv=low]'); await p.click('[data-lv=ok]'); await close(p); await L.wait(SLOW); await p.click(`${row('x')} [data-undo]`); await L.wait(SLOW); await p.click(`${row('x')} [data-undo]`); await L.wait(100); i = await get(p, 'x'); ok(i.qty === 12 && !(await p.$(`${row('x')} [data-undo]`)), `3c 閉じたあとの行でも12に戻せる ${i.qty}`);
  },
  async '4 買い物から外しても、買い足しの数は変わらない'({ local }) {
    const { page: p } = await local([I({ id: 'x', name: '牛乳', qty: 0, minQty: 2 }), I({ id: 'y', name: '納豆', qty: 1, minQty: 2 }), I({ id: 'z', name: '卵', qty: 0, minQty: 3 })]);
    const inShop = async (id) => !!(await p.$(`#wlist .li[data-id="${id}"]:not(.done)`));
    await go(p, 'shop'); await p.click('[data-mode]'); for (const id of ['x', 'y']) { await p.click(`.li[data-id=${id}] [data-off]`); await L.wait(100); } await p.click('.li[data-id=z] [data-stop]'); await L.wait(100);
    const m = (await L.items(p)).map((i) => i.minQty).join(); ok(m === '2,2,3' && !(await inShop('x')) && !(await inShop('y')) && !(await inShop('z')), `4a 3品とも外れて、買い足しの数はそのまま ${m}`);
    ok(!(await get(p, 'x')).noBuy && (await get(p, 'z')).noBuy.all, '4b 「今回だけ」と「もう買わない」は別'); await p.click('[data-mode]');
    await go(p, 'stock'); await sheet(p, 'z', true); ok(await p.isChecked('#f-nb'), '4c もう買わないがオン'); await p.click('#f-nb'); await L.wait(100); ok((await get(p, 'z')).minQty === 3 && await p.isChecked('#s-want'), '4d オフにすると、元の数のまま買い物に戻る'); await close(p);
    await p.click(`${row('y')} [data-use]`); await go(p, 'shop'); ok(await inShop('y'), '4e 今回だけ外した品は、次に減ったらまた出る');
  },
  async '6 名前を調べている間に「終わる」を押しても、読んだ品が入る'({ local }) {
    const slow = async (p, name) => p.route(/openfoodfacts/, async (r) => { await L.wait(700); await r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(name ? { product: { product_name_ja: name } } : {}) }); });
    const { page: p } = await local([I({ id: 'o', name: '油' })]); await slow(p, 'テスト緑茶');
    await typeNo(p, '4901234567894'); await L.wait(150); await p.click('#bx'); await shut(p); ok(!(await L.items(p)).some((i) => i.name === 'テスト緑茶'), '6a まだ調べている');
    await p.waitForFunction(() => JSON.parse(localStorage.getItem('hs-items')).some((i) => i.name === 'テスト緑茶'), null, { timeout: 9000 }).catch(() => {});
    ok((await L.items(p)).some((i) => i.name === 'テスト緑茶') && /テスト緑茶/.test(await p.textContent('#toast')), '6b 閉じたあとで入り、知らせる');
    const { page: p2 } = await local([I({ id: 'o', name: '油' })]); await slow(p2, '');
    await typeNo(p2, '4901234567894'); await L.wait(150); await p2.click('#bx'); await p2.waitForSelector('#b-form', { timeout: 15000 }); await p2.fill('#b-n', '手で入れた品'); await p2.click('#bok'); await shut(p2); ok((await L.items(p2)).some((i) => i.name === '手で入れた品' && i.barcode === '4901234567894'), '6c 名前が分からなければ、あとから聞いて入れる');
  },
  async 'A 2個以上ある品は、数えて1つずつ減る'({ local }) {
    const { page: p } = await local([I({ id: 'e', name: '卵', qty: 6 })]);
    ok((await p.textContent(`${row('e')} [data-use]`)) === '使った' && (await p.textContent(`${row('e')} .num`)) === '6', 'A1 6個の卵は数と「使った」'); await p.click(`${row('e')} [data-use]`); await L.wait(100); ok((await get(p, 'e')).qty === 5, 'A2 1回で1つ減る');
  },
  async 'B 表記違いで見つかり、二重に入らない'({ local }) {
    const { page: p } = await local([I({ id: 'e', name: '卵', qty: 1, location: '冷蔵庫', barcode: '4909876543214' }), I({ id: 's', name: '醤油', qty: 0 }), I({ id: 'w', name: 'ラップ', qty: 1 })], { names: { 4901234567894: 'サランラップ' } });
    const find = async (q) => { await p.fill('#q', q); return p.$$eval('#lst > .it .nm', (a) => a.map((e) => e.textContent).join()); };
    for (const [q, n] of [['たまご', '卵'], ['玉子', '卵'], ['しょうゆ', '醤油'], ['サランラップ', 'ラップ']]) { const r = await find(q); ok(r === n && !/もしかして/.test(await p.textContent('#lst')), `B1 ${q} → ${r}`); } await p.click('#qx');
    await p.click('#addnav'); await p.click('#b-name'); await p.fill('#f-n', 'たまご'); ok(/もうあります: 卵/.test(await p.textContent('#f-dup')), 'B2 「もうあります: 卵」'); await p.click('#ok'); await L.wait(300);
    ok((await get(p, 'e')).qty === 2 && (await L.items(p)).length === 3, 'B3 卵に足される(二重に登録しない)');
    await p.fill('#f-n', '玉子'); await p.click('[data-other]'); await p.click('#ok'); await L.wait(300); ok((await L.items(p)).some((i) => i.name === '玉子' && i.qty === 1) && (await get(p, 'e')).qty === 2, 'B4 「別の品として入れる」も選べる'); await close(p);
    await go(p, 'shop'); await p.fill('#wn', 'しょうゆ'); await p.press('#wn', 'Enter'); await L.wait(150); ok(!!(await get(p, 's')).want && !(await L.items(p)).some((i) => i.name === 'しょうゆ'), 'B5 買い物に書き足すときも同じ品にする');
    await typeNo(p, '4901234567894'); await p.waitForSelector('#b-form'); await p.waitForFunction(() => /もうあります: ラップ/.test(document.querySelector('#b-dup').textContent)); await p.click('#bok'); await L.wait(300); const w = await get(p, 'w'); ok(w.qty === 2 && w.barcode === '4901234567894', `B6 バーコードで名前が表記違いなら、聞いてから足す ${w.qty}`); await p.click('#bx'); await shut(p);
  },
  async 'C 予測の期限は、行に控えめに出す(上の枠と件数には出さない)'({ local }) {
    const g = (id, name, n) => I({ id, name, qty: 1, location: '冷蔵庫', expiry: iso(n), expirySrc: '予測', expiryLevel: 'low' });
    const { page: p } = await local([g('a', 'ハム', -2), g('b', '豆腐', 3), g('c', 'バター', 60)]); const t = (id) => p.textContent(row(id));
    ok(/期限の目安を過ぎたかも/.test(await t('a')) && /期限の目安が近い/.test(await t('b')) && !/期限/.test(await t('c')), 'C1 行の文字'); ok(!(await p.$('#early .it')) && !(await p.$(`${row('a')} .red, ${row('a')} .amb`)), 'C2 上の枠に出さず、色も付けない');
  },
  async 'E 上の枠に出した品を、「すべて」の一覧で繰り返さない'({ local }) {
    const { page: p } = await local([1, 2, 3, 4].map((n) => I({ id: `e${n}`, name: `品${n}`, location: '冷蔵庫', expiry: iso(n) })).concat(I({ id: 'z', name: '米', location: 'キッチン' })));
    const ids = (s) => p.$$eval(`${s} .it`, (a) => a.map((e) => e.dataset.id).join());
    ok((await ids('#early')) === 'e1,e2,e3' && (await ids('#lst')) === 'e4,z', `E1 枠の3品は下に出ず、枠に入らない品は下に出る ${await ids('#lst')}`);
    await p.click('[data-a=early]'); ok((await ids('#lst')) === 'z', 'E2 全部見ると、4品とも上だけ'); await p.click('#locs [data-l="冷蔵庫"]'); ok((await ids('#lst')) === 'e1,e2,e3,e4', 'E3 場所で絞ると、下にも出る'); await p.click('#locs [data-l=""]');
    await p.fill('#q', '品1'); ok((await ids('#lst')) === 'e1', 'E4 検索では出る'); await p.click('#qx'); await p.click('#early .it[data-id=e1] [data-use]'); await L.wait(SLOW); ok((await ids('#early')).includes('e1') && !(await ids('#lst')).includes('e1'), 'E5 枠で「なくなった」を押しても、枠に残る'); await p.click('#early .it[data-id=e1] [data-undo]'); await L.wait(100); ok((await get(p, 'e1')).qty === 1, 'E6 元に戻せる');
  },
  async '28-1 名前で追加: 区切って複数を一度に'({ local, cloud }) {
    const { page: p } = await local([I({ id: 'e', name: '卵', qty: 2, location: '冷蔵庫' }), I({ id: 'c', name: 'パン、6枚', qty: 1 })]), names = async () => (await L.items(p)).map((i) => `${i.name}${i.qty}`).sort().join();
    const was = await names(); await p.click('#addnav'); await p.click('#b-name'); await p.fill('#f-n', 'たまご、牛乳,ポン酢・ゆず 360ml，水 1,000ml');
    ok(/4品をまとめて追加/.test(await p.textContent('#f-dup')) && /卵\(いま2個\)/.test(await p.textContent('#f-dup')), '28-1a 何品か・登録済みの品を知らせる'); await p.click('#ok'); await p.waitForFunction(() => /4品を追加しました/.test(document.querySelector('#sa-res').textContent));
    ok((await names()) === ['卵3', 'パン、6枚1', '牛乳1', 'ポン酢・ゆず 360ml1', '水 1,000ml1'].sort().join(), `28-1b 4品入り、たまごは卵に足す ${await names()}`); ok((await p.inputValue('#f-n')) === '' && await p.isHidden('#sa-more'), '28-1c 欄は空に戻る');
    await L.wait(SLOW); await p.click('#sa-undo'); await L.wait(150); ok((await names()) === was && await p.isHidden('#sa-bar'), `28-1d 1回でまとめて元に戻る ${await names()}`);
    await p.fill('#f-n', '酢、酢'); await p.click('#ok'); await L.wait(400); ok((await L.items(p)).filter((i) => i.name === '酢').map((i) => i.qty).join() === '2', '28-1e 同じ品を2回書いたら2個(品は1つ)'); await L.wait(SLOW); await p.click('#sa-undo'); await L.wait(150); ok((await names()) === was, '28-1f それも戻る');
    await p.fill('#f-n', 'パン、6枚'); await p.click('#ok'); await L.wait(400); ok((await get(p, 'c')).qty === 2 && !(await L.items(p)).some((i) => i.name === '6枚') && await p.isVisible('#sa-more'), '28-1g 「、」入りの登録済みの名前は1品のまま');
    await p.evaluate(() => { const d = new DataTransfer(); d.setData('text', '味噌\n豆腐\r\n'); document.querySelector('#f-n').dispatchEvent(new ClipboardEvent('paste', { clipboardData: d, bubbles: true, cancelable: true })); }); ok((await p.inputValue('#f-n')) === '味噌、豆腐', `28-1h 改行の入った文字を貼っても、つながらない ${await p.inputValue('#f-n')}`);
    const { page: q, cg, rem } = await cloud([{ id: 'x', name: '米', qty: 1, cnt: true, lastAdd: { t: Date.now() - L.DAY, by: 'B', u: 'u-b', n: 1 } }], 100);
    await q.click('#addnav'); await q.click('#b-name'); await q.fill('#f-n', 'お米、油'); ok(/米: .*Bさんが追加/.test(await q.textContent('#f-dup .dupn')) && (await q.textContent('#ok')) === 'それでも追加する', '28-1i 重複の疑いを、品名つきで知らせる');
    await q.click('#ok'); await L.wait(SLOW + 200); ok((await cg('x')).qty === 2, '28-1j 足される'); await rem('x', { qty: 5, location: '物置' }); await L.wait(300); await q.click('#sa-undo'); await L.wait(400); const x = await cg('x'); ok(x.qty === 4 && x.location === '物置', `28-1k 元に戻しても、家族の変更は残る ${x.qty}/${x.location}`);
  },
  async '28-1 買い物の書き足し: 区切って複数を一度に'({ local }) {
    const { page: p } = await local([I({ id: 'e', name: '卵', qty: 2 }), I({ id: 's', name: '醤油', qty: 1, cnt: false })]); await go(p, 'shop');
    await p.fill('#wn', 'たまご、しょうゆ、電池、卵'); await p.press('#wn', 'Enter'); await L.wait(200); const t = await p.textContent('#toast');
    ok(/3品を買い物に入れました。もうある品: 卵\(家に2つ\)、醤油\(家にある\)/.test(t), `28-1l ${t}`); ok(!!(await get(p, 'e')).want && !!(await get(p, 's')).want && (await L.items(p)).length === 3, '28-1m 同義語は同じ品に');
    await p.click('#toast button'); await L.wait(200); const a = await L.items(p); ok(a.length === 2 && !a.some((i) => i.want), '28-1n まとめて元に戻る');
    await p.fill('#wn', '電池'); await p.press('#wn', 'Enter'); await L.wait(150); ok(/「電池」を買い物に入れました$/.test(await p.textContent('#toast')), '28-1o 1品のときは前と同じ');
  },
  async '28-2 「買った」の行の＋1'({ local, cloud }) {
    const { page: p } = await local([I({ id: 'x', name: '牛乳', qty: 0, buyQty: 1, expiry: '2020-01-01' })]), li = '.li[data-id=x]'; await go(p, 'shop'); const was = JSON.stringify(await get(p, 'x'));
    await p.click(li); await L.wait(SLOW); await p.click(`${li} [data-more]`); await p.click(`${li} [data-more]`); await L.wait(150); ok((await get(p, 'x')).qty === 3 && /3つ買った/.test(await p.textContent(li)), `28-2a 買った→＋1を2回で3 ${(await get(p, 'x')).qty}`);
    await p.reload(); await p.waitForSelector('#lst'); await go(p, 'shop'); await p.click(`${li} [data-undo]`); await L.wait(200); const i = await get(p, 'x'); ok(i.qty === 0 && i.expiry === '2020-01-01' && !i.lastAdd && !i.log, `28-2b 開き直しても、元に戻すで全部戻る ${JSON.stringify(i)} / ${was}`); ok(!!(await p.$(`${li}[data-buy]`)), '28-2c また「買うもの」に');
    const { page: q, cg, rem } = await cloud([{ id: 'x', name: '牛乳', qty: 0 }, { id: 'o', name: '油', qty: 1 }], 100); await go(q, 'shop'); await q.click(li); await L.wait(SLOW); await rem('x', { qty: 4, location: '物置' }); await L.wait(300); await q.click(`${li} [data-more]`); await L.wait(300); ok((await cg('x')).qty === 5, '28-2d 家族が足したあとの数に足す');
    await q.click(`${li} [data-undo]`); await L.wait(400); const c = await cg('x'); ok(c.qty === 3 && c.location === '物置', `28-2e 自分の2つだけ戻る ${c.qty}/${c.location}`);
  },
  async '28-3 買い物リストを送る'({ local }) {
    const { page: p } = await local([I({ id: 'a', name: '牛乳', qty: 0, category: '食品', location: '冷蔵庫' }), I({ id: 'b', name: '電池', qty: 0 }), I({ id: 'c', name: '米', qty: 3 }), I({ id: 'd', name: '油', qty: 0, category: '食品' })]); await go(p, 'shop'); await p.click('.li[data-id=d]'); await L.wait(150);
    const mock = (err, noClip) => p.evaluate(([err, noClip]) => { window.__s = []; window.__c = []; const def = (k, v) => Object.defineProperty(navigator, k, { value: v, configurable: true });
      def('share', err === 'none' ? undefined : async (d) => { window.__s.push(d); if (err) throw new DOMException('x', err); }); def('clipboard', { writeText: async (t) => { if (noClip) throw new Error('x'); window.__c.push(t); } }); document.querySelector('#toast').textContent = ''; }, [err, noClip]);
    const send = async (...a) => { await mock(...a); await p.click('[data-send]'); await L.wait(150); return p.evaluate(() => ({ s: window.__s, c: window.__c, t: document.querySelector('#toast').textContent })); };
    let r = await send(''); ok(JSON.stringify(r.s) === JSON.stringify([{ text: '牛乳\n電池' }]) && !r.c.length, `28-3a まだ買っていない品の名前だけを送る ${JSON.stringify(r.s)}`);
    r = await send('AbortError'); ok(!r.c.length && !r.t, '28-3b 送るのをやめたら何もしない'); r = await send('none'); ok(r.c[0] === '牛乳\n電池' && /コピーしました/.test(r.t), '28-3c 共有が無ければコピーして知らせる');
    r = await send('NotAllowedError'); ok(r.c.length === 1, '28-3d 共有に失敗してもコピー'); r = await send('none', true); ok(/コピーできません/.test(r.t), '28-3e コピーも失敗したら知らせる');
  },
  async '28-4 置き場所が無い品に、よく使う場所のボタン'({ local }) {
    const mk = (l, n) => Array.from({ length: n }, (_, k) => I({ name: `${l}の品${k}`, location: l })); const { page: p } = await local([I({ id: 'x', name: 'なぞの品', location: '', category: '' }), ...mk('洗面所', 2), ...mk('冷蔵庫', 5), ...mk('物置', 4), ...mk('キッチン', 3), ...mk('玄関', 1)]);
    const q = () => p.$$eval('#s-lq:not([hidden]) [data-l]', (a) => a.map((e) => e.dataset.l).join()); await sheet(p, 'x'); ok((await q()) === '冷蔵庫,物置,キッチン,洗面所', `28-4a 多い順に4つ ${await q()}`);
    await p.click('#s-lq [data-l="物置"]'); await L.wait(150); ok((await get(p, 'x')).location === '物置' && (await p.inputValue('#f-l')) === '物置' && !(await q()), '28-4b 1回で入り、ボタンは消える');
    await p.click('#s-undo'); await L.wait(150); ok(!(await get(p, 'x')).location && !!(await q()), '28-4c 元に戻すと、また出る');
  },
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
