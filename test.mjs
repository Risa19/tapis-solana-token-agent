import { createRequire } from "node:module";
import assert from "node:assert";
// app.js is a classic browser script; load its pure functions via CJS shim
import { readFileSync, writeFileSync } from "node:fs";
writeFileSync("/tmp/tapis-app.cjs", readFileSync(new URL("./app.js", import.meta.url)));
const { assess, dailyVolatility, tickerStats, holderStats, BASE58 } = createRequire(import.meta.url)("/tmp/tapis-app.cjs");
assert.ok(BASE58.test("DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263"));
assert.ok(!BASE58.test("not a mint!"));
// live authorities + thin liquidity + tiny cap must score high, transparently
const bad = assess({ coin: {}, mintInfo: { mintAuthority: "A", freezeAuthority: "B" }, turnover: 0.1, mcap: 5e5, volatility: 12, change7: 80, top10Share: 70, tickers: { topShare: 90, topVenue: "X", staleShare: 50 }, athChange: -95, comps: { rows: [1] } });
assert.equal(bad.score, 100); assert.equal(bad.band, 3); assert.equal(bad.coverage, 100);
// revoked + liquid + large = no points
const good = assess({ coin: {}, mintInfo: { mintAuthority: null, freezeAuthority: null }, turnover: 5, mcap: 2e9, volatility: 2, change7: 3, top10Share: 20, tickers: { topShare: 30, staleShare: 0 }, athChange: -40, comps: { rows: [1] } });
assert.equal(good.score, 0);
// unlisted mint: finding, not a crash; missing data lowers coverage
const un = assess({ mintInfo: { mintAuthority: null, freezeAuthority: null } });
assert.equal(un.score, 20); assert.ok(un.coverage < 100);
// score is exactly the sum of flag points (capped)
for (const r of [bad, good, un]) assert.equal(r.score, Math.min(100, r.flags.reduce((a, f) => a + f.pts, 0)));
assert.equal(dailyVolatility(Array.from({ length: 30 }, (_, i) => [Date.UTC(2026, 0, i + 1), 100])), 0);
const ts = tickerStats([{ market: { name: "A" }, converted_volume: { usd: 75 } }, { market: { name: "B" }, converted_volume: { usd: 25 }, is_stale: true }]);
assert.equal(ts.topShare, 75); assert.equal(ts.staleShare, 50);
// Analyst top_holders shape (docs example): percentage strings sum to top-10 share
const hs = holderStats({ data: { attributes: { last_updated_at: "2026-05-28T03:21:51.545Z", holders: [
  { rank: 2, address: "B", label: null, percentage: "8.7543", value: "1738684.02" },
  { rank: 1, address: "A", label: "Wallet 1", percentage: "31.0041", value: "6157733.22" } ] } } });
assert.equal(hs.top1Share, 31.0041);
assert.ok(Math.abs(hs.top10Share - 39.7584) < 1e-9);
assert.equal(holderStats({}), null); assert.equal(holderStats(null), null);
// holder data beats raw RPC accounts for the concentration flag
const pref = assess({ coin: {}, mintInfo: { mintAuthority: null, freezeAuthority: null },
  top10Share: 90, holders: { top10Share: 12 }, turnover: 5, mcap: 2e9, volatility: 2, change7: 3,
  tickers: { topShare: 30, staleShare: 0 }, athChange: -40, comps: { rows: [1] } });
assert.equal(pref.score, 0);
console.log("all tests passed");
