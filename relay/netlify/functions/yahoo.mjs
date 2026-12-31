// Yahoo!ショッピング商品検索の中継(Netlify Functions)。Yahoo! はブラウザから直接呼べないため。
// Client ID は環境変数 YAHOO_APP_ID に置く(コードにも公開ファイルにも書かない)。JAN の番号だけを受け付ける。
const ORIGIN = 'https://shu291.github.io';

export default async (req) => {
  const headers = { 'access-control-allow-origin': ORIGIN, 'content-type': 'application/json; charset=utf-8' };
  const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
  if (req.headers.get('origin') !== ORIGIN) return reply(403, { error: 'origin' });
  const jan = new URL(req.url).searchParams.get('jan') || '';
  if (!/^(\d{8}|\d{13})$/.test(jan)) return reply(400, { error: 'jan' });
  const id = process.env.YAHOO_APP_ID;
  if (!id) return reply(503, { error: 'not configured' });
  const r = await fetch(`https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch?appid=${encodeURIComponent(id)}&jan_code=${jan}&results=10`, { signal: AbortSignal.timeout(5000) });
  if (!r.ok) return reply(502, { error: 'yahoo', status: r.status });
  const j = await r.json();
  // アプリが使う項目だけを返す
  return reply(200, { hits: (j.hits || []).map((h) => ({ name: h.name, janCode: h.janCode, seller: { sellerId: h.seller?.sellerId } })) });
};
