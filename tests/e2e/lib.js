// e2e 検査の共通部品(Playwright。require('playwright') を使う。再インストールはしない)
//  BASE=http://localhost:PORT/index.html を渡すとそのサーバーを使う。渡さなければ、作業コピーを作って python3 -m http.server で配信する
const { chromium } = require('playwright');
const { execFileSync, spawn } = require('child_process');
const fs = require('fs'), os = require('os'), path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const CFG = 'export const firebaseConfig = { apiKey: "", authDomain: "", projectId: "", appId: "" }; export const googleClientId = ""; export const yahooRelayUrl = ""; export const rakutenApi = { applicationId: "", accessKey: "" };\n';
const ZX_URL = 'https://cdn.jsdelivr.net/npm/@zxing/library@0.21.3/umd/index.min.js';

// 作業コピー(追跡中+未追跡の、無視されないファイル)を作り、js/config.js をお試しモード用に差し替えて配信する
async function serve() {
  if (process.env.BASE) return { base: process.env.BASE, dir: null, stop() {} };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hs-e2e-'));
  const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard'], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
  for (const f of files) { if (!fs.existsSync(path.join(ROOT, f))) continue; const to = path.join(dir, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(path.join(ROOT, f), to); }
  fs.writeFileSync(path.join(dir, 'js/config.js'), CFG);
  const port = 8800 + Math.floor(Math.random() * 900);
  const p = spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], { cwd: dir, stdio: 'ignore' }); // PID を持って、終わりに kill する(pkill -f は使わない)
  for (let i = 0; i < 50; i++) { try { execFileSync('curl', ['-s', '-o', '/dev/null', `http://127.0.0.1:${port}/index.html`]); break; } catch { await new Promise((r) => setTimeout(r, 100)); } }
  return { base: `http://127.0.0.1:${port}/index.html`, dir, stop() { try { p.kill(); } catch {} } };
}

// ZXing(CDN)は、通信なしでも動くように一度だけ取って使い回す
let zx;
function zxingJs() {
  if (zx) return zx;
  const f = path.join(os.tmpdir(), 'hs-e2e-zxing.js');
  if (!fs.existsSync(f) || fs.statSync(f).size < 1e5) execFileSync('curl', ['-sSf', '-m', '60', '-o', f, ZX_URL]);
  return (zx = fs.readFileSync(f, 'utf8'));
}

// 偽カメラの動画を作る(mkbarcode.py)。spec 例 "blank:1,4901234567894:5,blank:2"
function makeVideo(spec, name = 'v') {
  const out = path.join(os.tmpdir(), `hs-e2e-${name}-${process.pid}.y4m`);
  execFileSync('python3', [path.join(__dirname, 'mkbarcode.py'), 'video', out, spec]);
  return out;
}

async function launch({ video } = {}) {
  const args = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'];
  if (video) args.push(`--use-file-for-fake-video-capture=${video}`);
  return chromium.launch({ args });
}

// 商品名の検索(外部サービス)は通信させず、決まった答えを返す。names: { 番号: '名前' }。それ以外は「見つからない」
const OFF = /openfoodfacts|openbeautyfacts|openproductsfacts|openpetfoodfacts/;
async function newPage(browser, { names = {}, seed = null, local = {}, size = { width: 390, height: 844 }, scheme = 'light', base } = {}) {
  const ctx = await browser.newContext({ viewport: size, colorScheme: scheme, locale: 'ja-JP', permissions: ['camera'] });
  const page = await ctx.newPage();
  const errs = [], bad = [];
  page.on('pageerror', (e) => errs.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text()); });
  page.on('response', (r) => { if (r.status() >= 400 && r.url().startsWith(new URL(base).origin) && !/favicon/.test(r.url())) bad.push(`${r.status()} ${r.url()}`); });
  await page.route('**/*', (route) => {
    const u = route.request().url();
    if (u.startsWith(new URL(base).origin) || u.startsWith('data:') || u.startsWith('blob:')) return route.continue();
    if (u === ZX_URL) return route.fulfill({ status: 200, contentType: 'text/javascript', body: zxingJs() });
    const m = OFF.test(u) && /product\/(\d+)\.json/.exec(u);
    if (m && names[m[1]]) return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ product: { product_name_ja: names[m[1]] } }) });
    if (m) return route.fulfill({ status: 404, contentType: 'application/json', body: '{}' });
    return route.fulfill({ status: 200, contentType: 'application/json', body: '{}' }); // 楽天・openBD など: 空の応答
  });
  // 起動前の端末の中身(1回だけ書く: 再読み込みでは上書きしない)。getUserMedia の呼び出し回数を数える。BarcodeDetector を消して ZXing の経路で読む
  await ctx.addInitScript(({ seed, local }) => {
    try {
      if (!localStorage.getItem('__seeded')) {
        localStorage.setItem('__seeded', '1'); localStorage.setItem('hs-test', '1');
        if (seed) localStorage.setItem('hs-items', JSON.stringify(seed));
        for (const [k, v] of Object.entries(local)) localStorage.setItem(k, v);
      }
    } catch {}
    delete window.BarcodeDetector;
    // 保存データに undefined が入っていないか見張る(JSON.stringify に渡る値を調べる。localStorage には undefined が残らないので、ここで見つける)
    window.__undef = [];
    const js = JSON.stringify.bind(JSON), scan = (v, p) => { if (v && typeof v === 'object') for (const k of Object.keys(v)) { if (v[k] === undefined) window.__undef.push(p + '.' + k); else scan(v[k], p + '.' + k); } };
    JSON.stringify = (v, ...r) => { try { if (Array.isArray(v) || (v && v.name !== undefined && v.qty !== undefined)) scan(v, 'item'); } catch {} return js(v, ...r); };
    window.__gum = 0;
    const md = navigator.mediaDevices;
    if (md && md.getUserMedia) { const f = md.getUserMedia.bind(md); md.getUserMedia = (...a) => { window.__gum++; return f(...a); }; }
  }, { seed, local });
  return { page, ctx, errs, bad };
}

// 簡単な検査の枠
function suite(title) {
  let pass = 0, fail = 0; const fails = [];
  return {
    ok(cond, msg) { if (cond) pass++; else { fail++; fails.push(msg); console.log(`  NG: ${msg}`); } },
    done() { console.log(`${title}: ${pass} passed, ${fail} failed (total ${pass + fail})`); return fail ? 1 : 0; },
  };
}
const DAY = 864e5;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// 品目の作り方(日付は相対)。lastAdd.t は「何日前」
const item = (o) => ({ id: o.id || `i-${o.name}`, name: o.name, qty: 1, minQty: 0, buyQty: 1, category: '', location: '', expiry: '', source: 'manual', ...o });
const items = (page) => page.evaluate(() => JSON.parse(localStorage.getItem('hs-items') || '[]'));

module.exports = { serve, launch, newPage, makeVideo, suite, wait, item, items, DAY, ROOT };
