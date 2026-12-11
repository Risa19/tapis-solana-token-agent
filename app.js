"use strict";
/* Tapis — Solana token due-diligence agent.
   Grounded by design: every figure in a memo comes from a CoinGecko API
   response or a Solana JSON-RPC response fetched in the same run, and the
   evidence ledger links each section back to its source. No LLM, no
   invented numbers, no wallet, no signing. Missing data is reported as
   missing — never filled in. */

const CG_PUBLIC = "https://api.coingecko.com/api/v3";
// Official RPC first; a public fallback because the official endpoint
// rate-limits shared IPs hard (observed live during the build).
const SOLANA_RPCS = ["https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"];
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

const I18N = {
  id: {
    eyebrow: "Agen due-diligence token Solana",
    title: "Saring tokennya sebelum kamu menyentuhnya.",
    subtitle: "Masukkan ticker atau alamat mint Solana. Tapis menarik data pasar CoinGecko dan memeriksa mint-nya langsung onchain, lalu menulis memo risiko yang setiap angkanya bisa ditelusur ke sumbernya.",
    placeholder: "Contoh: BONK atau DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    go: "Periksa token", privacy: "Tanpa wallet, tanpa tanda tangan, tanpa dana. Skor risiko bukan nasihat keuangan dan bukan jaminan aman.",
    foot: "Dibangun untuk Long Tail: AI Agents with CoinGecko Data",
    risk: "Skor risiko", of100: "dari 100", confidence: "Cakupan data",
    memo: "Memo", flags: "Temuan & cara skor dihitung", market: "Pasar (CoinGecko)",
    onchain: "Onchain (Solana RPC)", chart: "Harga 30 hari (USD, CoinGecko)",
    comps: "Pembanding se-kategori (CoinGecko)", evidence: "Buku bukti",
    price: "Harga", mcap: "Market cap", vol24: "Volume 24 jam", turnover: "Turnover 24 jam / mcap",
    change7: "Perubahan 7 hari", change30: "Perubahan 30 hari", athdd: "Di bawah ATH",
    volatility: "Volatilitas harian 30 hari", venues: "Pasar/ticker terlacak", topVenue: "Porsi volume venue terbesar",
    mint: "Alamat mint", mintAuth: "Mint authority", freezeAuth: "Freeze authority",
    supply: "Supply onchain", decimals: "Desimal", top10: "10 akun token terbesar",
    topHolders: "10 holder terbesar (CoinGecko Analyst)", topHolder1: "Holder terbesar",
    none: "Tidak ada (dicabut)", live: "MASIH AKTIF", na: "Tidak tersedia",
    native: "Aset native Solana — tidak ada akun mint SPL untuk diperiksa.",
    copy: "Salin memo", download: "Unduh bukti JSON", copied: "Tersalin ✓",
    fetched: "Diambil", source: "Sumber", token: "Token", rank: "Peringkat",
    ambiguous: "Ticker ini cocok dengan beberapa aset di CoinGecko. Yang diperiksa adalah kecocokan simbol berperingkat tertinggi; pilih yang lain bila maksudmu berbeda:",
    unlisted: "Tidak terdaftar di CoinGecko", points: "poin",
    bands: ["Risiko lebih rendah", "Risiko sedang", "Risiko tinggi", "Risiko sangat tinggi"],
    steps: ["Mencari aset di CoinGecko", "Menarik data pasar & ticker", "Menarik riwayat harga 30 hari", "Memeriksa mint di Solana RPC", "Mencari pembanding se-kategori", "Menulis memo dari bukti"],
    compNote: "Kategori", medianTurn: "Median turnover pembanding",
    errors: "Yang tidak bisa diambil dalam run ini",
  },
  en: {
    eyebrow: "Solana token due-diligence agent",
    title: "Sieve the token before you touch it.",
    subtitle: "Enter a ticker or a Solana mint address. Tapis pulls CoinGecko market data, checks the mint directly onchain, and writes a risk memo in which every figure links back to its source.",
    placeholder: "e.g. BONK or DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
    go: "Check token", privacy: "No wallet, no signing, no funds. A risk score is not financial advice and not a safety guarantee.",
    foot: "Built for Long Tail: AI Agents with CoinGecko Data",
    risk: "Risk score", of100: "out of 100", confidence: "Data coverage",
    memo: "Memo", flags: "Findings & how the score is built", market: "Market (CoinGecko)",
    onchain: "Onchain (Solana RPC)", chart: "30-day price (USD, CoinGecko)",
    comps: "Same-category comparables (CoinGecko)", evidence: "Evidence ledger",
    price: "Price", mcap: "Market cap", vol24: "24h volume", turnover: "24h turnover / mcap",
    change7: "7-day change", change30: "30-day change", athdd: "Below ATH",
    volatility: "30-day daily volatility", venues: "Tracked tickers", topVenue: "Largest venue volume share",
    mint: "Mint address", mintAuth: "Mint authority", freezeAuth: "Freeze authority",
    supply: "Onchain supply", decimals: "Decimals", top10: "10 largest token accounts",
    topHolders: "Top 10 holders (CoinGecko Analyst)", topHolder1: "Largest holder",
    none: "None (revoked)", live: "STILL LIVE", na: "Unavailable",
    native: "Native Solana asset — there is no SPL mint account to inspect.",
    copy: "Copy memo", download: "Download evidence JSON", copied: "Copied ✓",
    fetched: "Fetched", source: "Source", token: "Token", rank: "Rank",
    ambiguous: "This ticker matches several CoinGecko assets. The highest-ranked exact symbol match was checked; pick another if you meant a different one:",
    unlisted: "Not listed on CoinGecko", points: "pts",
    bands: ["Lower risk", "Moderate risk", "High risk", "Very high risk"],
    steps: ["Resolving the asset on CoinGecko", "Pulling market data & tickers", "Pulling 30-day price history", "Inspecting the mint via Solana RPC", "Finding same-category comparables", "Writing the memo from the evidence"],
    compNote: "Category", medianTurn: "Median comparable turnover",
    errors: "What could not be fetched in this run",
  },
};

let lang = "id", last = null, proxy = null, proxyKey = false; // proxy: true = local server holds the API key
const $ = (s) => document.querySelector(s);
const t = () => I18N[lang];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const isNum = (x) => typeof x === "number" && Number.isFinite(x);
function usd(x) {
  if (!isNum(x)) return "—";
  if (x !== 0 && Math.abs(x) < 0.01) return "$" + x.toPrecision(3);
  return "$" + Intl.NumberFormat("en-US", { notation: Math.abs(x) >= 1e6 ? "compact" : "standard", maximumFractionDigits: 2 }).format(x);
}
const pct = (x, d = 1) => (isNum(x) ? x.toFixed(d) + "%" : "—");
const num = (x) => (isNum(x) ? Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(x) : "—");
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s.length ? s[Math.floor(s.length / 2)] : null; };

/* ---------- data layer ---------- */
async function detectProxy() {
  if (proxy !== null || location.protocol === "file:") { proxy = proxy ?? false; return; }
  try { const r = await fetch("/api/health"); const j = r.ok ? await r.json() : {};
    proxy = j.tapis === true; proxyKey = proxy && j.keyConfigured === true; }
  catch { proxy = false; }
}
async function cg(path) {
  await detectProxy();
  const url = proxy ? "/api/coingecko" + path : CG_PUBLIC + path;
  const r = await fetch(url, { headers: { accept: "application/json" } });
  if (!r.ok) throw new Error(`CoinGecko ${path.split("?")[0]} → HTTP ${r.status}${r.status === 429 ? " (rate limit — wait a minute, or run the local server with COINGECKO_API_KEY)" : ""}`);
  return r.json();
}
async function rpc(method, params) {
  await detectProxy();
  let lastErr;
  for (const endpoint of proxy ? ["/api/solana"] : SOLANA_RPCS) {
    try {
      const r = await fetch(endpoint, { method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) });
      const j = await r.json().catch(() => ({}));
      if (j.error || !r.ok) throw new Error(`Solana ${method} → ${j.error?.message || "HTTP " + r.status}`);
      return j.result;
    } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- analysis (pure, unit-tested) ---------- */
function dailyVolatility(prices) {
  if (!prices || prices.length < 10) return null;
  const byDay = new Map();
  for (const [ts, p] of prices) byDay.set(new Date(ts).toISOString().slice(0, 10), p);
  const v = [...byDay.values()].filter((x) => x > 0);
  if (v.length < 5) return null;
  const rets = v.slice(1).map((p, i) => Math.log(p / v[i]));
  const m = rets.reduce((a, b) => a + b, 0) / rets.length;
  return Math.sqrt(rets.reduce((a, b) => a + (b - m) ** 2, 0) / rets.length) * 100;
}
function tickerStats(tickers) {
  const rows = (tickers || []).map((x) => ({ venue: x.market?.name || "?", vol: x.converted_volume?.usd || 0, stale: !!x.is_stale }))
    .filter((x) => x.vol > 0);
  const total = rows.reduce((a, b) => a + b.vol, 0);
  const byVenue = {};
  for (const r of rows) byVenue[r.venue] = (byVenue[r.venue] || 0) + r.vol;
  const top = Object.entries(byVenue).sort((a, b) => b[1] - a[1])[0];
  return { count: (tickers || []).length, total, topVenue: top?.[0] || null,
    topShare: total && top ? (top[1] / total) * 100 : null,
    staleShare: tickers?.length ? (tickers.filter((x) => x.is_stale).length / tickers.length) * 100 : null };
}
/* CoinGecko Analyst top_holders (Beta): holders carry their share of
   supply as a percentage string. Returns null on any shape we cannot
   trust, so a bad response degrades to "unavailable", never a guess. */
function holderStats(resp) {
  const holders = resp?.data?.attributes?.holders;
  if (!Array.isArray(holders) || !holders.length) return null;
  const rows = holders.map((h) => ({ rank: h.rank, address: h.address, label: h.label || null,
    percentage: Number(h.percentage), valueUsd: Number(h.value) }))
    .filter((h) => Number.isFinite(h.percentage) && h.percentage >= 0)
    .sort((a, b) => (a.rank || 99) - (b.rank || 99));
  if (!rows.length) return null;
  return { rows, count: rows.length,
    top1Share: rows[0].percentage,
    top10Share: rows.slice(0, 10).reduce((a, h) => a + h.percentage, 0),
    updatedAt: resp.data.attributes.last_updated_at || null };
}
/* Transparent rule book. Each flag carries its points and the evidence
   behind it in both languages; the score is just the sum, capped at 100.
   Missing data scores nothing (except "not listed", which is itself a
   finding) and lowers the coverage figure instead. */
function assess(d) {
  const flags = [];
  const add = (level, pts, id, en) => flags.push({ level, pts, id, en });
  if (!d.coin) add("red", 20,
    ["Tidak terdaftar di CoinGecko", "Alamat mint ini tidak ditemukan di endpoint kontrak CoinGecko, jadi tidak ada data pasar terverifikasi: harga, likuiditas, dan riwayatnya tidak bisa dikonfirmasi dari sumber independen."],
    ["Not listed on CoinGecko", "This mint was not found via CoinGecko's contract endpoint, so there is no verified market data: price, liquidity and history cannot be confirmed from an independent source."]);
  if (d.mintInfo) {
    if (d.mintInfo.mintAuthority) add("red", 25,
      ["Mint authority masih aktif", `Akun ${d.mintInfo.mintAuthority} masih bisa mencetak token baru kapan saja dan mengencerkan semua holder.`],
      ["Mint authority still live", `${d.mintInfo.mintAuthority} can still mint new tokens at any time and dilute every holder.`]);
    else add("grn", 0, ["Mint authority dicabut", "Supply tidak bisa ditambah lewat mint authority."], ["Mint authority revoked", "Supply cannot be increased through a mint authority."]);
    if (d.mintInfo.freezeAuthority) add("amb", 15,
      ["Freeze authority masih aktif", `Akun ${d.mintInfo.freezeAuthority} bisa membekukan akun token, termasuk milikmu.`],
      ["Freeze authority still live", `${d.mintInfo.freezeAuthority} can freeze token accounts, including yours.`]);
    else add("grn", 0, ["Freeze authority dicabut", "Tidak ada akun yang bisa membekukan token ini."], ["Freeze authority revoked", "No account can freeze this token."]);
  }
  // Prefer CoinGecko Analyst holder data (labelled holders) over raw RPC
  // token accounts (which can be pools/exchanges) when both exist.
  const conc = isNum(d.holders?.top10Share) ? d.holders.top10Share : d.top10Share;
  const concSrc = isNum(d.holders?.top10Share) ? "holders" : "accounts";
  if (isNum(conc)) {
    const whoId = concSrc === "holders" ? "10 holder terbesar (data CoinGecko Analyst, Beta)" : "10 akun token terbesar";
    const whoEn = concSrc === "holders" ? "The top 10 holders (CoinGecko Analyst data, Beta)" : "The 10 largest token accounts";
    if (conc > 50) add("red", 15, ["Konsentrasi sangat tinggi", `${whoId} memegang ${pct(conc)} supply. Catatan: holder/akun bisa berupa pool DEX atau wallet bursa, bukan selalu satu orang.`],
      ["Very high concentration", `${whoEn} hold ${pct(conc)} of supply. Note: holders/accounts can be DEX pools or exchange wallets, not always one person.`]);
    else if (conc > 30) add("amb", 8, ["Konsentrasi tinggi", `${whoId} memegang ${pct(conc)} supply (bisa termasuk pool/bursa).`],
      ["High concentration", `${whoEn} hold ${pct(conc)} of supply (may include pools/exchanges).`]);
    else add("grn", 0, ["Konsentrasi tersebar", `${whoId} hanya ${pct(conc)} supply.`], ["Spread-out holders", `${whoEn} hold only ${pct(conc)} of supply.`]);
  }
  if (isNum(d.turnover)) {
    if (d.turnover < 0.5) add("red", 15, ["Likuiditas tipis", `Volume 24 jam hanya ${pct(d.turnover, 2)} dari market cap — keluar dalam jumlah besar kemungkinan menggerakkan harga keras.`],
      ["Thin liquidity", `24h volume is only ${pct(d.turnover, 2)} of market cap — exiting in size would likely move the price hard.`]);
    else if (d.turnover < 2) add("amb", 8, ["Likuiditas sedang-rendah", `Turnover 24 jam ${pct(d.turnover, 2)} dari market cap.`], ["Low-moderate liquidity", `24h turnover is ${pct(d.turnover, 2)} of market cap.`]);
    else add("grn", 0, ["Likuiditas aktif", `Turnover 24 jam ${pct(d.turnover, 2)} dari market cap.`], ["Active liquidity", `24h turnover is ${pct(d.turnover, 2)} of market cap.`]);
  }
  if (isNum(d.mcap)) {
    if (d.mcap < 1e6) add("red", 15, ["Market cap sangat kecil", `${usd(d.mcap)} — sedikit uang bisa menggerakkan harga ke mana saja.`], ["Very small market cap", `${usd(d.mcap)} — very little money can move this price anywhere.`]);
    else if (d.mcap < 1e7) add("amb", 8, ["Market cap kecil", `${usd(d.mcap)}.`], ["Small market cap", `${usd(d.mcap)}.`]);
  }
  if (isNum(d.volatility)) {
    if (d.volatility > 8) add("amb", 10, ["Volatilitas ekstrem", `Simpangan baku return harian 30 hari ${pct(d.volatility)}.`], ["Extreme volatility", `30-day daily-return standard deviation is ${pct(d.volatility)}.`]);
    else if (d.volatility > 4) add("amb", 5, ["Volatilitas tinggi", `Simpangan baku return harian 30 hari ${pct(d.volatility)}.`], ["High volatility", `30-day daily-return standard deviation is ${pct(d.volatility)}.`]);
  }
  if (isNum(d.change7) && Math.abs(d.change7) > 50) add("amb", 8,
    ["Gerakan 7 hari ekstrem", `${pct(d.change7)} dalam seminggu — momentum seperti ini sering berbalik sama kerasnya.`],
    ["Extreme 7-day move", `${pct(d.change7)} in a week — moves like this often reverse just as hard.`]);
  if (isNum(d.tickers?.topShare) && d.tickers.topShare > 70) add("amb", 8,
    ["Volume terkonsentrasi di satu venue", `${d.tickers.topVenue} memegang ${pct(d.tickers.topShare)} volume ticker terlacak.`],
    ["Volume concentrated on one venue", `${d.tickers.topVenue} holds ${pct(d.tickers.topShare)} of tracked ticker volume.`]);
  if (isNum(d.tickers?.staleShare) && d.tickers.staleShare > 30) add("amb", 5,
    ["Banyak ticker basi", `${pct(d.tickers.staleShare)} ticker ditandai stale oleh CoinGecko.`],
    ["Many stale tickers", `${pct(d.tickers.staleShare)} of tickers are marked stale by CoinGecko.`]);
  if (isNum(d.athChange) && d.athChange < -90) add("amb", 5,
    ["Jauh di bawah ATH", `${pct(d.athChange)} dari harga tertinggi sepanjang masa.`],
    ["Far below ATH", `${pct(d.athChange)} from its all-time high.`]);
  const score = Math.min(100, flags.reduce((a, f) => a + f.pts, 0));
  const checks = [!!d.coin, !!d.mintInfo || d.native, isNum(conc) || d.native, isNum(d.turnover), isNum(d.volatility), !!d.comps?.rows?.length];
  return { flags, score, coverage: Math.round((checks.filter(Boolean).length / checks.length) * 100),
    band: score < 20 ? 0 : score < 45 ? 1 : score < 70 ? 2 : 3 };
}

/* ---------- agent run ---------- */
function step(i, done) {
  const el = $("#status"); el.classList.remove("hidden");
  el.innerHTML = t().steps.map((s, j) =>
    `<div class="step">${j < i || done ? "✓" : j === i ? "◍" : "·"} ${j === i && !done ? `<b>${esc(s)}…</b>` : esc(s)}</div>`).join("");
}
async function run(query, forcedId) {
  $("#report").innerHTML = ""; $("#candidates").innerHTML = "";
  const d = { query, errors: [], evidence: [], fetchedAt: new Date().toISOString(), candidates: [] };
  const note = (label, url) => d.evidence.push({ label, url });
  try {
    step(0);
    let mint = null;
    if (forcedId) { d.coinId = forcedId; }
    else if (BASE58.test(query) && query.length >= 32) {
      mint = query;
      try { d.coin = await cg(`/coins/solana/contract/${mint}`); d.coinId = d.coin.id;
        note("CoinGecko contract lookup", `${CG_PUBLIC}/coins/solana/contract/${mint}`); }
      catch (e) { if (!/404/.test(e.message)) d.errors.push(e.message); }
    } else {
      const s = await cg(`/search?query=${encodeURIComponent(query)}`);
      note("CoinGecko search", `${CG_PUBLIC}/search?query=${encodeURIComponent(query)}`);
      const coins = s.coins || [];
      if (!coins.length) throw new Error(lang === "id" ? `Tidak ada aset CoinGecko untuk "${query}". Coba alamat mint-nya.` : `No CoinGecko asset for "${query}". Try its mint address.`);
      const exact = coins.filter((c) => c.symbol?.toLowerCase() === query.toLowerCase());
      const pool = exact.length ? exact : coins;
      pool.sort((a, b) => (a.market_cap_rank || 1e9) - (b.market_cap_rank || 1e9));
      d.coinId = pool[0].id; d.candidates = pool.slice(0, 8);
    }
    step(1);
    if (d.coinId && !d.coin?.market_data) {
      d.coin = await cg(`/coins/${d.coinId}?localization=false&tickers=true&market_data=true&community_data=false&developer_data=false`);
    }
    if (d.coin) {
      note("CoinGecko coin + tickers", `${CG_PUBLIC}/coins/${d.coin.id}`);
      note("CoinGecko page", `https://www.coingecko.com/en/coins/${d.coin.id}`);
      mint = mint || d.coin.platforms?.solana || null;
      d.native = d.coin.id === "solana";
      const m = d.coin.market_data || {};
      d.price = m.current_price?.usd; d.mcap = m.market_cap?.usd; d.vol24 = m.total_volume?.usd;
      d.turnover = d.mcap && d.vol24 ? (d.vol24 / d.mcap) * 100 : null;
      d.change7 = m.price_change_percentage_7d; d.change30 = m.price_change_percentage_30d;
      d.athChange = m.ath_change_percentage?.usd; d.tickers = tickerStats(d.coin.tickers);
      step(2);
      try { const h = await cg(`/coins/${d.coin.id}/market_chart?vs_currency=usd&days=30`);
        d.prices = h.prices; d.volatility = dailyVolatility(h.prices);
        note("CoinGecko 30-day market chart", `${CG_PUBLIC}/coins/${d.coin.id}/market_chart?vs_currency=usd&days=30`); }
      catch (e) { d.errors.push(e.message); }
    }
    d.mint = mint;
    step(3);
    if (mint) {
      try {
        const info = await rpc("getAccountInfo", [mint, { encoding: "jsonParsed" }]);
        d.slot = info?.context?.slot;
        const p = info?.value?.data?.parsed;
        if (p?.type === "mint") d.mintInfo = { ...p.info, program: info.value.data.program };
        else d.errors.push(lang === "id" ? "Alamat itu ada di Solana, tapi bukan akun mint SPL." : "That address exists on Solana, but it is not an SPL mint account.");
        note("Solana getAccountInfo (Solscan)", `https://solscan.io/token/${mint}`);
      } catch (e) { d.errors.push(e.message); }
      if (d.mintInfo) {
        for (let i = 0; i < 2 && !d.largest; i++) {
          try { const r = await rpc("getTokenLargestAccounts", [mint]); d.largest = r?.value || []; }
          catch (e) { if (i) d.errors.push(e.message + " — holder concentration unavailable this run"); else await sleep(1500); }
        }
        if (d.largest?.length && Number(d.mintInfo.supply) > 0)
          d.top10Share = (d.largest.slice(0, 10).reduce((a, x) => a + Number(x.amount), 0) / Number(d.mintInfo.supply)) * 100;
      }
      // Analyst-only endpoint: only attempted when the local server holds
      // a key, so the public static build never fires a doomed 401 and the
      // key itself never reaches the browser.
      await detectProxy();
      if (proxyKey) {
        try {
          d.holders = holderStats(await cg(`/onchain/networks/solana/tokens/${mint}/top_holders?holders=10`));
          if (d.holders) note("CoinGecko onchain top holders (Analyst, Beta)",
            "https://docs.coingecko.com/reference/top-token-holders-token-address");
          else d.errors.push(lang === "id" ? "Data holder CoinGecko kosong untuk mint ini." : "CoinGecko holder data was empty for this mint.");
        } catch (e) { d.errors.push(e.message + " — holder data unavailable this run"); }
      }
    }
    step(4);
    if (d.coin?.categories?.length) {
      try {
        const cats = await cg("/coins/categories/list");
        const wanted = d.coin.categories.find((c) => /solana meme/i.test(c)) ||
          d.coin.categories.find((c) => !/ecosystem|index/i.test(c)) || d.coin.categories[0];
        const cat = cats.find((c) => c.name === wanted);
        if (cat) {
          const rows = await cg(`/coins/markets?vs_currency=usd&category=${cat.category_id}&order=market_cap_desc&per_page=20&page=1&price_change_percentage=7d`);
          d.comps = { category: wanted, rows: rows.filter((r) => r.id !== d.coin.id).slice(0, 6) };
          d.comps.medianTurnover = median(rows.filter((r) => r.market_cap && r.total_volume).map((r) => (r.total_volume / r.market_cap) * 100));
          note("CoinGecko category markets", `${CG_PUBLIC}/coins/markets?vs_currency=usd&category=${cat.category_id}`);
        }
      } catch (e) { d.errors.push(e.message); }
    }
    step(5);
    Object.assign(d, assess(d));
    last = d; step(5, true); setTimeout(() => $("#status").classList.add("hidden"), 600);
    render();
  } catch (e) {
    $("#status").classList.remove("hidden");
    $("#status").innerHTML = `<span class="err">${esc(e.message)}</span>`;
  }
}

/* ---------- rendering ---------- */
function metric(k, v, src) { return `<div class="metric"><div class="k">${esc(k)}</div><div class="v">${v}</div><div class="src">${src}</div></div>`; }
function memoText(d) {
  const L = t(), name = d.coin ? `${d.coin.name} (${d.coin.symbol.toUpperCase()})` : d.mint;
  const worst = d.flags.filter((f) => f.pts > 0).sort((a, b) => b.pts - a.pts).slice(0, 3);
  const id = lang === "id";
  let s = id
    ? `${name} — skor risiko ${d.score}/100 (${L.bands[d.band].toLowerCase()}), cakupan data ${d.coverage}%. `
    : `${name} — risk score ${d.score}/100 (${L.bands[d.band].toLowerCase()}), data coverage ${d.coverage}%. `;
  if (d.coin) s += id
    ? `Harga ${usd(d.price)}, market cap ${usd(d.mcap)}, volume 24 jam ${usd(d.vol24)} (turnover ${pct(d.turnover, 2)}), 7 hari ${pct(d.change7)}. `
    : `Price ${usd(d.price)}, market cap ${usd(d.mcap)}, 24h volume ${usd(d.vol24)} (turnover ${pct(d.turnover, 2)}), 7 days ${pct(d.change7)}. `;
  s += worst.length
    ? (id ? "Risiko utama: " : "Main risks: ") + worst.map((f) => f[lang][0].toLowerCase()).join("; ") + ". "
    : (id ? "Tidak ada flag risiko yang terpicu dari aturan yang diperiksa. " : "No risk flag fired under the rules checked. ");
  s += id ? "Setiap angka di bawah terhubung ke respons CoinGecko atau Solana RPC yang menghasilkannya; yang tidak bisa diambil dinyatakan apa adanya."
          : "Every figure below links to the CoinGecko or Solana RPC response behind it; anything that could not be fetched is stated plainly.";
  return s;
}
function render() {
  const d = last; if (!d) return; const L = t();
  if (d.candidates?.length > 1) $("#candidates").innerHTML =
    `<div class="card small"><span class="mut">${esc(L.ambiguous)}</span><div class="cand">` +
    d.candidates.map((c) => `<button class="chip" data-id="${esc(c.id)}">${esc(c.name)} (${esc(c.symbol)})${c.market_cap_rank ? " #" + c.market_cap_rank : ""}</button>`).join("") + "</div></div>";
  document.querySelectorAll("[data-id]").forEach((b) => b.onclick = () => run(d.query, b.dataset.id));
  const cgSrc = `${L.source}: <a href="https://www.coingecko.com/en/api" target="_blank" rel="noopener">CoinGecko API</a>`;
  const rpcSrc = `${L.source}: Solana JSON-RPC${d.slot ? " · slot " + d.slot : ""}`;
  const cls = d.band === 0 ? "low" : d.band === 1 ? "mid" : "high";
  let h = `<div class="card"><div class="top"><div class="coin">
    ${d.coin?.image?.large ? `<img src="${esc(d.coin.image.large)}" alt="" onerror="this.remove()">` : ""}
    <div><h2>${esc(d.coin ? `${d.coin.name} (${d.coin.symbol.toUpperCase()})` : L.unlisted)}</h2>
    <div class="mut small">${d.coin?.market_cap_rank ? L.rank + " #" + d.coin.market_cap_rank + " · " : ""}${esc((d.coin?.categories || []).slice(0, 3).join(" · "))}<br>
    ${d.mint ? esc(d.mint) : ""} · ${L.fetched} ${esc(d.fetchedAt.replace("T", " ").slice(0, 19))} UTC</div></div></div>
    <div class="score"><div class="n ${cls}">${d.score}</div><div class="band ${cls}">${esc(L.bands[d.band])}</div>
    <div class="mut small">${esc(L.risk)} ${esc(L.of100)} · ${esc(L.confidence)} ${d.coverage}%</div></div></div>
    <h3 style="margin-top:22px">${esc(L.memo)}</h3><p class="memo">${esc(memoText(d))}</p>
    <div class="actions"><button id="copy">${esc(L.copy)}</button><button id="dl">${esc(L.download)}</button></div></div>`;
  h += `<div class="card"><h3>${esc(L.flags)}</h3>` + (d.flags.map((f) =>
    `<div class="flag"><span class="dot d-${f.level}"></span><div><b>${esc(f[lang][0])}</b><div class="mut small">${esc(f[lang][1])}</div></div>
     <span class="pts">${f.pts ? "+" + f.pts + " " + L.points : "0"}</span></div>`).join("") || "—") + "</div>";
  if (d.coin) h += `<div class="card"><h3>${esc(L.market)}</h3><div class="grid">
    ${metric(L.price, usd(d.price), cgSrc)}${metric(L.mcap, usd(d.mcap), cgSrc)}
    ${metric(L.vol24, usd(d.vol24), cgSrc)}${metric(L.turnover, pct(d.turnover, 2), cgSrc)}
    ${metric(L.change7, pct(d.change7), cgSrc)}${metric(L.change30, pct(d.change30), cgSrc)}
    ${metric(L.athdd, pct(d.athChange), cgSrc)}${metric(L.volatility, pct(d.volatility), cgSrc)}
    ${metric(L.venues, d.tickers?.count ?? "—", cgSrc)}
    ${metric(L.topVenue, pct(d.tickers?.topShare), esc(d.tickers?.topVenue || "") + " · " + cgSrc)}
    </div>${d.prices ? `<h3 style="margin-top:22px">${esc(L.chart)}</h3><canvas id="chart" width="1000" height="220"></canvas><div class="src">${cgSrc}</div>` : ""}</div>`;
  h += `<div class="card"><h3>${esc(L.onchain)}</h3>` + (d.native ? `<p class="mut">${esc(L.native)}</p>` :
    d.mintInfo ? `<div class="grid">
      ${metric(L.mintAuth, d.mintInfo.mintAuthority ? `<span class="high">${L.live}</span>` : `<span class="low">${L.none}</span>`, rpcSrc)}
      ${metric(L.freezeAuth, d.mintInfo.freezeAuthority ? `<span class="mid">${L.live}</span>` : `<span class="low">${L.none}</span>`, rpcSrc)}
      ${metric(L.supply, num(Number(d.mintInfo.supply) / 10 ** d.mintInfo.decimals), rpcSrc)}
      ${metric(L.decimals, d.mintInfo.decimals, esc(d.mintInfo.program || "") + " · " + rpcSrc)}
      ${d.holders ? metric(L.topHolders, pct(d.holders.top10Share), cgSrc) +
        metric(L.topHolder1, pct(d.holders.top1Share), esc(d.holders.rows[0]?.label || "") + " · " + cgSrc)
        : metric(L.top10, isNum(d.top10Share) ? pct(d.top10Share) : L.na, rpcSrc)}
      ${metric(L.mint, `<span class="small">${esc(d.mint)}</span>`, `<a href="https://solscan.io/token/${esc(d.mint)}" target="_blank" rel="noopener">Solscan</a>`)}
    </div>` : `<p class="mut">${esc(L.na)}</p>`) + "</div>";
  if (d.comps?.rows?.length) h += `<div class="card"><h3>${esc(L.comps)}</h3>
    <p class="mut small">${esc(L.compNote)}: ${esc(d.comps.category)} · ${esc(L.medianTurn)}: ${pct(d.comps.medianTurnover, 2)} · ${cgSrc}</p>
    <table><tr><th>${esc(L.token)}</th><th>${esc(L.price)}</th><th>${esc(L.mcap)}</th><th>${esc(L.vol24)}</th><th>${esc(L.turnover)}</th></tr>
    ${d.comps.rows.map((r) => `<tr><td><a href="https://www.coingecko.com/en/coins/${esc(r.id)}" target="_blank" rel="noopener">${esc(r.name)}</a> <span class="mut">${esc(r.symbol.toUpperCase())}</span></td>
      <td>${usd(r.current_price)}</td><td>${usd(r.market_cap)}</td><td>${usd(r.total_volume)}</td>
      <td>${r.market_cap ? pct((r.total_volume / r.market_cap) * 100, 2) : "—"}</td></tr>`).join("")}</table></div>`;
  h += `<div class="card"><h3>${esc(L.evidence)}</h3>` +
    d.evidence.map((e) => `<div class="small">· <a href="${esc(e.url)}" target="_blank" rel="noopener">${esc(e.label)}</a></div>`).join("") +
    (d.errors.length ? `<h3 style="margin-top:18px">${esc(L.errors)}</h3>` + d.errors.map((e) => `<div class="small err">· ${esc(e)}</div>`).join("") : "") + "</div>";
  $("#report").innerHTML = h;
  if (d.prices) drawChart(d.prices);
  $("#copy").onclick = async (e) => { await navigator.clipboard.writeText(memoText(d)); e.target.textContent = L.copied; };
  $("#dl").onclick = () => {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(d, null, 2)], { type: "application/json" }));
    a.download = `tapis-${d.coin?.id || d.mint || "token"}-evidence.json`; a.click();
  };
}
function drawChart(prices) {
  const c = $("#chart"); if (!c) return; const x = c.getContext("2d");
  const v = prices.map((p) => p[1]), lo = Math.min(...v), hi = Math.max(...v), pad = (hi - lo) * 0.08 || hi * 0.01;
  x.strokeStyle = "#26332c"; x.beginPath(); x.moveTo(0, 200); x.lineTo(1000, 200); x.stroke();
  x.strokeStyle = v.at(-1) >= v[0] ? "#35d07f" : "#ff6b5e"; x.lineWidth = 2.4; x.beginPath();
  v.forEach((p, i) => { const px = (i / (v.length - 1)) * 990 + 5, py = 200 - ((p - lo + pad) / (hi - lo + 2 * pad)) * 185; i ? x.lineTo(px, py) : x.moveTo(px, py); });
  x.stroke(); x.fillStyle = "#9fb0a4"; x.font = "13px system-ui";
  x.fillText(usd(hi), 8, 16); x.fillText(usd(lo), 8, 216);
}
function paint() {
  const L = t(); document.documentElement.lang = lang;
  $("#eyebrow").textContent = L.eyebrow; $("#title").textContent = L.title;
  $("#subtitle").textContent = L.subtitle; $("#q").placeholder = L.placeholder;
  $("#go").textContent = L.go; $("#privacy").textContent = L.privacy; $("#foot").textContent = L.foot;
  $("#lang").textContent = lang === "id" ? "EN" : "ID";
  $("#examples").innerHTML = ["BONK", "SOL", "JUP", "WIF"].map((s) => `<button class="chip" data-q="${s}">${s}</button>`).join("");
  document.querySelectorAll("[data-q]").forEach((b) => b.onclick = () => { $("#q").value = b.dataset.q; run(b.dataset.q); });
  if (last) render();
}
if (typeof document !== "undefined") {
  $("#form").onsubmit = (e) => { e.preventDefault(); const q = $("#q").value.trim(); if (q) run(q); };
  $("#lang").onclick = () => { lang = lang === "id" ? "en" : "id"; paint(); };
  paint();
  if (new URLSearchParams(location.search).get("lang") === "en") { lang = "en"; paint(); }
  const q = new URLSearchParams(location.search).get("q");
  if (q) { $("#q").value = q; run(q); }
}
if (typeof module !== "undefined") module.exports = { assess, dailyVolatility, tickerStats, holderStats, BASE58 };
