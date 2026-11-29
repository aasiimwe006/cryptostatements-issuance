/* rwa.mjs — CRYPTO STATEMENTS · real-world assets on chain: tokenised funds and tokenised equities (r390, AP105)

   The same method as buidl.mjs and tkfunds.mjs. Once a UTC day, reads the total supply of each token on each chain
   whose address the issuer itself publishes, and keeps one row per day per chain (a day already held is not
   overwritten). Market context, kept apart from the record. Units only: no value, no price, nothing added across
   issuers. Decimals are read from the contract, never assumed.

   Addresses, each from the issuer's own page, read 29 Nov 2026 and approved by the founder the same day:
     Circle USYC              developers.circle.com/tokenized/usyc/smart-contracts
     WisdomTree WTGXX         wisdomtree.com/onchain/tokenized-funds/wtgxx
     Superstate USTB, USCC    docs.superstate.com/investors/smart-contracts
     Ondo OUSG, USDY          docs.ondo.finance/addresses
     Ondo Stocks (…on)        docs.ondo.finance/partner-docs/tokens (Ondo's token registry, 485 assets)
     xStocks (…x)             assets.backed.fi/products/<name> (Backed Assets (JE) Limited, the issuer)
   Not read: chains with no public node in this tool (Arc, Plume, Sei, Tempo, Sui, Noble, the XRP Ledger, Ink, Monad,
   X Layer, Tron, TON). rUSDY and Mantle's mUSD are rebasing wrappers of USDY and USDYc is Ondo's bookkeeping token;
   none is read, so USDY is not counted twice.
   Ondo Stocks carry a "synthetic shares" multiplier (Ondo's SyntheticSharesOracle), so one token is not always one
   share; one xStock tracks one share. The two issuers are kept apart.

   Stellar: Horizon's balances for the asset (as tkfunds.mjs). WTGXX's Stellar asset code is WTGX (Horizon, 29 Nov 2026). Solana: getTokenSupply (SPL and Token-2022).
   A chain not read today is logged and left missing. No dependencies (Node 20). RWA_NOW: tests only. */
import fs from 'node:fs';
const OUT = 'rwa.json', KEEP = 1100, NOW = process.env.RWA_NOW ? Date.parse(process.env.RWA_NOW) : Date.now(), today = new Date(NOW).toISOString().slice(0, 10);
const list = (env, pub) => [...(process.env[env] || '').split(',').map(x => x.trim()).filter(Boolean), ...pub];
const N = {
  ethereum: list('ISSUANCE_RPCS', ['https://ethereum-rpc.publicnode.com', 'https://eth.drpc.org']),
  bnb: list('BSC_RPCS', ['https://bsc-dataseed.bnbchain.org', 'https://bsc-rpc.publicnode.com']),
  arbitrum: ['https://arb1.arbitrum.io/rpc', 'https://arbitrum-one-rpc.publicnode.com'],
  avalanche: ['https://api.avax.network/ext/bc/C/rpc', 'https://avalanche-c-chain-rpc.publicnode.com'],
  optimism: ['https://mainnet.optimism.io', 'https://optimism-rpc.publicnode.com'],
  base: ['https://mainnet.base.org', 'https://base-rpc.publicnode.com'],
  polygon: ['https://polygon-bor-rpc.publicnode.com', 'https://polygon-rpc.com'],
  mantle: ['https://rpc.mantle.xyz', 'https://mantle-rpc.publicnode.com'],
  solana: ['https://api.mainnet-beta.solana.com'],
  stellar: ['https://horizon.stellar.org'] };
const KIND = k => k === 'solana' ? 'solana' : k === 'stellar' ? 'stellar' : 'evm';
const CIRCLE = 'https://developers.circle.com/tokenized/usyc/smart-contracts', WT = 'https://www.wisdomtree.com/onchain/tokenized-funds/wtgxx',
  SS = 'https://docs.superstate.com/investors/smart-contracts', ONDO = 'https://docs.ondo.finance/addresses', ONDOREG = 'https://docs.ondo.finance/partner-docs/tokens',
  BACKED = 'https://assets.backed.fi/products/';
const FUNDS = {
  usyc: { name: 'Circle USYC', issuer: 'Circle', src: CIRCLE, chains: { ethereum: '0x136471a34f6ef19fE571EFFC1CA711fdb8E49f2b', bnb: '0x8D0fA28f221eB5735BC71d3a0Da67EE5bC821311', solana: '7LWanZteUKtvFjv4MHYgKXXdAuCQYFPJysL9pxxdRQGn' } },
  wtgxx: { name: 'WisdomTree Treasury Money Market Digital Fund (WTGXX)', issuer: 'WisdomTree', src: WT, chains: { ethereum: '0x1feCF3d9d4Fee7f2c02917A66028a48C6706c179', arbitrum: '0xfeb26f0943c3885b2cb85a9f933975356c81c33d',
    avalanche: '0x870FD36B3bf7f5abeEEa2C8D4abdF1dc4E33109d', optimism: '0x870FD36B3bf7f5abeEEa2C8D4abdF1dc4E33109d', base: '0x5096b85Ed11798fDdCB8b5CB27C399c04689c435',
    solana: 'Em46fxxwgY2RRoUbBMSbEjJwY62x3ESMNdhnsGpEKewm', stellar: 'WTGX:GDMBNMFJ3TRFLASJ6UGETFME3PJPNKPU24C7KFDBEBPQFG2CI6UC3JG6' } },
  ustb: { name: 'Superstate Short Duration US Government Securities Fund (USTB)', issuer: 'Superstate', src: SS, chains: { ethereum: '0x43415eB6ff9DB7E26A15b704e7A3eDCe97d31C4e', solana: 'CCz3SGVziFeLYk2xfEstkiqJfYkjaSWb2GCABYsVcjo2' } },
  uscc: { name: 'Superstate Crypto Carry Fund (USCC)', issuer: 'Superstate', src: SS, chains: { ethereum: '0x14d60e7fdc0d71d8611742720e4c50e7a974020c', solana: 'BTRR3sj1Bn2ZjuemgbeQ6SCtf84iXS81CS7UDTSxUCaK' } },
  ousg: { name: 'Ondo Short-Term US Government Treasuries (OUSG)', issuer: 'Ondo', src: ONDO, chains: { ethereum: '0x1B19C19393e2d034D8Ff31ff34c81252FcBbee92', polygon: '0xbA11C5effA33c4D6F8f593CFA394241CfE925811', solana: 'i7u4r16TcsJTgq1kAG8opmVZyVnAKBwLKu6ZPMwzxNc' } },
  usdy: { name: 'Ondo US Dollar Yield (USDY)', issuer: 'Ondo', src: ONDO, chains: { ethereum: '0x96F6eF951840721AdBF46Ac996b59E0235CB985C', bnb: '0x608593d17A2decBbc4399e4185bE4922F97eD32E',
    mantle: '0x5bE26527e817998A7206475496fDE1E68957c5A6', arbitrum: '0x35e050d3C0eC2d29D269a8EcEa763a183bDF9A9D', solana: 'A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6',
    stellar: 'USDY:GAJMPX5NBOG6TQFPQGRABJEEB2YE7RFRLUKJDZAZGAD5GFX4J7TADAZ6' } } };
/* [underlying, Ondo [ethereum, bnb, solana], xStocks [ethereum, bnb, solana, Backed product page]] */
const EQ = [
  ['NVDA', ['0x2D1F7226Bd1F780AF6B9A49DCC0aE00E8Df4bDEE', '0xa9ee28c80f960b889dfbd1902055218cba016f75', 'gEGtLTPNQ7jcg25zTetkbmF7teoDLcrfTnQfmn2ondo'], ['0xc845b2894dbddd03858fd2d643b4ef725fe0849d', '0xc845b2894dbddd03858fd2d643b4ef725fe0849d', 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh', 'nvidia-xstock']],
  ['TSLA', ['0xf6b1117ec07684D3958caD8BEb1b302bfD21103f', '0x2494b603319d4d9f9715c9f4496d9e0364b59d93', 'KeGv7bsfR4MheC1CkmnAVceoApjrkvBhHYjWb67ondo'], ['0x8ad3c73f833d3f9a523ab01476625f269aeb7cf0', '0x8ad3c73f833d3f9a523ab01476625f269aeb7cf0', 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB', 'tesla-xstock']],
  ['AAPL', ['0x14c3abF95Cb9C93a8b82C1CdCB76D72Cb87b2d4c', '0x390a684ef9cade28a7ad0dfa61ab1eb3842618c4', '123mYEnRLM2LLYsJW3K6oyYh8uP1fngj732iG638ondo'], ['0x9d275685dc284c8eb1c79f6aba7a63dc75ec890a', '0x9d275685dc284c8eb1c79f6aba7a63dc75ec890a', 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp', 'apple-xstock']],
  ['SPY', ['0xFeDC5f4a6c38211c1338aa411018DFAf26612c08', '0x6a708ead771238919d85930b5a0f10454e1c331a', 'k18WJUULWheRkSpSquYGdNNmtuE2Vbw1hpuUi92ondo'], ['0x90a2a4c76b5d8c0bc892a69ea28aa775a8f2dd48', '0x90a2a4c76b5d8c0bc892a69ea28aa775a8f2dd48', 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W', 'sp500-xstock']],
  ['QQQ', ['0x0e397938C1Aa0680954093495B70A9F5e2249aBa', '0x0cde6936d305d5b34667fc46425e852efd73559a', 'HrYNm6jTQ71LoFphjVKBTdAE4uja7WsmLG8VxB8ondo'], ['0xa753a7395cae905cd615da0b82a53e0560f250af', '0xa753a7395cae905cd615da0b82a53e0560f250af', 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ', 'nasdaq-xstock']],
  ['CRCL', ['0x3632DEa96A953C11dac2f00b4A05a32CD1063fAE', '0x992879cd8ce0c312d98648875b5a8d6d042cbf34', '6xHEyem9hmkGtVq6XGCiQUGpPsHBaoYuYdFNZa5ondo'], ['0xfebded1b0986a8ee107f5ab1a1c5a813491deceb', '0xfebded1b0986a8ee107f5ab1a1c5a813491deceb', 'XsueG8BtpquVJX9LVLLEGuViXUungE6WmK5YZ3p3bd1', 'circle-xstock']],
  ['COIN', ['0xF042cfa86cf1D598a75Bdb55c3507a1F39f9493b', '0xf8589b526fdd65f7f301c605a6e04f0f1b4b3620', '5u6KDiNJXxX4rGMfYT4BApZQC5CuDNrG6MHkwp1ondo'], ['0x364f210f430ec2448fc68a49203040f6124096f0', '0x364f210f430ec2448fc68a49203040f6124096f0', 'Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu', 'coinbase-xstock']],
  ['MSTR', ['0xCabD955322dfbf94C084929ac5E9Eca3fEB5556F', '0x7313ea16493b2f55054df0131a3a14b043ec8992', 'FSz4ouiqXpHuGPcpacZfTzbMjScoj5FfzHkiyu2ondo'], ['0xae2f842ef90c0d5213259ab82639d5bbf649b08e', '0xae2f842ef90c0d5213259ab82639d5bbf649b08e', 'XsP7xzNPvEHS1m6qfanPUGjNmdnmsLKEoNAnHjdxxyZ', 'microstrategy-xstock']],
  ['HOOD', ['0x998f02A9E343EF6E3E6f28700d5A20F839fD74E6', '0x19601179a60f55ff6636f5d1a8b6671053bd60a8', 'BVdXGvmgi6A9oAiwWvBvP76fyTqcCNRJMM7zMN6ondo'], ['0xe1385fdd5ffb10081cd52c56584f25efa9084015', '0xe1385fdd5ffb10081cd52c56584f25efa9084015', 'XsvNBAYkrDRNhA7wPHQfX3ZUXZyZLdnCQDfHZ56bzpg', 'robinhood-xstock']],
  ['GOOGL', ['0xbA47214eDd2bb43099611b208f75E4b42FDcfEDc', '0x091fc7778e6932d4009b087b191d1ee3bac5729a', 'bbahNA5vT9WJeYft8tALrH1LXWffjwqVoUbqYa1ondo'], ['0xe92f673ca36c5e2efd2de7628f815f84807e803f', '0xe92f673ca36c5e2efd2de7628f815f84807e803f', 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN', 'alphabet-xstock']],
  ['MSFT', ['0xB812837b81a3a6b81d7CD74CfB19A7f2784555E5', '0x6bfe75d1ad432050ea973c3a3dcd88f02e2444c3', 'FRmH6iRkMr33DLG6zVLR7EM4LojBFAuq6NtFzG6ondo'], ['0x5621737f42dae558b81269fcb9e9e70c19aa6b35', '0x5621737f42dae558b81269fcb9e9e70c19aa6b35', 'XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX', 'microsoft-xstock']],
];
const EQUITIES = {};
for (const [t, o, x] of EQ) {
  EQUITIES[t.toLowerCase() + 'on'] = { name: t + 'on', underlying: t, issuer: 'Ondo', src: ONDOREG, chains: { ethereum: o[0], bnb: o[1], solana: o[2] } };
  EQUITIES[t.toLowerCase() + 'x'] = { name: t + 'x', underlying: t, issuer: 'xStocks (Backed Assets)', src: BACKED + x[3], chains: { ethereum: x[0], bnb: x[1], solana: x[2] } };
}
const UA = { 'user-agent': 'cryptostatements-issuance (GitHub Actions; daily public-data copy)' };
async function post(url, body) { const r = await fetch(url, { method: 'POST', signal: AbortSignal.timeout(20000), headers: { 'content-type': 'application/json', ...UA }, body: JSON.stringify(body) });
  if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status); return r.json(); }
async function get(url) { const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: UA }); if (!r.ok) throw new Error(new URL(url).host + ' HTTP ' + r.status); return r.json(); }
const units = (raw, d) => Number(BigInt(raw)) / 10 ** d;
async function supply(k, addr) {
  const kind = KIND(k);
  for (const rpc of N[k]) {
    try {
      if (kind === 'evm') { const call = async data => { const j = await post(rpc, { jsonrpc: '2.0', id: 1, method: 'eth_call', params: [{ to: addr, data }, 'latest'] });
          if (!j.result || j.result === '0x') throw new Error('no result ' + JSON.stringify(j.error || '')); return j.result; };
        const d = parseInt(await call('0x313ce567'), 16); return [units(await call('0x18160ddd'), d), new URL(rpc).host, d]; }
      if (kind === 'solana') { const j = await post(rpc, { jsonrpc: '2.0', id: 1, method: 'getTokenSupply', params: [addr] });
        const v = j && j.result && j.result.value; if (!v) throw new Error('no result ' + JSON.stringify(j.error || '')); return [+v.uiAmountString, new URL(rpc).host, v.decimals]; }
      if (kind === 'stellar') { const [code, iss] = addr.split(':'); const j = await get(rpc + '/assets?asset_issuer=' + iss + '&limit=200');
        const R = (j._embedded && j._embedded.records) || [], x = R.find(r => r.asset_code === code);
        if (!x) throw new Error('asset ' + code + ' not found for this issuer; codes listed: ' + R.map(r => r.asset_code).join(',')); const b = x.balances || {};
        const t = ['authorized', 'authorized_to_maintain_liabilities', 'unauthorized'].reduce((a, q) => a + (+b[q] || 0), 0) + (+x.claimable_balances_amount || 0) + (+x.liquidity_pools_amount || 0) + (+x.contracts_amount || 0);
        return [t, new URL(rpc).host, 7]; }
    } catch (e) { console.error(k, addr.slice(0, 10), rpc.replace(/\/\/([^/]+).*/, '//$1'), e.message); }
  }
  return [null, null, null];
}
async function readGroup(defs, prevGroup) {
  const G = prevGroup || {}; let ok = 0;
  for (const [id, f] of Object.entries(defs)) {
    const H = (G[id] && G[id].chains) || {};
    for (const [k, addr] of Object.entries(f.chains)) {
      const h = H[k] || { rows: [] }; Object.assign(h, { addr });
      if (h.rows.some(r => r[0] === today)) { ok++; H[k] = h; continue; }
      const [v, host, d] = await supply(k, addr);
      if (v != null && isFinite(v)) { h.rows.push([today, Math.round(v * 1e4) / 1e4, host]); h.rows = h.rows.slice(-KEEP); h.decimals = d; ok++; console.log(id, k, v.toLocaleString('en-US'), 'from', host); }
      H[k] = h;
    }
    const { chains, ...meta } = f; G[id] = { ...meta, chains: H };
  }
  return [G, ok];
}
async function main() {
  let prev = null; if (fs.existsSync(OUT)) { try { prev = JSON.parse(fs.readFileSync(OUT, 'utf8')); } catch (e) { console.error(OUT + ' does not parse; left untouched.'); return; } }
  const [funds, a] = await readGroup(FUNDS, prev && prev.funds), [equities, b] = await readGroup(EQUITIES, prev && prev.equities);
  if (!a && !b) { console.error('no chain read; nothing written'); return; }
  fs.writeFileSync(OUT, JSON.stringify({ about: 'Real-world assets on chain: tokenised funds and tokenised equities, total supply by chain, read once a UTC day (rows: [date, units, node]). Addresses from each issuer\'s own pages (Circle, WisdomTree, Superstate, Ondo, Backed Assets for xStocks), approved by the founder 29 Nov 2026. Units only; no value or price; issuers never added together. Ondo Stocks carry a synthetic-shares multiplier, so a token is not always one share. Written by tools/rwa.mjs.',
    updated: new Date(NOW).toISOString(), funds, equities }) + '\n');
  console.log(OUT + ' written · ' + a + ' fund readings, ' + b + ' equity readings');
}
main().catch(e => { console.error(e); process.exitCode = 0; });
