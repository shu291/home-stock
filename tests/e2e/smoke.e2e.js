// 主要な既存フローの煙テスト(お試しモード・カメラなし)。  node tests/e2e/smoke.e2e.js  (README 参照)
const L = require('./lib.js');
const T = L.suite('smoke'), ok = T.ok;
const shut = (p) => p.waitForFunction(() => !document.getElementById('dlg').open);
const list = (page) => page.$$eval('#early:not([hidden]) .it .nm, #lst > section .it .nm, #lst > .it .nm', (a) => a.map((e) => e.textContent)); // いま家にある品(または検索結果)
const shop = (page) => page.$$eval('#wlist .li:not(.done) .nm', (a) => a.map((e) => e.firstChild.textContent));
const one = async (page, id) => (await L.items(page)).find((i) => i.id === id);
const named = async (page, name) => (await L.items(page)).find((i) => i.name === name);
const go = (page, t) => page.click(`#tabs [data-tab=${t}]`);
const settings = async (page) => { await go(page, 'stock'); await page.click('[data-go=family]'); };
const nameAdd = async (page) => { await page.click('#addnav'); await page.click('#b-name'); await page.waitForSelector('#f-n'); };
const other = async (page) => { await page.click('#addnav'); await page.click('#b-etc'); await page.waitForSelector('#pst'); };
const sheet = async (page, id, more) => { await page.click(`#view .it[data-id="${id}"] [data-edit]`); await page.waitForSelector('#s-lv'); if (more) await page.click('#s-more > summary'); };
const typeNo = async (page, n) => { if (!(await page.isVisible('#bn'))) await page.click('#b-man > summary'); await page.fill('#bn', n); await page.click('#bg'); };
const SLOW = 650; // 「元に戻す」は、続けて2回触ったときの誤操作を防ぐため、押してから0.5秒は効かない

async function main(base) {
  const br = await L.launch();
  const today = new Date(), iso = (n) => { const d = new Date(today.getFullYear(), today.getMonth(), today.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
  const seed = [
    L.item({ name: 'ミルクティー', qty: 3, cnt: false, category: '飲み物', location: 'キッチン', future: { keep: 1 } }),
    L.item({ name: '食パン', qty: 1, category: '食品', location: 'キッチン', expiry: iso(2) }),
    L.item({ name: 'シャンプー', qty: 2, category: '美容・ケア', location: '洗面所', minQty: 1 }),
    L.item({ name: 'ハム', qty: 1, category: '食品', location: '冷蔵庫', expiry: iso(1), expirySrc: '予測', expiryLevel: 'mid' }),
  ];
  const { page, errs, bad } = await L.newPage(br, { base, seed });
  await page.goto(base); await page.waitForSelector('.it');
  ok((await page.title()) === 'うちの在庫', '1 タイトル');
  const nav = await page.$$eval('#tabs button', (a) => a.map((e) => e.innerText.replace(/\s+/g, ' ').trim()));
  ok(nav.length === 3 && nav[0] === '家にあるもの' && nav[1] === 'バーコードで追加' && /^買い物/.test(nav[2]) && !!(await page.$('.top [data-go=family]')), `2 下のメニューは3つ・右上に設定 ${nav}`);
  ok((await list(page)).length === 4, `3 家にあるものに4品 ${await list(page)}`);
  const btns = await page.$$eval('#view .it', (a) => a.map((r) => r.querySelectorAll('.b').length));
  ok(btns.every((n) => n === 1), `3b 1行のボタンは1つだけ ${btns}`);
  const early = await page.$$eval('#early .it .nm', (a) => a.map((e) => e.textContent));
  ok(early.join() === '食パン' && /あと2日/.test(await page.textContent('#early')), `3c 「早めに使うもの」は表示のある期限だけ(予測のハムは出ない) ${early}`);
  ok((await page.getAttribute('#locs [data-l=""]', 'aria-pressed')) === 'true', '3d 起動時は「すべて」');
  // 名前で追加
  await nameAdd(page);
  ok(await page.evaluate(() => document.activeElement.id === 'f-n'), '4a 名前で追加は、名前欄にカーソルがある');
  await page.fill('#f-n', 'テスト洗濯洗剤'); await page.click('#ok'); await page.waitForSelector('#sar:not([hidden])');
  ok(await page.evaluate(() => document.getElementById('dlg').open && document.getElementById('f-n').value === ''), '4b 追加しても閉じない(続けて入れられる)');
  await page.click('#sa-more'); await page.waitForTimeout(100);
  let it = await named(page, 'テスト洗濯洗剤');
  ok(it.qty === 2 && !!it.category && !!it.location, `5 自動の分類・置き場所が入る・「もう1つ」で2個 ${it.category}/${it.location}`);
  await page.fill('#f-n', 'テスト洗濯洗剤'); await page.waitForTimeout(100);
  ok(/登録済みです/.test(await page.textContent('#f-dup')) && /数が増えます/.test(await page.textContent('#f-dup')), '6 同名は「登録済みです」の案内・数が増える');
  await page.click('#ok'); await page.waitForTimeout(150);
  ok((await named(page, 'テスト洗濯洗剤')).qty === 3, '7 同名の追加は数量が足される');
  await page.fill('#f-n', 'つづけて1'); await page.press('#f-n', 'Enter'); await page.waitForTimeout(150); await page.fill('#f-n', 'つづけて2'); await page.press('#f-n', 'Enter'); await page.waitForTimeout(150);
  ok(!!(await named(page, 'つづけて1')) && !!(await named(page, 'つづけて2')) && /3つ/.test(await page.textContent('#sa-cnt')), '8 続けて追加・今回の数');
  await page.waitForTimeout(SLOW); await page.click('#sa-undo'); await page.waitForTimeout(100);
  ok(!(await named(page, 'つづけて2')) && !!(await named(page, 'つづけて1')), '8b 「元に戻す」で直前の1件だけ消える');
  await page.fill('#f-n', 'つづけて2'); await page.press('#f-n', 'Enter'); await page.waitForTimeout(150);
  await page.click('#n-list .chip[data-id="i-食パン"]'); await page.waitForTimeout(150);
  ok((await one(page, 'i-食パン')).qty === 2, '8c いつもの品は1回押すだけで入る');
  await page.waitForTimeout(SLOW); await page.click('#sa-undo'); await page.waitForTimeout(100); ok((await one(page, 'i-食パン')).qty === 1, '8d その取り消し');
  await page.click('#cx'); await shut(page);
  ok((await list(page)).includes('テスト洗濯洗剤') && (await list(page)).includes('つづけて1') && (await list(page)).includes('つづけて2'), '8e 一覧に出る');
  // 一覧のボタン: 数える品は「使った」、数えない品は「なくなった」。その場に残って元に戻せる
  const sid = 'i-シャンプー', mid = 'i-ミルクティー', row = (id) => `#view .it[data-id="${id}"]`;
  ok((await page.textContent(`${row(sid)} [data-use]`)) === '使った' && (await page.textContent(`${row(sid)} .num`)) === '2' && (await page.textContent(`${row(mid)} [data-use]`)) === 'なくなった' && !(await page.$(`${row(mid)} .num`)), '9a 数える品は数と「使った」、数えない品は「なくなった」');
  await page.click(`${row(sid)} [data-use]`); ok((await one(page, sid)).qty === 1 && /少ない/.test(await page.textContent(row(sid))), '9 「使った」で1つ減る・少ないと出る');
  await page.waitForTimeout(SLOW); await page.click(`${row(sid)} [data-undo]`); await page.waitForTimeout(100); ok((await one(page, sid)).qty === 2, '10 元に戻る');
  const before = await list(page);
  await page.click(`${row(mid)} [data-use]`); await page.waitForTimeout(100);
  ok((await one(page, mid)).qty === 0 && (await list(page)).join() === before.join() && /買い物に追加/.test(await page.textContent(row(mid))), '11 「なくなった」は1回で無しになり、その場に残る');
  ok((await one(page, mid)).future?.keep === 1, '11b 知らない項目は残る');
  await page.click(`${row(mid)} [data-undo]`); ok((await one(page, mid)).qty === 0, '11c 続けて2回触っても、元に戻らない');
  await page.waitForTimeout(SLOW); await page.click(`${row(mid)} [data-undo]`); await page.waitForTimeout(100); ok((await one(page, mid)).qty === 3, '12 元に戻すと3個に戻る');
  // 品のシート: 数の直接入力・3択
  await sheet(page, mid, true); ok(await page.isHidden('#f-q'), '13 数をかぞえない品には「いまの数」を出さない'); await page.click('#s-cnt'); ok(await page.isVisible('#f-q') && (await one(page, mid)).cnt === true, '13 「数をかぞえる」を1回押すと、数の欄が出る'); await page.fill('#f-q', '7'); await page.press('#f-q', 'Enter'); await page.waitForTimeout(100); ok((await one(page, mid)).qty === 7, '13 くわしくで数を直接入力');
  await page.click('#f-qm'); await page.click('#f-qp'); await page.click('#f-qp'); await page.waitForTimeout(100); ok((await one(page, mid)).qty === 8, '13a −/＋');
  await page.click('#s-cnt'); await page.click('[data-lv=low]'); await page.waitForTimeout(100); it = await one(page, mid);
  ok(it.qty === 1 && it.lv.s === 'low' && it.lv.q === 1 && (await page.isChecked('#s-want')), `13b 「少ない」は1個にして買い物に出る ${JSON.stringify(it.lv)}`);
  const la0 = JSON.stringify(it.lastAdd); await page.click('[data-lv=none]'); await page.waitForTimeout(100); ok((await one(page, mid)).qty === 0, '13c 「ない」');
  await page.click('[data-lv=ok]'); await page.waitForTimeout(100); it = await one(page, mid);
  ok(it.qty === 1 && JSON.stringify(it.lastAdd) === la0 && !(await page.isChecked('#s-want')), '13d 「ある」は1個。買ったことにはしない');
  for (const n of [0, 1, 8]) { await page.click('#s-undo'); await page.waitForTimeout(100); ok((await one(page, mid)).qty === n, `13e シートの「元に戻す」は、1操作ずつ戻る(${n})`); }
  await page.click('#s-cnt'); await page.waitForTimeout(100); ok((await one(page, mid)).cnt === true && (await page.textContent(`${row(mid)} [data-use]`)) === '使った', '13f 数をかぞえるにすると、ボタンが「使った」になる'); await page.click('#s-cnt');
  await page.selectOption('#f-l', '冷蔵庫'); await page.waitForTimeout(100); ok((await one(page, mid)).location === '冷蔵庫', '13g 置き場所を変える');
  await page.click('#s-nm'); await page.fill('#f-n', 'ミルクティー改'); await page.click('#cx'); await shut(page); await page.waitForTimeout(100); ok((await one(page, mid)).name === 'ミルクティー改', '13h 名前を直して閉じるだけで保存される');
  await sheet(page, mid, true); await page.click('#s-nm'); await page.fill('#f-n', 'ミルクティー'); await page.press('#f-n', 'Enter'); ok((await page.textContent('#s-nm')).includes('ミルクティー') && !(await page.textContent('#s-nm')).includes('改'), '13h2 見出しを押して、その場で名前を直せる'); await page.click('#s-cnt'); await page.fill('#f-q', '3'); await page.keyboard.press('Escape'); await shut(page); await page.waitForTimeout(100); ok((await one(page, mid)).qty === 3, '13i Escで閉じても、入力した数は保存される');
  await page.click(`${row(mid)} [data-num]`); ok(await page.evaluate(() => document.activeElement.id === 'f-q'), '13i2 一覧の数字を押すと、シートの数の欄へ行く'); await page.click('#s-cnt'); await page.click('#cx'); await shut(page);
  await sheet(page, 'i-ハム'); ok(/予測/.test(await page.textContent('#s-exp')) && /箱に書いてある期限/.test(await page.textContent('#s-exp')), '13j シートでは予測と分かる');
  await page.click('#s-expb'); await page.fill('#x-e', iso(3)); await page.click('#exi [data-ok]'); await page.waitForTimeout(150); it = await one(page, 'i-ハム');
  ok(it.expiry === iso(3) && it.expirySrc === '手入力' && !it.expiryLevel && (await page.$$('#early .it')).length === 2, '13k 期限を手で入れると「早めに使うもの」に出る'); await page.click('#cx'); await shut(page);
  // 検索
  await page.fill('#q', 'みるく');
  ok((await list(page)).join() === 'ミルクティー', `14 ひらがなで検索 → カタカナの品 ${await list(page)}`);
  await page.fill('#q', 'ｼｬﾝﾌﾟｰ'); ok((await list(page)).join() === 'シャンプー', '15 半角カナでも検索');
  await page.fill('#q', 'しやんぷ'); ok((await list(page)).join() === 'シャンプー', '15b 長音・小書き文字が違っても見つかる');
  await page.fill('#q', 'シャンブー'); ok(/は家にありません/.test(await page.textContent('#lst')) && /もしかして/.test(await page.textContent('#lst')) && (await list(page)).join() === 'シャンプー', '15c 1文字違いは「もしかして」');
  await page.fill('#q', 'ありません'); ok((await list(page)).length === 0 && /「ありません」は家にありません/.test(await page.textContent('#lst')), '16 該当なしは「ない」と出る');
  await page.click('#qx'); ok((await list(page)).length >= 4, '17 検索を消すと全部戻る');
  // 場所の絞り込み・いま無いもの
  await page.click('#locs [data-l="洗面所"]'); const inLoc = await page.$$eval('#lst .it .nm', (a) => a.map((e) => e.textContent)); ok(inLoc.includes('シャンプー') && !inLoc.includes('食パン'), '18 場所で絞り込める');
  await page.reload(); await page.waitForSelector('.it'); ok((await page.getAttribute('#locs [data-l=""]', 'aria-pressed')) === 'true' && (await list(page)).includes('食パン'), '18b 開き直すと「すべて」に戻る');
  await page.click(`${row(mid)} [data-use]`); await go(page, 'shop'); await go(page, 'stock');
  ok(!(await list(page)).includes('ミルクティー') && /いま無いもの 1品/.test(await page.textContent('#out summary')), '18c 画面を移ると「いま無いもの」に畳まれる');
  await page.click('#out summary'); await sheet(page, mid); await page.click('[data-lv=ok]'); await page.click('#cx'); await shut(page); ok((await list(page)).includes('ミルクティー'), '18d いま無いものから「ある」に戻せる');
  // 間取り: ひな形 → 部屋をタップ
  await settings(page); await page.click('[data-go=plan]'); await page.click('.fpk [data-t="1K"]'); await page.waitForSelector('.fpr');
  ok((await page.$$('.fpr')).length >= 4, '19 間取りのひな形を入れると部屋が並ぶ');
  await page.click('.fpr >> text=洗面所'); await page.waitForSelector('.fpbk');
  ok((await page.textContent('#fp')).includes('シャンプー') && /この部屋の品/.test(await page.textContent('#fp')), '20 部屋をタップするとこの部屋の品が出る');
  await page.click('.fpri .it[data-id="i-シャンプー"] [data-use]'); await page.waitForTimeout(SLOW); ok((await one(page, sid)).qty === 1, '20b 間取りの中でも「使った」');
  await page.click('.fpri .it[data-id="i-シャンプー"] [data-undo]'); await page.waitForTimeout(100); ok((await one(page, sid)).qty === 2, '20c 間取りの中でも元に戻せる');
  await page.click('[data-a=addroom]'); await page.fill('#f-n', '部屋の品'); await page.click('#ok'); await page.waitForTimeout(200); await page.click('#cx'); await shut(page);
  ok((await named(page, '部屋の品')).location === '洗面所', '20d 間取りからの追加は、その場所に入る');
  // バーコード: 毎回たしかめる設定(これまでの流れ)
  await settings(page); await page.click('#scw > summary'); ok(await page.isChecked('#sa-sw'), '21 既定は「読んだら、すぐ追加」'); await page.click('#sa-sw');
  await page.click('#addnav'); await page.waitForSelector('#bx');
  await typeNo(page, '4901234567894'); await page.waitForSelector('#b-form');
  ok(/はじめての品/.test(await page.textContent('#dlg-h')), '22 番号入力 → 登録フォーム');
  await page.fill('#b-n', 'テスト歯みがき粉'); await page.click('#bok'); await page.waitForSelector('#b-man');
  it = await named(page, 'テスト歯みがき粉');
  ok(it && it.barcode === '4901234567894' && it.source === 'barcode', '23 バーコードの品が登録される');
  await typeNo(page, '4901234567894'); await page.waitForSelector('#b-form');
  ok(/登録済み/.test(await page.textContent('#dlg-h')) && (await page.inputValue('#b-n')) === 'テスト歯みがき粉', '24 登録済みの番号は名前が入って出る');
  await page.click('#bok'); await page.waitForSelector('#b-man'); await page.click('#bx'); await shut(page);
  ok((await named(page, 'テスト歯みがき粉')).qty === 2, '25 登録済みの番号は数量が足される');
  // 貼り付けの取り込み
  await other(page); await page.click('#pst > summary'); await page.fill('#tx', 'スーパー テスト\n2024年10月26日(土)\n牛乳 1L  198\nシャンプー 398\n合計 596'); await page.click('#tb');
  await page.waitForSelector('#ok'); ok(/2件を登録/.test(await page.textContent('#ok')), '26 貼り付け → 確認(2件)');
  await page.click('#ok'); await shut(page);
  ok(!!(await named(page, '牛乳 1L')) && (await named(page, 'シャンプー')).qty === 3, '27 登録(新規・既存に足す)');
  ok(!!(await page.$('#rc,#lst')), '27b 登録後は家にあるものへ');
  // 買い物
  await go(page, 'shop'); ok(/買うもの/.test(await page.textContent('#view')), '28 買い物');
  await go(page, 'stock'); await page.click(`${row(mid)} [data-use]`);
  ok(/買い物に入れました/.test(await page.textContent('#live')), '28a 無くなったら、買い物に入れたと知らせる(読み上げ)');
  await go(page, 'shop'); ok((await shop(page)).includes('ミルクティー') && /家にない/.test(await page.textContent(`.li[data-id="${mid}"]`)), '28b ラインの無い品も0個で買い物に出る');
  await page.click('[data-mode]'); await page.click(`.li[data-id="${mid}"] [data-off]`); await page.waitForTimeout(200); ok(!(await shop(page)).includes('ミルクティー') && !(await one(page, mid)).noBuy, '28c 「今回だけ外す」で外れる(「もう買わない」は付かない)');
  await page.click('#toast button'); await page.waitForTimeout(200); ok((await shop(page)).includes('ミルクティー'), '28d 元に戻す');
  await page.click(`.li[data-id="${mid}"] [data-stop]`); await page.waitForTimeout(200); ok(!(await shop(page)).includes('ミルクティー') && !!(await one(page, mid)).noBuy, '28d2 「もう買わない」で外れる'); await page.click('#toast button'); await page.waitForTimeout(200); ok((await shop(page)).includes('ミルクティー') && !(await one(page, mid)).noBuy, '28d3 元に戻す'); await page.click('[data-mode]');
  await page.fill('#wn', 'テストラップ'); await page.press('#wn', 'Enter'); await page.waitForTimeout(200);
  ok((await shop(page)).includes('テストラップ'), '28e 家に無い物を書き足せる');
  const wid = (await named(page, 'テストラップ')).id, n0 = +(await page.textContent('#shopn'));
  await page.click(`.li[data-id="${wid}"]`, { position: { x: 200, y: 30 } }); await page.waitForTimeout(300);
  const wr = await one(page, wid);
  ok(wr.qty === 1 && !wr.want && wr.lastAdd.via === 'buy' && +(await page.textContent('#shopn')) === n0 - 1, '28f 行を押すと買ったになり、家に足され、残りが1つ減る');
  await go(page, 'stock'); await go(page, 'shop'); ok(!!(await page.$(`.li.done[data-id="${wid}"] [data-undo]`)), '28h 画面を移って戻っても、買った行と「元に戻す」が残る');
  await page.reload(); await page.waitForSelector('.it'); await go(page, 'shop'); ok(!!(await page.$(`.li.done[data-id="${wid}"]`)), '28i 開き直しても残る');
  await page.click(`.li[data-id="${wid}"] [data-undo]`); await page.waitForTimeout(200); ok((await one(page, wid)).qty === 0 && (await shop(page)).includes('テストラップ') && !(await one(page, wid)).lastAdd, '28j 元に戻すと、買うものに戻る');
  await page.fill('#wn', 'テスト消すメモ'); await page.press('#wn', 'Enter'); await page.waitForTimeout(200);
  await page.click('[data-mode]'); await page.click('[aria-label="テスト消すメモを今回だけ外す"]'); await page.waitForTimeout(200); await page.click('[data-mode]');
  ok(!(await named(page, 'テスト消すメモ')), '28g 書いただけの品は、外すと在庫にも残らない');
  await page.fill('#wn', '入力中'); await page.click(`.li[data-id="${wid}"]`); await page.waitForTimeout(200); ok((await page.inputValue('#wn')) === '入力中', '28k 描き直しても、書きかけの文字は消えない'); await page.fill('#wn', '');
  // 設定・整理・最近消した品
  await settings(page); const ft = await page.textContent('#view');
  ok(/データの書き出し/.test(ft) && /二重に入れたときの注意/.test(ft) && /v40/.test(ft), '30 設定(書き出し・二重の注意・版 v40)');
  ok(!/config\.js|Firebase|README|おまかせ|追加先|買い足しライン|統計/.test(ft), '30x 開発者向けの文・むずかしい言葉を出さない');
  await page.click('[data-go=ai]'); await page.waitForTimeout(200); ok(/期限を入れていない品/.test(await page.textContent('#view')) && !/統計|推定/.test(await page.textContent('#view')), '29 整理する');
  await go(page, 'stock'); await sheet(page, 'i-食パン', true); await page.click('#del'); await shut(page); await page.waitForTimeout(200); ok(!(await one(page, 'i-食パン')), '29a 消せる');
  await page.reload(); await page.waitForSelector('.it'); await settings(page); await page.click('.li[data-go=trash]'); await page.click('.li[data-id="i-食パン"] button'); await page.waitForTimeout(200);
  it = await one(page, 'i-食パン'); ok(it?.qty === 1 && it.expiry === iso(2) && !(await page.$('.li[data-id="i-食パン"]')), '29b 開き直したあとでも「最近消した品」から戻せる');
  // 期限: 使い切った品を「買った」→ 古い期限は残らない。購入日は今日(端末の日付)
  await page.evaluate((old) => { const a = JSON.parse(localStorage.getItem('hs-items')); a.push({ id: 'i-old', name: '古い納豆', qty: 0, minQty: 1, category: '食品', location: '冷蔵庫', expiry: old }); localStorage.setItem('hs-items', JSON.stringify(a)); localStorage.setItem('hs-autoexp', '0'); }, iso(-5));
  await page.reload(); await page.waitForSelector('.it'); await go(page, 'shop');
  await page.click('.li[data-id="i-old"]'); await page.waitForTimeout(300);
  const nt = await one(page, 'i-old');
  ok(nt.qty === 1 && !nt.expiry && nt.boughtAt === iso(0), `30a 「買った」で古い期限が消え、購入日は今日 ${nt.expiry}/${nt.boughtAt}`);
  ok(nt.lastAdd?.via === 'buy', '30b 「買った」の印が残る');
  await page.evaluate(() => localStorage.setItem('hs-test', '1')); await page.reload(); await page.waitForSelector('.it');
  await page.evaluate(() => window.__hsAsUser({ uid: 'local', name: 'この端末' }));
  await nameAdd(page); await page.fill('#f-n', '古い納豆'); await page.waitForTimeout(100);
  ok(/「買った」で足しています/.test(await page.textContent('#f-dup')) && /それでも追加する/.test(await page.textContent('#ok')), '30c 自分が「買った」直後の追加は注意する');
  await page.click('#cx'); await shut(page);
  await other(page); await page.click('#pst > summary'); await page.fill('#tx', '入力中の文章');
  await nameAdd(page); await page.fill('#f-n', '描き直し用'); await page.click('#ok'); await page.waitForTimeout(200); await page.click('#cx'); await shut(page);
  ok((await page.inputValue('#tx')) === '入力中の文章' && await page.isVisible('#tx'), '30d 更新で描き直しても、貼り付け中の文章は残る');
  await page.evaluate((old) => { const a = JSON.parse(localStorage.getItem('hs-items')); a.push({ id: 'i-exp', name: '期限切れの豆腐', qty: 1, location: '冷蔵庫', expiry: old }); localStorage.setItem('hs-items', JSON.stringify(a)); }, iso(-3));
  await page.reload(); await page.waitForSelector(row('i-exp'));
  await page.click(`${row('i-exp')} [data-use]`); await page.waitForTimeout(SLOW); await page.click(`${row('i-exp')} [data-undo]`); await page.waitForTimeout(200);
  ok((await one(page, 'i-exp')).expiry === iso(-3), '30e 押し間違いを戻しても期限は残る');
  await sheet(page, 'i-exp', true); await page.click('#f-nb'); await page.click('#cx'); await shut(page);
  ok(!!(await one(page, 'i-exp')).noBuy, '30f 「もう買わない」が保存される');
  await page.click(`${row('i-exp')} [data-use]`); await go(page, 'shop'); ok(!(await shop(page)).includes('期限切れの豆腐'), '30g もう買わない品は、無くなっても買い物に出ない');
  const undef = await page.evaluate(() => window.__undef); ok(!undef.length, `30h 保存データに undefined が入らない ${undef}`);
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
