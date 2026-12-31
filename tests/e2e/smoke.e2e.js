// 主要な既存フローの煙テスト(お試しモード・カメラなし)。  node tests/e2e/smoke.e2e.js  (README 参照)
const L = require('./lib.js');
const T = L.suite('smoke'), ok = T.ok, DAY = L.DAY;
const shut = (p) => p.waitForFunction(() => !document.getElementById('dlg').open);
const list = (page) => page.$$eval('.it .nm', (a) => a.map((e) => e.textContent));
const qtyBtn = (page, id) => page.textContent(`.it[data-id="${id}"] [data-q]`);

async function main(base) {
  const br = await L.launch();
  const today = new Date(), iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const seed = [
    L.item({ name: 'ミルクティー', qty: 3, category: '飲み物', location: 'キッチン' }),
    L.item({ name: '食パン', qty: 1, category: '食品', location: 'キッチン', expiry: iso(new Date(+today + 2 * DAY)) }),
    L.item({ name: 'シャンプー', qty: 2, category: '美容・ケア', location: '洗面所', minQty: 1 }),
  ];
  const { page, errs, bad } = await L.newPage(br, { base, seed });
  await page.goto(base); await page.waitForSelector('.it');
  ok((await page.title()) === 'うちの在庫', '1 タイトル');
  ok((await page.$$('#tabs [data-tab]')).length === 5 && !!(await page.$('#addnav')), '2 下のタブ(在庫・買い物・おしらせ・まとめて追加・家族)と＋');
  ok((await list(page)).length === 3, `3 在庫一覧に3品 ${await list(page)}`);
  // 手入力の追加
  await page.click('#addnav'); await page.fill('#f-n', 'テスト洗濯洗剤'); await page.fill('#f-q', '2'); await page.click('#ok'); await shut(page);
  ok((await list(page)).includes('テスト洗濯洗剤'), '4 手入力の追加(一覧に出る)');
  let it = (await L.items(page)).find((i) => i.name === 'テスト洗濯洗剤');
  ok(it.qty === 2 && !!it.category && !!it.location, `5 自動の分類・置き場所が入る ${it.category}/${it.location}`);
  await page.click('#addnav'); await page.fill('#f-n', 'テスト洗濯洗剤'); await page.waitForTimeout(100);
  ok(/登録済みです/.test(await page.textContent('#f-dup')) && /数量を足す/.test(await page.textContent('#ok')), '6 同名は「登録済みです」の案内・数量を足す');
  await page.fill('#f-q', '1'); await page.click('#ok'); await shut(page);
  ok(+(await qtyBtn(page, it.id)) === 3, '7 同名の追加は数量が足される');
  await page.click('#addnav'); await page.fill('#f-n', 'つづけて1'); await page.click('#again'); await page.fill('#f-n', 'つづけて2'); await page.click('#ok'); await shut(page);
  ok((await list(page)).includes('つづけて1') && (await list(page)).includes('つづけて2'), '8 「続けて追加」');
  // −/＋ と Undo
  const mid = 'i-ミルクティー';
  await page.click(`.it[data-id="${mid}"] [data-d="-1"]`); ok(+(await qtyBtn(page, mid)) === 2, '9 −で減る');
  await page.click('#toast button'); await page.waitForTimeout(200); ok(+(await qtyBtn(page, mid)) === 3, '10 Undoで元に戻る');
  await page.click(`.it[data-id="${mid}"] [data-d="1"]`); ok(+(await qtyBtn(page, mid)) === 4, '11 ＋で増える');
  await page.click('#toast button'); await page.waitForTimeout(200); ok(+(await qtyBtn(page, mid)) === 3, '12 ＋のUndo');
  // 数量の直接入力
  await page.click(`.it[data-id="${mid}"] [data-q]`); await page.fill('#f-q', '7'); await page.click('#ok'); await shut(page);
  ok(+(await qtyBtn(page, mid)) === 7, '13 数量をタップして直接入力');
  // 検索
  await page.fill('#q', 'みるく');
  ok((await list(page)).join() === 'ミルクティー', `14 ひらがなで検索 → カタカナの品 ${await list(page)}`);
  await page.fill('#q', 'ｼｬﾝﾌﾟｰ'); ok((await list(page)).join() === 'シャンプー', '15 半角カナでも検索');
  await page.fill('#q', 'ありません'); ok((await list(page)).length === 0, '16 該当なし');
  await page.click('#qx'); ok((await list(page)).length >= 3, '17 検索を消すと全部戻る');
  // 4つの表示
  for (const [k, n] of [['loc', '置き場所別'], ['cat', '分類別'], ['flat', 'すべて'], ['plan', '間取り']]) {
    await page.click(`[data-mode=${k}]`);
    const on = await page.getAttribute(`[data-mode=${k}]`, 'aria-pressed');
    const has = k === 'plan' ? await page.isVisible('#fp') : (await page.$$('.it')).length >= 3;
    ok(on === 'true' && has, `18 表示「${n}」に切り替わる`);
  }
  // 間取り: ひな形 → 部屋をタップ
  await page.click('.fpk [data-t="1K"]'); await page.waitForSelector('.fpr');
  ok((await page.$$('.fpr')).length >= 4, '19 間取りのひな形を入れると部屋が並ぶ');
  await page.click('.fpr >> text=洗面所'); await page.waitForSelector('.fpbk');
  ok((await page.textContent('#fp')).includes('シャンプー') && /この部屋の品/.test(await page.textContent('#fp')), '20 部屋をタップするとこの部屋の品が出る');
  await page.click('.fpbk'); await page.click('[data-mode=loc]');
  // バーコード(番号入力・オフ)
  await page.click('#scan'); await page.waitForSelector('#bn');
  ok(await page.getAttribute('#sa-sw', 'aria-checked') === 'false', '21 スキャン画面(確認なしはオフ)');
  await page.fill('#bn', '4901234567894'); await page.click('#bg'); await page.waitForSelector('#b-form');
  ok(/新しい商品/.test(await page.textContent('#dlg-h')), '22 番号入力 → 登録フォーム(オフは従来どおり)');
  await page.fill('#b-n', 'テスト歯みがき粉'); await page.click('#bok'); await page.waitForSelector('#bn');
  it = (await L.items(page)).find((i) => i.name === 'テスト歯みがき粉');
  ok(it && it.barcode === '4901234567894' && it.source === 'barcode', '23 バーコードの品が登録される');
  await page.fill('#bn', '4901234567894'); await page.click('#bg'); await page.waitForSelector('#b-form');
  ok(/登録済みの商品/.test(await page.textContent('#dlg-h')) && (await page.inputValue('#b-n')) === 'テスト歯みがき粉', '24 登録済みの番号は名前が入って出る');
  await page.click('#bok'); await page.waitForSelector('#bn'); await page.click('#bx'); await shut(page);
  ok((await L.items(page)).find((i) => i.name === 'テスト歯みがき粉').qty === 2, '25 登録済みの番号は数量が足される');
  // 貼り付けの取り込み
  await page.click('#tabs [data-tab=import]'); await page.click('#pst > summary'); await page.fill('#tx', 'スーパー テスト\n2024年10月26日(土)\n牛乳 1L  198\nシャンプー 398\n合計 596'); await page.click('#tb');
  await page.waitForSelector('#ok'); ok(/2件を登録/.test(await page.textContent('#ok')), '26 貼り付け → 確認(2件)');
  await page.click('#ok'); await shut(page);
  const its = await L.items(page);
  ok(its.some((i) => i.name === '牛乳 1L') && its.find((i) => i.name === 'シャンプー').qty === 3, '27 登録(新規・既存に足す)');
  // 買い物・おしらせ・家族
  await page.click('#tabs [data-tab=shop]'); ok((await page.textContent('#view')).includes('買い物リスト'), '28 買い物タブ');
  // ラインの無い品を使い切る → 買い物に出る → 「もう買わない」で外れる → 元に戻す
  await page.click('#tabs [data-tab=stock]');
  for (let n = 0; n < 20 && +(await qtyBtn(page, mid)) > 0; n++) await page.click(`.it[data-id="${mid}"] [data-d="-1"]`);
  ok(/買い物リストに入れました/.test(await page.textContent('#toast')), '28a 0個になったら知らせる');
  await page.click('#tabs [data-tab=shop]');
  const skip = '[aria-label="ミルクティーはもう買わない"]';
  ok(!!(await page.$(skip)) && /なくなった品/.test(await page.textContent('#view')), '28b ラインの無い品も0個で買い物に出る');
  await page.click(skip); await page.waitForTimeout(200); ok(!(await page.$(skip)), '28c 「もう買わない」で外れる');
  await page.click('#toast button'); await page.waitForTimeout(200); ok(!!(await page.$(skip)), '28d 元に戻す');
  await page.fill('#wn', 'テストラップ'); await page.press('#wn', 'Enter'); await page.waitForTimeout(200);
  ok(/メモした品/.test(await page.textContent('#view')) && !!(await page.$('[aria-label="テストラップをメモから消す"]')), '28e 在庫に無い物をメモできる');
  await page.click('[aria-label^="テストラップを買った"]'); await page.waitForTimeout(300);
  const wr = (await L.items(page)).find((i) => i.name === 'テストラップ');
  ok(wr.qty === 1 && !wr.want, '28f 「買った」でメモから外れる');
  await page.fill('#wn', 'テスト消すメモ'); await page.press('#wn', 'Enter'); await page.waitForTimeout(200);
  await page.click('[aria-label="テスト消すメモをメモから消す"]'); await page.waitForTimeout(200);
  ok(!(await L.items(page)).some((i) => i.name === 'テスト消すメモ'), '28g メモだけの品は、消すと在庫にも残らない');
  await page.click('#tabs [data-tab=ai]'); await page.waitForTimeout(200); ok((await page.textContent('#view')).length > 20, '29 おしらせタブ');
  await page.click('#tabs [data-tab=family]');
  const ft = await page.textContent('#view');
  ok(/データの書き出し/.test(ft) && /重複の注意/.test(ft) && /v38/.test(ft), '30 家族タブ(書き出し・重複の注意・版 v38)');
  // 期限: 使い切った品を「買った」→ 古い期限は残らない。購入日は今日(端末の日付)
  await page.evaluate((old) => { const a = JSON.parse(localStorage.getItem('hs-items')); a.push({ id: 'i-old', name: '古い納豆', qty: 0, minQty: 1, category: '食品', location: '冷蔵庫', expiry: old }); localStorage.setItem('hs-items', JSON.stringify(a)); localStorage.setItem('hs-autoexp', '0'); }, iso(new Date(+today - 5 * DAY)));
  await page.reload(); await page.waitForSelector('#tabs [data-tab=shop]'); await page.click('#tabs [data-tab=shop]');
  await page.click('[aria-label^="古い納豆を買った"]'); await page.waitForTimeout(300);
  const nt = (await L.items(page)).find((i) => i.id === 'i-old');
  ok(nt.qty === 1 && !nt.expiry && nt.boughtAt === iso(new Date()), `30a 「買った」で古い期限が消え、購入日は今日 ${nt.expiry}/${nt.boughtAt}`);
  ok(nt.lastAdd?.via === 'buy', '30b 「買った」の印が残る');
  await page.evaluate(() => localStorage.setItem('hs-test', '1')); await page.reload(); await page.waitForSelector('#addnav');
  await page.evaluate(() => window.__hsAsUser({ uid: 'local', name: 'この端末' }));
  await page.click('#addnav'); await page.fill('#f-n', '古い納豆'); await page.waitForTimeout(100);
  ok(/「買った」で足しています/.test(await page.textContent('#f-dup')), '30c 自分が「買った」直後の追加は注意する');
  await page.click('#cx'); await shut(page);
  await page.click('#tabs [data-tab=import]'); await page.click('#pst > summary'); await page.fill('#tx', '入力中の文章');
  await page.evaluate(() => { const a = JSON.parse(localStorage.getItem('hs-items')); a[0].qty += 1; localStorage.setItem('hs-items', JSON.stringify(a)); });
  await page.click('#addnav'); await page.fill('#f-n', '描き直し用'); await page.click('#ok'); await shut(page); await page.waitForTimeout(200);
  ok((await page.inputValue('#tx')) === '入力中の文章' && await page.isVisible('#tx'), '30d 更新で描き直しても、貼り付け中の文章は残る');
  await page.click('#tabs [data-tab=stock]'); await page.evaluate((old) => { const a = JSON.parse(localStorage.getItem('hs-items')); a.push({ id: 'i-exp', name: '期限切れの豆腐', qty: 1, location: '冷蔵庫', expiry: old }); localStorage.setItem('hs-items', JSON.stringify(a)); }, iso(new Date(+today - 3 * DAY)));
  await page.reload(); await page.waitForSelector('.it[data-id="i-exp"]');
  await page.click('.it[data-id="i-exp"] [data-d="-1"]'); await page.click('.it[data-id="i-exp"] [data-d="1"]'); await page.waitForTimeout(200);
  ok(!!(await L.items(page)).find((i) => i.id === 'i-exp').expiry, '30e −の押し間違いを＋で戻しても期限は残る');
  await page.click('#addnav'); await page.fill('#f-n', 'もう買わない品'); await page.click('#f-sum'); await page.check('#f-nb'); await page.click('#ok'); await shut(page);
  ok(!!(await L.items(page)).find((i) => i.name === 'もう買わない品').noBuy, '30f 追加のときの「買い物リストに出さない」が保存される');
  ok(!errs.length, `31 ページエラー0 ${errs}`);
  ok(!bad.length, `32 404なし ${bad}`);
  await br.close();
  return T.done();
}
(async () => {
  const s = await L.serve(); let code = 1;
  try { code = await main(s.base); } catch (e) { console.error(e); } finally { s.stop(); }
  process.exit(code);
})();
