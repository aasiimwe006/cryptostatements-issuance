/* CRYPTO STATEMENTS · Live headlines (r404, news-v1)
   GET /api/news  →  { asof, official:[…], news:[…], sources:[{id,name,kind,ok,n,err}] }

   Headlines and links only, read from each publisher's own RSS feed: no article text, no images, no summaries.
   Two kinds, kept apart and never mixed:
     · official: regulators', central banks' and standard setters' own release feeds, kept only when the title
       names a digital-asset subject. A primary source, but not a record: each one still needs SOURCE, VERBATIM
       and RELEVANCE, and the founder's approval, before it enters the archive.
     · news: crypto media feeds, shown as context, never used as a source.
   The response is cached at Netlify's edge for 10 minutes, so readers never trigger a feed read. No key, no
   account, no login, nothing behind a sign-in. The paid X API is a later step (AP109). */

export const config = { path: '/api/news', rateLimit: { windowLimit: 30, windowSize: 60, aggregateBy: ['ip', 'domain'] } };

const FEEDS = [
  // official · the institutions' own feeds
  { id: 'sec',     kind: 'official', name: 'SEC',             url: 'https://www.sec.gov/rss/news/press.xml' },
  { id: 'sec-sp',  kind: 'official', name: 'SEC speeches',    url: 'https://www.sec.gov/rss/news/speech.xml' },
  { id: 'fed',     kind: 'official', name: 'Federal Reserve', url: 'https://www.federalreserve.gov/feeds/press_all.xml' },
  { id: 'fed-sp',  kind: 'official', name: 'Fed speeches',    url: 'https://www.federalreserve.gov/feeds/speeches_and_testimony.xml' },
  { id: 'ecb',     kind: 'official', name: 'ECB',             url: 'https://www.ecb.europa.eu/rss/press.xml' },
  { id: 'bis',     kind: 'official', name: 'BIS',             url: 'https://www.bis.org/doclist/all_pressrels.rss' },
  { id: 'bis-cb',  kind: 'official', name: 'Central bankers (BIS)', url: 'https://www.bis.org/doclist/cbspeeches.rss' },
  { id: 'hkma',    kind: 'official', name: 'HKMA',            url: 'https://www.hkma.gov.hk/eng/other-information/rss/rss_press-release.xml' },
  { id: 'cbuae',   kind: 'official', name: 'CBUAE',           url: 'https://centralbank.ae/en/rss-feed/news-and-insights/' },
  { id: 'fca',     kind: 'official', name: 'FCA',             url: 'https://www.fca.org.uk/news/rss.xml' },
  // news · context, never a source
  { id: 'coindesk',      kind: 'news', name: 'CoinDesk',      url: 'https://www.coindesk.com/arc/outboundfeeds/rss/?outputType=xml' },
  { id: 'theblock',      kind: 'news', name: 'The Block',     url: 'https://www.theblock.co/rss.xml' },
  { id: 'cointelegraph', kind: 'news', name: 'Cointelegraph', url: 'https://cointelegraph.com/rss' },
  { id: 'decrypt',       kind: 'news', name: 'Decrypt',       url: 'https://decrypt.co/feed' },
];

// an official release is kept only if its title names a digital-asset subject
const SUBJECT = /\b(crypto\w*|digital[- ]assets?|virtual[- ]assets?|stable ?coins?|cbdcs?|central bank digital|digital (euro|pound|dollar|dirham|rupee|yuan|currenc\w+)|e-cny|e-hkd|toke?ni[sz]\w*|blockchain|distributed ledger|dlt|bitcoin|ethereum|ether|defi|web3|payment tokens?|mica|vasps?|vatps?|project (ensemble|mbridge|agor[aá]|nexus))\b/i;
// a news headline is marked as institutional when it names a rule-maker or a rule
const INSTITUTION = /\b(sec|cftc|fed|federal reserve|ecb|central banks?|regulat\w*|regulators?|law|bill|act|licen[cs]\w*|approv\w*|ban\w*|etfs?|stablecoins?|cbdcs?|treasury|tokeni[sz]\w*|imf|bis|fca|mas|sfc|hkma|vara|adgm|esma|mica|congress|senate|court|lawsuit|tax\w*|sanction\w*|custody|banks?|government|ministry|parliament|policy)\b/i;
const MAX_AGE = { official: 21 * 86400000, news: 3 * 86400000 };
const UA = 'CRYPTO-STATEMENTS-headlines/1.0 (+https://cryptostatements.ai)';

const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '–', mdash: '—', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”', hellip: '…' };
function clean(s) {
  if (!s) return '';
  s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]*>/g, ' ');
  s = s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
    return ENT[e.toLowerCase()] ?? m;
  });
  return s.replace(/\s+/g, ' ').trim();
}
const tag = (blk, name) => { const m = blk.match(new RegExp('<' + name + '(?:\\s[^>]*)?>([\\s\\S]*?)</' + name + '>', 'i')); return m ? m[1] : ''; };
function linkOf(blk) {
  let l = clean(tag(blk, 'link'));
  if (!l) { const m = blk.match(/<link\b[^>]*href=["']([^"']+)["']/i); if (m) l = clean(m[1]); }
  if (!l) l = clean(tag(blk, 'guid'));
  return /^https?:\/\/[^\s"<>]+$/i.test(l) ? l.replace(/^http:/i, 'https:') : '';
}
function timeOf(blk) {
  for (const t of ['pubDate', 'published', 'updated', 'dc:date']) { const v = clean(tag(blk, t)); if (v) { const d = Date.parse(v); if (!isNaN(d)) return d; } }
  return null;
}
export function parse(xml, feed) {
  const out = [], blocks = xml.match(/<(item|entry)\b[\s\S]*?<\/\1>/gi) || [];
  for (const b of blocks) {
    const title = clean(tag(b, 'title')).slice(0, 300), link = linkOf(b), t = timeOf(b);
    if (!title || !link) continue;
    out.push({ src: feed.id, name: feed.name, kind: feed.kind, title, link, t: t ? new Date(t).toISOString() : null });
  }
  return out;
}

async function read(feed) {
  try {
    const r = await fetch(feed.url, { headers: { 'user-agent': UA, accept: 'application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.5' }, signal: AbortSignal.timeout(8000), redirect: 'follow' });
    if (!r.ok) return { feed, items: [], err: 'HTTP ' + r.status };
    const xml = (await r.text()).slice(0, 3e6);
    return { feed, items: parse(xml, feed), err: null };
  } catch (e) { return { feed, items: [], err: String(e && e.name === 'TimeoutError' ? 'timeout' : (e && e.message) || e).slice(0, 80) }; }
}

export function select(results, now = Date.now()) {
  const seen = new Set(), official = [], news = [];
  for (const { items } of results) for (const it of items) {
    const tt = it.t ? Date.parse(it.t) : null;
    if (tt == null || tt > now + 3600000 || now - tt > MAX_AGE[it.kind]) continue;
    const key = it.link.replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();
    if (seen.has(key)) continue; seen.add(key);
    if (it.kind === 'official') { const m = it.title.match(SUBJECT); if (!m) continue; official.push({ ...it, kw: m[0].toLowerCase() }); }
    else news.push({ ...it, inst: INSTITUTION.test(it.title) });
  }
  const by = (a, b) => Date.parse(b.t) - Date.parse(a.t);
  return { official: official.sort(by).slice(0, 40), news: news.sort(by).slice(0, 80) };
}

export default async (req) => {
  if (req.method !== 'GET') return new Response('GET only', { status: 405 });
  const results = await Promise.all(FEEDS.map(read));
  const { official, news } = select(results);
  const body = { asof: new Date().toISOString(), official, news,
    sources: results.map(({ feed, items, err }) => ({ id: feed.id, name: feed.name, kind: feed.kind, home: new URL(feed.url).origin, ok: !err, n: items.length, err })) };
  return new Response(JSON.stringify(body), { status: 200, headers: {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'public, max-age=120',
    'netlify-cdn-cache-control': 'public, durable, s-maxage=600, stale-while-revalidate=1800',
    'x-robots-tag': 'noindex, nofollow, noai' } });
};
