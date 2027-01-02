// 重複登録の注意(lastAdd)と、「読んだらすぐ追加」(確認なしスキャン)の検査。  node tests/e2e/dup-scan.e2e.js  (README 参照)
// クラウドの「家族2人」は、お試しモードのまま window.__hsAsUser({uid,name}) で別の人になって再現する(localStorage hs-test=1 のときだけ有効)
const L = require('./lib.js');
const T = L.suite('dup-scan'), ok = T.ok, DAY = L.DAY;
const A = '4901234567894', B = '4909876543214', C = '4902102123457'; // C は名前が見つからない番号
const NOW = Date.now(), U = { a: { uid: 'u-a', name: 'A' }, b: { uid: 'u-b', name: 'B' } };
const MILK = 'テスト牛乳 1L';
const la = (daysAgo, by = 'B', u = 'u-b', n = 1) => ({ t: NOW - daysAgo * DAY, by, u, n });

const asUser = (page, u) => page.evaluate((u) => window.__hsAsUser(u), u);
const qtyOf = async (page, name) => (await L.items(page)).find((i) => i.name === name)?.qty;
const waitQty = (page, name, q, ms = 20000) => page.waitForFunction(([n, q]) => JSON.parse(localStorage.getItem('hs-items') || '[]').find((i) => i.name === n)?.qty === q, [name, q], { timeout: ms }).then(() => true, () => false);
const SCAN = '#dlg[data-kind=barcode] #b-man'; // カメラの画面が出ている目印
const SLOW = 650; // 「元に戻す」は、押し間違いを防ぐため、直前の操作から0.5秒は効かない
const openScan = async (page) => { await page.click('#addnav'); await page.waitForSelector(SCAN); };
const nameAdd = async (page) => { await openScan(page); await page.click('#b-name'); await page.waitForSelector('#n-form'); };
const addName = async (page, name) => { await nameAdd(page); await page.fill('#f-n', name); await page.click('#ok'); await page.waitForSelector('#sar:not([hidden])'); await page.click('#cx'); await shut(page); };
const settings = async (page, box) => { await page.click('#tabs [data-tab=stock]'); await page.click('[data-go=family]'); await page.click(`${box} > summary`); };
const openSheet = async (page, id) => { await page.click(`#view .it[data-id="${id}"] [data-edit]`); await page.click('#s-more > summary'); };
const setQty = async (page, id, q) => { await openSheet(page, id); await page.fill('#f-q', String(q)); await page.press('#f-q', 'Enter'); await page.click('#cx'); await shut(page); };
const typeNo = async (page, n) => { if (!(await page.isVisible('#bn'))) await page.click('#b-man > summary'); await page.fill('#bn', n); };
const shut = (p) => p.waitForFunction(() => !document.getElementById('dlg').open);
const undefOk = async (page, msg) => ok(!(await page.evaluate(() => window.__undef)).length, `${msg}: 保存データに undefined が入らない ${JSON.stringify(await page.evaluate(() => window.__undef))}`);
const note = (page, sel = '#f-dup') => page.evaluate((s) => document.querySelector(s)?.innerText || '', sel);

async function main(base) {
  // ======== ① 重複の注意(カメラなし) ========
  let br = await L.launch();
  const mk = (o) => L.newPage(br, { base, ...o });
  {
    // --- 手入力の追加: Aさんが追加 → Bさんが同じ品を足そうとする ---
    const { page, errs, bad } = await mk({});
    await page.goto(base); await page.waitForSelector('#addnav');
    await asUser(page, U.a);
    await addName(page, MILK);
    let it = (await L.items(page)).find((i) => i.name === MILK);
    ok(it?.lastAdd && it.lastAdd.by === 'A' && it.lastAdd.u === 'u-a' && it.lastAdd.n === 1 && Math.abs(it.lastAdd.t - Date.now()) < 5000, `新規の追加で lastAdd が付く ${JSON.stringify(it?.lastAdd)}`);
    ok(Object.keys(it.lastAdd).sort().join() === 'by,n,t,u' && typeof it.lastAdd.t === 'number' && typeof it.lastAdd.by === 'string', 'lastAdd は t/by/u/n だけ(入れ子なし)');
    await asUser(page, U.a);
    await nameAdd(page); await page.fill('#f-n', MILK);
    let t = await note(page);
    ok(/さきほど自分が追加しています\(\+1・いま1個\)/.test(t) && !(await page.$('#f-dup .dupn.strong')), `自分の追加は「自分が」と控えめに出る: ${t}`);
    await page.click('#cx');
    await asUser(page, U.b);
    await nameAdd(page); await page.fill('#f-n', MILK);
    t = await note(page);
    ok(/さきほどAさんが追加しています\(\+1・いま1個\)。重複していませんか\?/.test(t) && !!(await page.$('#f-dup .dupn.strong')), `他の人(7日以内)は強調して出る: ${t}`);
    ok((await page.textContent('#f-dup')).includes('⚠'), '強調はアイコン付き(色だけに頼らない)');
    await page.fill('#f-n', MILK + 'x'); t = await note(page); ok(!/追加しています/.test(t), '別の名前なら出ない');
    await page.fill('#f-n', MILK); ok(/それでも追加する/.test(await page.textContent('#ok')), '注意が出ているときは、ボタンが「それでも追加する」');
    await page.fill('#f-n', ''); const chip = `#n-list .chip[data-id="${it.id}"]`; await page.click(chip); await page.waitForTimeout(150);
    ok((await qtyOf(page, MILK)) === 1 && /Aさんが追加しています/.test(await note(page)), 'いつもの品を1回押しただけでは、重複の疑いがある品は足さずに注意を出す');
    await page.click('#ok'); await waitQty(page, MILK, 2, 3000); await page.click('#cx'); await shut(page);
    it = (await L.items(page)).find((i) => i.name === MILK);
    ok(it.qty === 2 && it.lastAdd.by === 'B' && it.lastAdd.u === 'u-b', `Bさんが足すと lastAdd が更新される ${JSON.stringify(it.lastAdd)}`);
    await undefOk(page, '手入力');
    ok(!errs.length && !bad.length, `エラーなし ${errs} ${bad}`);
    await page.context().close();
  }
  {
    // --- 期間・設定・古い品目・時刻の言い方 ---
    const seed = [
      L.item({ name: '古い追加', qty: 2, lastAdd: la(20) }),
      L.item({ name: '十日前', qty: 2, lastAdd: la(10, 'B', 'u-b', 3) }),
      L.item({ name: '古い版の品', qty: 3, updatedBy: 'B', updatedAt: NOW - 3 * DAY }),
      L.item({ name: '古い版の自分', qty: 3, updatedBy: 'A', updatedAt: NOW - 3 * DAY }),
      L.item({ name: '何もない品', qty: 1 }),
      L.item({ name: '十分前', qty: 1, lastAdd: { t: NOW - 10 * 6e4, by: 'B', u: 'u-b', n: 1 } }),
      L.item({ name: '三時間前', qty: 1, lastAdd: { t: NOW - 3 * 36e5, by: 'B', u: 'u-b', n: 1 } }),
      L.item({ name: '昨日', qty: 1, lastAdd: { t: new Date(new Date().getFullYear(), new Date().getMonth(), new Date().getDate() - 1, 12).getTime(), by: 'B', u: 'u-b', n: 1 } }),
      L.item({ name: '三週間', qty: 1, lastAdd: la(25) }),
      L.item({ name: '数なし', qty: 1, lastAdd: la(2, 'B', 'u-b', 0) }),
      L.item({ name: '三か月前', qty: 1, lastAdd: la(95) }),
    ];
    const { page, errs } = await mk({ seed });
    await page.goto(base); await page.waitForSelector('#addnav');
    await asUser(page, U.a);
    const probe = async (name) => { await nameAdd(page); await page.fill('#f-n', name); const t = await note(page); await page.click('#cx'); return t; };
    ok(!/追加しています/.test(await probe('古い追加')), '14日(既定)をすぎた追加は出ない');
    let t = await probe('十日前'); ok(/10日前に/.test(t) && /\+3・いま2個/.test(t) && !(await (async () => { await nameAdd(page); await page.fill('#f-n', '十日前'); const s = !!(await page.$('#f-dup .dupn.strong')); await page.click('#cx'); return s; })()), `7日をすぎた他の人の追加は、出るが控えめ: ${t}`);
    t = await probe('古い版の品'); ok(/最後に変更したのはBさんです\(3日前\)/.test(t) && !/追加しています/.test(t), `lastAdd が無い古い品は弱い文言: ${t}`);
    t = await probe('古い版の自分'); ok(/最後に変更したのは自分です\(3日前\)/.test(t), `古い品の自分の変更: ${t}`);
    ok(!/変更|追加しています/.test(await probe('何もない品')), '記録がない品は出ない');
    ok(/さきほどBさんが追加/.test(await probe('十分前')), '10分前 → さきほど');
    ok(/3時間前にBさんが追加/.test(await probe('三時間前')), '3時間前 → 3時間前に');
    ok(/昨日Bさんが追加/.test(await probe('昨日')), '昨日 → 昨日');
    t = await probe('数なし'); ok(/2日前にBさんが追加しています\(いま1個\)/.test(t), `増えた数が無いときは +n を出さない: ${t}`);
    // 設定: 期間を30日に → 古い追加も出る(25日前 → 3週間前)
    await page.evaluate(() => localStorage.setItem('hs-dupdays', '30'));
    ok(/3週間前にBさんが追加/.test(await probe('三週間')), '期間30日なら25日前は「3週間前」');
    ok(!/追加しています/.test(await probe('三か月前')), '30日をこえる追加は出ない');
    await page.evaluate(() => localStorage.setItem('hs-dupwarn', '0'));
    ok(!/追加しています|変更/.test(await probe('十日前')), '設定オフなら出ない');
    await page.evaluate(() => { localStorage.setItem('hs-dupwarn', '1'); localStorage.setItem('hs-dupdays', '14'); });
    // 品目の品のシート: 最後に追加(見るだけ。期間に関係なく)
    await openSheet(page, 'i-三か月前');
    t = await note(page); ok(/最後に追加: 3か月前 Bさん\(\+1\)/.test(t), `品のシートに「最後に追加」: ${t}`);
    await page.click('#cx');
    await openSheet(page, 'i-三時間前'); t = await note(page); ok(/最後に追加: 3時間前 Bさん/.test(t), `品のシート(3時間前): ${t}`);
    await page.click('#cx');
    ok(!errs.length, `エラーなし ${errs}`);
    await page.context().close();
  }
  {
    // --- お試しモード(一人)は出さない / 呼び名 / メールだけのとき ---
    const seed = [L.item({ name: '牛乳', qty: 2, lastAdd: la(1) })];
    const { page } = await mk({ seed });
    await page.goto(base); await page.waitForSelector('#addnav');
    await nameAdd(page); await page.fill('#f-n', '牛乳');
    ok(!/追加しています/.test(await note(page)) && !!(await page.textContent('#f-dup')).includes('登録済みです'), 'お試しモードでは注意を出さない(従来の「登録済みです」だけ)');
    await page.click('#cx');
    await shut(page); await settings(page, '#dpw');
    ok(!!(await page.$('#dw-on')) && (await page.$$('#dw-days input[type=radio]')).length === 4, '設定に「二重に入れたときの注意」(オン/オフ・3/7/14/30日)');
    ok(await page.isChecked('#dw-on') && await page.isChecked('#dw-days input[value="14"]'), '既定はオン・14日');
    await page.check('#dw-days input[value="7"]'); await page.fill('#dw-nick', 'パパ'); await page.press('#dw-nick', 'Tab');
    const ls = await page.evaluate(() => [localStorage.getItem('hs-dupdays'), localStorage.getItem('hs-nick')]);
    ok(ls[0] === '7' && ls[1] === 'パパ', `設定が端末に保存される ${ls}`);
    await asUser(page, { uid: 'u-m', name: 'mama.suzuki@example.com' });
    await addName(page, '新しい品');
    let it = (await L.items(page)).find((i) => i.name === '新しい品');
    ok(it?.lastAdd?.by === 'パパ', `呼び名があれば by に使う: ${it?.lastAdd?.by}`);
    await page.fill('#dw-nick', ''); await page.press('#dw-nick', 'Tab');
    await addName(page, '別の品');
    it = (await L.items(page)).find((i) => i.name === '別の品');
    ok(it?.lastAdd?.by === 'mama.suzuki', `呼び名が空・メールだけなら @ より前: ${it?.lastAdd?.by}`);
    await page.context().close();
  }
  {
    // --- lastAdd は増えるたびに更新 / 減る・Undo では付かない ---
    const seed = [L.item({ name: '洗剤', qty: 2, cnt: true, lastAdd: la(3, 'B', 'u-b', 1) })];
    const { page } = await mk({ seed });
    await page.goto(base); await page.waitForSelector('.it');
    await asUser(page, U.a);
    const get = async () => (await L.items(page)).find((i) => i.name === '洗剤');
    const before = await get();
    await page.click('#view .it[data-id="i-洗剤"] [data-use]');
    let it = await get();
    ok(it.qty === 1 && JSON.stringify(it.lastAdd) === JSON.stringify(before.lastAdd), '減らしても lastAdd はそのまま');
    await page.waitForTimeout(SLOW); await page.click('#view .it[data-id="i-洗剤"] [data-undo]'); await page.waitForTimeout(150);
    it = await get(); ok(it.qty === 2 && JSON.stringify(it.lastAdd) === JSON.stringify(before.lastAdd), '減らしたあと Undo しても lastAdd はそのまま');
    await openSheet(page, 'i-洗剤'); await page.click('#f-qp');
    it = await get(); ok(it.qty === 3 && it.lastAdd.by === 'A' && it.lastAdd.u === 'u-a' && it.lastAdd.n === 1 && it.lastAdd.t > before.lastAdd.t, `＋で lastAdd が更新される ${JSON.stringify(it.lastAdd)}`);
    await page.click('#s-undo'); await page.waitForTimeout(150); await page.click('#cx'); await shut(page);
    it = await get(); ok(it.qty === 2 && JSON.stringify(it.lastAdd) === JSON.stringify(before.lastAdd), '＋を Undo すると、前の lastAdd に戻る');
    await setQty(page, 'i-洗剤', 5);
    it = await get(); ok(it.qty === 5 && it.lastAdd.n === 3 && it.lastAdd.by === 'A', `編集で数を増やすと +3 で記録 ${JSON.stringify(it.lastAdd)}`);
    await setQty(page, 'i-洗剤', 1);
    const t5 = it.lastAdd.t; it = await get(); ok(it.qty === 1 && it.lastAdd.t === t5, '編集で減らしても lastAdd はそのまま');
    await undefOk(page, '＋/−/Undo');
    await page.context().close();
  }
  {
    // --- 取り込み確認(貼り付け): 注意のバッジ・件数・チェックを外す/元に戻す ---
    const seed = [L.item({ name: '牛乳 1L', qty: 1, lastAdd: la(3, 'B', 'u-b', 2) }), L.item({ name: '食パン 6枚切り', qty: 1, lastAdd: la(1, 'A', 'u-a', 1) }), L.item({ name: '豆腐', qty: 1 })];
    const { page, errs } = await mk({ seed });
    await page.goto(base); await page.waitForSelector('.it'); await asUser(page, U.a);
    await openScan(page); await page.click('#b-etc'); await page.waitForSelector('#pst');
    await page.click('#pst > summary'); await page.fill('#tx', 'スーパー まるやま\n2024年10月26日(土)\n牛乳 1L  198\n食パン 6枚切り 128\n豆腐 68\nたまご 258\n合計 652');
    await page.click('#tb'); await page.waitForSelector('#dupb:not([hidden])');
    const bt = await page.textContent('#dupb');
    ok(/2件は最近追加された品です。重複していないか確認してください/.test(bt), `上に件数の案内: ${bt.trim()}`);
    const badges = await page.$$eval('.dupr:not([hidden])', (a) => a.map((e) => e.innerText));
    ok(badges.length === 2 && badges.some((x) => /Bさんが3日前に追加\(\+2\)/.test(x)) && badges.some((x) => /自分が昨日追加\(\+1\)/.test(x)), `行ごとのバッジ(他の人・自分): ${badges}`);
    ok((await page.$$eval('[data-on]', (a) => a.every((e) => e.checked))), '既定はチェックのまま');
    await page.click('#dupbtn');
    const on1 = await page.$$eval('[data-on]', (a) => a.map((e) => e.checked));
    ok(on1.filter(Boolean).length === 2 && !on1[0] && !on1[1], `注意のある行だけチェックが外れる ${on1}`);
    ok(/2件を登録/.test(await page.textContent('#ok')), '登録の件数も合う');
    ok(/外したチェックを元に戻す/.test(await page.textContent('#dupbtn')), 'ボタンが「元に戻す」に変わる');
    await page.click('#dupbtn');
    ok((await page.$$eval('[data-on]', (a) => a.every((e) => e.checked))), '元に戻せる');
    await page.click('#dupbtn'); await page.click('[data-on="0"]');
    const on2 = await page.$$eval('[data-on]', (a) => a.map((e) => e.checked)); ok(on2[0] && !on2[1] && on2[2], `行ごとのチェックで手で直せる ${on2} ${await page.$$eval('[data-nm]', (a) => a.map((e) => e.value))}`);
    await page.fill('[data-nm="0"]', '別の名前'); await page.waitForTimeout(100);
    ok(/1件は最近/.test(await page.textContent('#dupb')), '名前を直すと注意の件数も変わる');
    await page.fill('[data-nm="0"]', '牛乳 1L');
    await page.click('#ok'); await page.waitForTimeout(300);
    const its = await L.items(page), m = its.find((i) => i.name === '牛乳 1L');
    ok(m.qty === 2 && m.lastAdd.by === 'A' && m.lastAdd.n === 1, `取り込みで足すと lastAdd が更新される ${JSON.stringify(m.lastAdd)}`);
    const tm = its.find((i) => i.name === 'たまご');
    ok(tm && tm.lastAdd && tm.lastAdd.by === 'A', '取り込みの新規品にも lastAdd');
    await undefOk(page, '取り込み');
    ok(!errs.length, `エラーなし ${errs}`);
    await page.context().close();
  }
  await br.close();

  // ======== ② 確認なしスキャン(偽カメラ + ZXing) ========
  const hold = L.makeVideo(`${A}:14`, 'hold'), multi = L.makeVideo(`blank:8,${A}:4,blank:3,${B}:4,blank:60`, 'multi'), unk = L.makeVideo(`blank:1,${C}:30`, 'unk'), both = L.makeVideo(`blank:1,${B}:30`, 'b');
  const milk = (extra = {}) => L.item({ name: MILK, qty: 1, barcode: A, ...extra });
  {
    // (1)(2)(5)(7)(9) オンにすると確認の画面なしで足される / 映し続けても1回 / 元に戻す / 状態の記憶 / カメラは開いたまま
    br = await L.launch({ video: hold });
    const { page, errs } = await mk({ seed: [milk()] });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await settings(page, '#scw');
    ok(await page.isChecked('#sa-sw') && await page.isChecked('#sa-dup'), '(7) 既定は「読んだら、すぐ追加」・重複の疑いは確認する');
    const sw = await page.$('#sa-sw'), bb = await sw.boundingBox();
    ok(bb.height >= 44 && bb.width >= 44 && (await sw.getAttribute('role')) === 'switch', `スイッチは44px以上・role=switch (${bb.width}x${bb.height})`);
    ok(/読んだら、すぐ追加する/.test(await page.textContent('#scw')), 'ラベルは「読んだら、すぐ追加する」');
    await openScan(page);
    ok(await page.isVisible('#b-name') && /レシートを撮る/.test(await page.textContent('#b-low')) && await page.isVisible('#b-etc') && /終わる/.test(await page.textContent('#bx')), 'カメラの下に「名前で追加」「レシートを撮る」「ほかの入れ方」「終わる」');
    ok(await waitQty(page, MILK, 2), '(1) 読むだけで数量が足される');
    ok(!(await page.$('#b-form')), '(1) 確認の画面(登録フォーム)は出ない');
    const res = await page.textContent('#sa-res');
    ok(/追加しました/.test(res) && /テスト牛乳 1L/.test(res) && /いま2個/.test(res) && (await page.getAttribute('#sa-res', 'role')) === 'status', `短い成功表示(role=status): ${res}`);
    ok((await page.textContent('#sa-cnt')) === '今回追加したもの 1つ', '今回の合計');
    let it = (await L.items(page))[0];
    ok(it.lastAdd?.by === 'A' && it.lastAdd.n === 1 && !it.category === false || it.lastAdd?.by === 'A', '確認なしの追加でも lastAdd が付く');
    await page.waitForTimeout(9000); // 動画は同じバーコードを映し続けている
    ok((await qtyOf(page, MILK)) === 2, `(2) 同じバーコードを映し続けても二重に足されない (qty=${await qtyOf(page, MILK)})`);
    ok((await page.evaluate(() => window.__gum)) === 1, `(9) カメラは1件ごとに閉じない (getUserMedia ${await page.evaluate(() => window.__gum)}回)`);
    ok(!(await page.$('#b-form')), '確認の画面は出ないまま');
    await page.click('#sa-undo');
    ok(await waitQty(page, MILK, 1, 3000), '(5) 「元に戻す」で直前の1件が戻る');
    it = (await L.items(page))[0]; ok(!it.lastAdd, '戻すと lastAdd も元(なし)に戻る');
    ok(!(await page.$('#sa-cnt')) && await page.isHidden('#sa-bar'), '合計も戻る');
    await page.waitForTimeout(4500);
    ok((await qtyOf(page, MILK)) === 1, '戻したあと、映り続けていても足し直されない');
    // 切り替え・記憶
    await page.click('#bx'); await shut(page);
    await settings(page, '#scw'); await page.click('#sa-sw'); ok((await page.evaluate(() => localStorage.getItem('hs-scanauto'))) === '0', '(7) オフにすると記憶される');
    await page.click('#tabs [data-tab=stock]'); await settings(page, '#scw'); ok(!(await page.isChecked('#sa-sw')), '(7) 画面を移ってもオフのまま');
    await page.reload(); await page.waitForSelector('.it'); await settings(page, '#scw');
    ok(!(await page.isChecked('#sa-sw')), '(7) 再読み込みしてもオフのまま');
    await page.click('#sa-sw'); ok((await page.evaluate(() => localStorage.getItem('hs-scanauto'))) === '1', '(7) オンに戻せる');
    await undefOk(page, '確認なしスキャン');
    ok(!errs.length, `エラーなし ${errs}`);
    await br.close();
  }
  {
    // (6) オフのときは従来どおりフォーム → 追加 → 次へ(カメラ再開)
    br = await L.launch({ video: hold });
    const { page, errs } = await mk({ seed: [milk()], local: { 'hs-scanauto': '0' } });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await openScan(page);
    await page.waitForSelector('#b-form', { timeout: 20000 });
    ok(/登録済み/.test(await page.textContent('#dlg-h')) && !(await page.$('#b-dup .dupn')), '(6) オフ: 読むと登録フォームが出る(注意なし)');
    ok((await page.textContent('#bok')).includes('数を足す') && await page.isHidden('#b-no'), '(6) 注意が無ければ、ボタンは今のまま');
    ok((await qtyOf(page, MILK)) === 1, '(6) フォームの間は足されない');
    await page.click('#bok'); ok(await waitQty(page, MILK, 2, 3000), '(6) 追加すると数量が足される');
    await page.waitForSelector(SCAN); ok(true, '追加後はスキャン画面に戻る');
    ok((await page.textContent('#sa-cnt')) === '今回追加したもの 1つ', 'フォームから追加した分も今回の合計に入る');
    await page.waitForTimeout(5000);
    ok(!(await page.$('#b-form')), '追加直後に、映り続けている同じ番号でフォームが開き直らない');
    ok((await page.evaluate(() => window.__gum)) === 2, `オフのときはフォームを出すたびにカメラを開き直す (gum=${await page.evaluate(() => window.__gum)})`);
    ok(!errs.length, `エラーなし ${errs}`);
    await br.close();
  }
  {
    // (3) 重複の疑い(他の人が最近追加)のときだけフォーム。「追加しない」「それでも追加する」
    br = await L.launch({ video: hold });
    const { page, errs } = await mk({ seed: [milk({ qty: 2, lastAdd: la(2) })], local: {} });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await openScan(page);
    await page.waitForSelector('#b-form', { timeout: 20000 });
    const nt = await note(page, '#b-dup');
    ok(/2日前にBさんが追加しています\(\+1・いま2個\)。重複していませんか\?/.test(nt) && !!(await page.$('#b-dup .dupn.strong')), `(3) 他の人の追加のときだけフォーム+強調の注意: ${nt}`);
    const ord = await page.evaluate(() => { const n = document.querySelector('#b-n').getBoundingClientRect().bottom, d = document.querySelector('#b-dup').getBoundingClientRect(), q = document.querySelector('#b-q').getBoundingClientRect().top; return d.top >= n - 1 && d.bottom <= q + 1; });
    ok(ord, '注意の枠は、品名のすぐ下・数量の上');
    ok((await page.textContent('#bok')).trim() === 'それでも追加する' && await page.isVisible('#b-no') && /追加しない\(重複でした\)/.test(await page.textContent('#b-no')), '主ボタン「それでも追加する」・副ボタン「追加しない(重複でした)」');
    const bn = await (await page.$('#b-no')).boundingBox(); ok(bn.height >= 44, '副ボタンも44px以上');
    ok(!(await page.getAttribute('#bok', 'disabled')), 'ボタンは有効');
    await page.click('#b-no');
    await page.waitForSelector(SCAN);
    ok((await qtyOf(page, MILK)) === 2, '「追加しない」は何も保存しない');
    ok(!(await page.$('#sa-cnt')) && await page.isHidden('#sa-bar'), '追加しなかった分は合計に入らない');
    await page.waitForTimeout(5000); ok(!(await page.$('#b-form')) && (await qtyOf(page, MILK)) === 2, '追加しない後、映り続けていても再び聞かれない');
    ok(!errs.length, `エラーなし ${errs}`);
    await br.close();
  }
  {
    br = await L.launch({ video: hold });
    const { page } = await mk({ seed: [milk({ qty: 2, lastAdd: la(2) })], local: {} });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await openScan(page); await page.waitForSelector('#b-form', { timeout: 20000 });
    await page.click('#bok');
    ok(await waitQty(page, MILK, 3, 3000), '「それでも追加する」で足される');
    const it = (await L.items(page))[0]; ok(it.lastAdd.by === 'A' && it.lastAdd.u === 'u-a', 'lastAdd は追加した A さんに更新');
    await page.waitForSelector(SCAN); ok(/今回追加したもの 1つ/.test(await page.textContent('#sa-cnt')), '今回の合計に入る');
    await br.close();
  }
  {
    // (3b) 自分が追加した品は聞かない / 「重複の疑いのときだけ」をオフにすると他人の追加でも聞かない / 古い版の品は聞かない
    br = await L.launch({ video: hold });
    const { page } = await mk({ seed: [milk({ qty: 2, lastAdd: la(1, 'A', 'u-a') })], local: {} });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await openScan(page);
    ok(await waitQty(page, MILK, 3), '(3) 自分の追加(確認なしの流れ)は、聞かずに足す');
    ok(!(await page.$('#b-form')), '(3) フォームは出ない');
    await br.close();
    br = await L.launch({ video: hold });
    const p2 = await mk({ seed: [milk({ qty: 2, lastAdd: la(2) })], local: { 'hs-scandup': '0' } });
    await p2.page.goto(base); await p2.page.waitForSelector('#addnav'); await asUser(p2.page, U.a);
    await settings(p2.page, '#scw'); ok(!(await p2.page.isChecked('#sa-dup')), '「追加する前に確認する」はオフに記憶される');
    await openScan(p2.page);
    ok(await waitQty(p2.page, MILK, 3), '「重複の疑い」をオフにすると、他の人の追加でも聞かずに足す');
    await br.close();
    br = await L.launch({ video: hold });
    const p3 = await mk({ seed: [milk({ qty: 2, updatedBy: 'B', updatedAt: NOW - DAY })], local: {} });
    await p3.page.goto(base); await p3.page.waitForSelector('#addnav'); await asUser(p3.page, U.a);
    await openScan(p3.page);
    ok(await waitQty(p3.page, MILK, 3), '古い版の品(lastAdd なし)は、確認なしの流れでは聞かずに足す');
    await br.close();
  }
  {
    // (8) 追加先バー(場所の固定)が新規品に効く / 名前が見つかった新しい番号は自動登録
    br = await L.launch({ video: both });
    const { page, errs } = await mk({ names: { [B]: 'テスト歯みがき粉' }, local: {} });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await page.click('#addnav'); await page.click('#b-etc'); await page.click('#ctxd > summary');
    await page.click('.acb [data-ac="loc"]'); await page.click('#acs .chip[data-v="洗面所"]');
    await page.click('.acb [data-ac="sticky"]');
    ok(await page.evaluate(() => !!localStorage.getItem('hs-addctx')), '「次からも同じ」で場所を覚える');
    await openScan(page);
    ok(await waitQty(page, 'テスト歯みがき粉', 1), '(1) 初めての番号で名前が見つかれば、その場で登録');
    ok(!(await page.$('#b-form')), '確認の画面は出ない');
    const it = (await L.items(page)).find((i) => i.name === 'テスト歯みがき粉');
    ok(it.location === '洗面所' && it.barcode === B && it.source === 'barcode' && it.lastAdd?.by === 'A' && !!it.category, `(8) 固定した場所・番号・出どころ・lastAdd・自動の分類: ${JSON.stringify({ l: it.location, c: it.category, b: it.barcode })}`);
    ok(/テスト歯みがき粉/.test(await page.textContent('#sa-res')) && /洗面所に入れました。いま1個/.test(await page.textContent('#sa-res')), '成功表示: 場所つき');
    ok(/洗面所/.test(await page.textContent('#ctxl')) && await page.isVisible('#ctxl'), '入れる場所がスキャン画面に出たまま');
    await page.waitForTimeout(SLOW);
    await page.click('#sa-undo'); await page.waitForTimeout(300);
    ok(!(await L.items(page)).some((i) => i.name === 'テスト歯みがき粉'), '(5) 新しく登録した品も「元に戻す」で消える');
    await undefOk(page, '自動登録');
    ok(!errs.length, `エラーなし ${errs}`);
    await br.close();
  }
  {
    // (4) 名前が見つからない番号はフォームが出る
    br = await L.launch({ video: unk });
    const { page, errs } = await mk({ local: {} });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await openScan(page);
    await page.waitForSelector('#b-form', { timeout: 25000 });
    ok(/はじめての品/.test(await page.textContent('#dlg-h')) && (await page.inputValue('#b-n')) === '', '(4) 名前が見つからない番号は、確認のフォーム(名前は空)');
    await page.waitForFunction(() => /見つかりません|登録がありません|入力/.test(document.querySelector('#b-note')?.textContent || ''), null, { timeout: 8000 }).catch(() => {});
    ok(/見つかりません|登録がありません|入力/.test(await page.textContent('#b-note')), `見つからなかった案内が出る: ${await page.textContent('#b-note')}`);
    ok((await L.items(page)).length === 0, '何も登録されていない');
    await page.fill('#b-n', 'テスト洗剤'); await page.click('#bok'); await page.waitForSelector(SCAN);
    ok(await waitQty(page, 'テスト洗剤', 1, 3000), 'フォームで名前を入れれば登録できる');
    ok(!errs.length, `エラーなし ${errs}`);
    await br.close();
  }
  {
    // 複数の番号を続けて: 既存品 +2(「もう1つ」)・新規 +2・カメラは1回だけ・元に戻すは1操作ずつ
    br = await L.launch({ video: multi });
    const { page, errs } = await mk({ seed: [milk()], names: { [B]: 'テスト歯みがき粉' }, local: {} });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await openScan(page);
    ok(await waitQty(page, MILK, 2, 25000), '(1) 1個目(登録済み)'); await page.click('#sa-more');
    ok(await waitQty(page, MILK, 3, 3000), '「もう1つ」で同じ品をもう1個足せる');
    ok(await waitQty(page, 'テスト歯みがき粉', 1, 25000), '(1) 2個目(新規)'); await page.click('#sa-more');
    ok(await waitQty(page, 'テスト歯みがき粉', 2, 3000), '(1) 新規の品も「もう1つ」で2個');
    ok((await page.evaluate(() => window.__gum)) === 1 && !(await page.$('#b-form')), `(9) 続けて2つ読んでもカメラは開いたまま・フォームなし (gum=${await page.evaluate(() => window.__gum)})`);
    ok((await page.textContent('#sa-cnt')) === '今回追加したもの 2つ', '今回は2品(「もう1つ」は品の数に入れない)');
    await page.waitForTimeout(SLOW); await page.click('#sa-undo'); ok(await waitQty(page, 'テスト歯みがき粉', 1, 3000) && (await qtyOf(page, MILK)) === 3, '(5) 戻るのは直前の1操作だけ');
    await page.click('#sa-undo'); await page.waitForTimeout(300);
    const its = await L.items(page);
    ok(!its.some((i) => i.name === 'テスト歯みがき粉') && its.find((i) => i.name === MILK).qty === 3, '(5) 続けて戻すと新規の品は消える(前の品はそのまま)');
    ok((await page.textContent('#sa-cnt')) === '今回追加したもの 1つ', '戻した後は合計が減る');
    await undefOk(page, '連続');
    ok(!errs.length, `エラーなし ${errs}`);
    await br.close();
  }
  {
    // 番号の手入力(カメラに頼らない)・オン/オフを読み取り中に切り替え
    br = await L.launch();
    const { page } = await mk({ seed: [milk()] });
    await page.goto(base); await page.waitForSelector('#addnav'); await asUser(page, U.a);
    await openScan(page);
    await typeNo(page, A); await page.click('#bg');
    ok(await waitQty(page, MILK, 2, 5000) && !(await page.$('#b-form')), '番号の手入力でも、確認なしで足される');
    ok((await page.inputValue('#bn')) === '', '入力欄は空に戻る(続けて入れられる)');
    await page.fill('#bn', '123'); await page.click('#bg');
    ok(/正しくありません/.test(await page.textContent('#bs')), '不正な番号は案内');
    await page.click('#bx'); await shut(page); await settings(page, '#scw'); await page.click('#sa-sw'); await openScan(page); await typeNo(page, A); await page.press('#bn', 'Enter');
    await page.waitForSelector('#b-form', { timeout: 5000 });
    ok(true, 'オフへ切り替えると、次からフォームが出る');
    await br.close();
  }
  return T.done();
}
(async () => {
  const s = await L.serve();
  let code = 1;
  try { code = await main(s.base); } catch (e) { console.error(e); } finally { s.stop(); }
  process.exit(code);
})();
