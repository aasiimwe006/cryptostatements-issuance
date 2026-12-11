/* macro_jur.mjs — CRYPTO STATEMENTS · macro context for the Jurisdiction page (r455, Phase 2 of the build plan)

   Context, not cause: these figures sit beside a jurisdiction's record on their own charts and are never
   combined with the derived direction score. Every figure carries its source link, the period it is for and
   the time it was read. Run weekly by its workflow.

   Sources, primary or official statistical bodies only (founder, 11 Dec 2026):
     inflation      World Bank WDI FP.CPI.TOTL.ZG        consumer prices, % a year (annual)
     reserves       World Bank WDI FI.RES.TOTL.CD        total reserves incl. gold, US$ (annual)
     remittances    World Bank WDI BX.TRF.PWKR.DT.GD.ZS  personal remittances received, % of GDP (annual)
     debt           IMF WEO GGXWDG_NGDP (DataMapper)     general government gross debt, % of GDP (annual);
                    the WEO carries projections, so only years before the current one are taken, and the
                    latest of those may still be an IMF estimate: the entry says so. The IMF refused GitHub's
                    runner (HTTP 403) on the first run, 11 Dec 2026; while it does, debt is read by hand into
                    macro_hand.json like a policy rate, and the job is not disguised to get past it
     policy rate    United States: the FOMC target range from FRED (DFEDTARL, DFEDTARU), read from FRED's
                    public CSV, no key. Elsewhere: read by hand from the central bank's own page into
                    macro_hand.json, each value approved by the founder before it is filed; never estimated.

   A figure that cannot be read keeps its last good value with its old read time; a figure never read is
   absent, never zero. Nothing here is scraped from a page: each read is a documented data API or CSV.
   No dependencies (Node 20). MACRO_JUR_NOW: tests only.                                                */
import fs from 'node:fs';
const OUT = 'macro_jur.json', HAND = 'macro_hand.json';
const NOW = process.env.MACRO_JUR_NOW ? Date.parse(process.env.MACRO_JUR_NOW) : Date.now();
const YEAR = new Date(NOW).getUTCFullYear();
/* platform jurisdiction id -> World Bank / IMF code; EU uses the World Bank's European Union aggregate (EUU) */
const JUR = { us: 'USA', uae: 'ARE', eu: 'EUU', uk: 'GBR', hk: 'HKG', jp: 'JPN', ru: 'RUS', cn: 'CHN', sg: 'SGP', br: 'BRA', in: 'IND', ug: 'UGA' };
const WB = {
  inflation:   { code: 'FP.CPI.TOTL.ZG', unit: '% a year', scale: 1, label: 'Inflation, consumer prices' },
  reserves:    { code: 'FI.RES.TOTL.CD', unit: 'US$ bn', scale: 1e-9, label: 'Total reserves including gold' },
  remittances: { code: 'BX.TRF.PWKR.DT.GD.ZS', unit: '% of GDP', scale: 1, label: 'Personal remittances received' },
};
const log = [];
const say = m => { log.push(m); console.log(m); };
async function get(url, as = 'json', tries = 2) {
  try { return await get1(url, as); }
  catch (e) { if (tries > 1 && !/HTTP 4\d\d/.test(e.message)) { await new Promise(r => setTimeout(r, 5000)); return get(url, as, tries - 1); } throw e; }
}
/* the World Bank answered inflation in 25 s but timed out at 30 s for reserves and remittances on the first run
   (11 Dec 2026), so each read waits 90 s and is tried once more; a refusal (HTTP 4xx) is not retried */
async function get1(url, as) {
  const r = await fetch(url, { signal: AbortSignal.timeout(90000), headers: { accept: as === 'json' ? 'application/json' : 'text/csv' } });
  if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status);
  return as === 'json' ? r.json() : r.text();
}
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;

async function worldBank(key) {
  const I = WB[key], codes = [...new Set(Object.values(JUR))].join(';');
  const url = `https://api.worldbank.org/v2/country/${codes}/indicator/${I.code}?format=json&mrnev=1&per_page=200`;
  const j = await get(url);
  if (!Array.isArray(j) || !Array.isArray(j[1])) throw new Error('World Bank: unexpected answer for ' + I.code);
  const out = {};
  for (const row of j[1]) {
    if (row.value == null || !isFinite(+row.value)) continue;
    out[row.countryiso3code] = { value: round(+row.value * I.scale, 2), unit: I.unit, period: String(row.date), frequency: 'annual',
      source: 'World Bank WDI ' + I.code, src: `https://data.worldbank.org/indicator/${I.code}?locations=${row.countryiso3code}`, label: I.label };
  }
  return out;
}
async function imfDebt() {
  const out = {}, codes = Object.values(JUR).filter(c => c !== 'EUU');
  const j = await get(`https://www.imf.org/external/datamapper/api/v1/GGXWDG_NGDP/${codes.join('/')}`);
  const V = (j && j.values && j.values.GGXWDG_NGDP) || {};
  for (const c of codes) {
    const years = Object.keys(V[c] || {}).filter(y => +y < YEAR && V[c][y] != null).sort();
    if (!years.length) continue;
    const y = years.at(-1);
    out[c] = { value: round(+V[c][y], 1), unit: '% of GDP', period: y, frequency: 'annual', source: 'IMF World Economic Outlook GGXWDG_NGDP',
      src: `https://www.imf.org/external/datamapper/GGXWDG_NGDP@WEO/${c}`, label: 'General government gross debt',
      note: 'IMF WEO; the latest year may be an IMF estimate rather than a reported figure' };
  }
  return out;
}
async function fomcRange() {
  const one = async id => { const t = await get(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${id}&cosd=${YEAR - 1}-01-01`, 'text');
    const R = t.trim().split(/\r?\n/).slice(1).map(l => l.split(',')).filter(r => /^\d{4}-\d{2}-\d{2}$/.test(r[0]) && r[1] !== '.' && isFinite(+r[1]));
    if (!R.length) throw new Error('FRED: no rows for ' + id); return R.at(-1); };
  const [lo, hi] = await Promise.all([one('DFEDTARL'), one('DFEDTARU')]);
  return { value: +hi[1], low: +lo[1], unit: '% (upper bound of the target range)', period: hi[0], frequency: 'daily',
    source: 'Federal Reserve, FOMC target range, via FRED DFEDTARL / DFEDTARU', src: 'https://fred.stlouisfed.org/series/DFEDTARU',
    label: 'Policy rate: federal funds target range', shown: `${lo[1]}–${hi[1]}%` };
}

const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { jurisdictions: {} };
const hand = fs.existsSync(HAND) ? JSON.parse(fs.readFileSync(HAND, 'utf8')) : { entries: [] };
const readAt = new Date(NOW).toISOString().slice(0, 19) + 'Z';
const fresh = {}; // id -> indicator -> entry
const put = (id, k, e) => { (fresh[id] = fresh[id] || {})[k] = Object.assign(e, { read_at: readAt }); };
const byIso = Object.fromEntries(Object.entries(JUR).map(([id, c]) => [c, id]));

for (const k of Object.keys(WB)) {
  try { const r = await worldBank(k); for (const [c, e] of Object.entries(r)) if (byIso[c]) put(byIso[c], k, e); say(`${k}: ${Object.keys(r).length} of ${Object.keys(JUR).length} read`); }
  catch (e) { say(`${k}: not read (${e.message}); last values kept`); }
}
try { const r = await imfDebt(); for (const [c, e] of Object.entries(r)) put(byIso[c], 'debt', e); say(`debt: ${Object.keys(r).length} read`); }
catch (e) { say(`debt: not read (${e.message}); last values kept`); }
try { put('us', 'policy_rate', await fomcRange()); say('policy_rate us: read'); }
catch (e) { say(`policy_rate us: not read (${e.message}); last value kept`); }
/* hand reads, each approved by the founder (macro_hand.json): a policy rate outside the US, or a figure whose source
   refuses the runner. A hand entry fills only what the job could not read this run; it never replaces a fresh read. */
const KINDS = ['policy_rate', 'inflation', 'reserves', 'remittances', 'debt'];
for (const h of hand.entries || []) {
  if (!JUR[h.id] || !KINDS.includes(h.indicator) || !h.approved || !isFinite(+h.value) || !h.src) { say('hand entry skipped: ' + JSON.stringify(h).slice(0, 120)); continue; }
  const f = (fresh[h.id] = fresh[h.id] || {}); if (f[h.indicator]) continue;
  f[h.indicator] = { value: +h.value, unit: h.unit || '%', period: h.period, frequency: h.frequency || 'as published', source: h.source, src: h.src,
    label: h.label || h.indicator, read_at: h.read_at, approved: h.approved, hand: true };
}

const jurisdictions = {};
for (const [id, iso] of Object.entries(JUR)) {
  const old = (prev.jurisdictions[id] || {}).indicators || {}, now = fresh[id] || {};
  const indicators = {};
  for (const k of KINDS) {
    if (now[k]) indicators[k] = now[k];
    else if (old[k]) indicators[k] = Object.assign({}, old[k], { stale: true });
  }
  jurisdictions[id] = { iso3: iso, indicators };
}
const out = { generated: readAt, note: 'Context, not cause. Never combined with the derived direction score.', jurisdictions, log };
fs.writeFileSync(OUT, JSON.stringify(out, null, 1) + '\n');
const filled = Object.values(jurisdictions).reduce((n, j) => n + Object.keys(j.indicators).length, 0);
say(`wrote ${OUT}: ${filled} figures across ${Object.keys(jurisdictions).length} jurisdictions`);
