/* CRYPTO STATEMENTS · official wire archive (r463, founder 11 Dec 2026: "okay add it")
   The site's official wire (/api/news) reads the institutions' own release feeds live and keeps nothing: a release
   leaves the Jurisdictions rail after 24 hours and the site after 21 days. This job keeps them. Every three hours it
   reads the site's own /api/news (the same filtered read every reader sees, so the feed list, the digital-asset subject
   filter and the SEC's contact header stay in one place, the site's function) and appends every official and issuer
   item not already held to official_wire.json. Nothing is ever removed or edited: a release is a primary source but
   not a record, and none of these is filed without SOURCE, VERBATIM, RELEVANCE and the founder's approval.
   Headlines and links only, as the publishers' feeds give them. Crypto news is not kept (context, never a source). */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';

const FILE = 'official_wire.json', URL_NEWS = 'https://cryptostatements.ai/api/news';
const UA = 'CRYPTO-STATEMENTS-wire-archive/1.0 (+https://cryptostatements.ai)';
const now = new Date().toISOString();
const keyOf = l => String(l).replace(/[?#].*$/, '').replace(/\/$/, '').toLowerCase();

async function get() {
  for (let i = 0; i < 2; i++) {
    try {
      const r = await fetch(URL_NEWS, { headers: { 'user-agent': UA, accept: 'application/json' }, signal: AbortSignal.timeout(60000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      const d = await r.json();
      if (!d || !Array.isArray(d.official)) throw new Error('unexpected reply');
      return d;
    } catch (e) { if (i) throw e; await new Promise(r => setTimeout(r, 5000)); }
  }
}

const held = existsSync(FILE) ? JSON.parse(readFileSync(FILE, 'utf8')) : { items: [], runs: [] };
const seen = new Set(held.items.map(x => keyOf(x.link)));
let d, err = null;
try { d = await get(); } catch (e) { err = String(e && e.message || e).slice(0, 120); }

let added = 0;
if (d) {
  const take = [...d.official.map(x => ({ ...x, kind: 'official' })), ...(Array.isArray(d.issuer) ? d.issuer.map(x => ({ ...x, kind: 'issuer' })) : [])];
  for (const x of take) {
    if (!x || !x.link || !x.title || !x.t) continue;
    const k = keyOf(x.link); if (seen.has(k)) continue; seen.add(k);
    held.items.push({ t: x.t, src: x.src, name: x.name, kind: x.kind, title: x.title, link: x.link, ...(x.kw ? { kw: x.kw } : {}), ...(x.filing ? { filing: true } : {}), first_seen: now });
    added++;
  }
}
held.items.sort((a, b) => Date.parse(b.t) - Date.parse(a.t));
const bad = d ? d.sources.filter(s => (s.kind === 'official' || s.kind === 'issuer') && !s.ok).map(s => s.id + ': ' + s.err) : [];
held.runs = [{ at: now, ok: !!d, added, asof: d ? d.asof : null, failed: bad, ...(err ? { err } : {}) }, ...(held.runs || [])].slice(0, 60);
held.about = 'Official wire archive: every official and issuer release the site’s /api/news showed, appended every three hours by tools/official_wire.mjs from https://cryptostatements.ai/api/news, never edited or removed. t is the publisher’s feed time (a feed time is never a clock); first_seen is when this archive first saw it. Official releases are kept only when the title names a digital-asset subject; issuer items are the companies’ own feeds and SEC filing feeds. A release is a primary source, not a record. runs lists the last 60 reads, with any feed that failed.';
held.updated = now;
const out = { about: held.about, updated: held.updated, count: held.items.length, runs: held.runs, items: held.items };
writeFileSync(FILE, JSON.stringify(out, null, 1) + '\n');
console.log(`official wire: ${added} added, ${out.count} held${err ? ', read failed: ' + err : ''}${bad.length ? ', feeds failing: ' + bad.join('; ') : ''}`);
if (!d && !held.items.length) process.exit(1);
