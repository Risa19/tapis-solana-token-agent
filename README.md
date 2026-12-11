# Tapis — Solana token due-diligence agent

*Tapis* is Indonesian for a sieve. Give it a ticker or a Solana mint
address and it sieves the token before you touch it: CoinGecko market data
plus a direct onchain mint inspection, turned into a short risk memo in
which **every figure links back to the API response behind it**.

Built during the hackathon (from 11 Dec 2026) for **Long Tail: AI Agents
with CoinGecko Data** on Superteam Earn. This is the listing's idea #1,
built for a specific real user: an Indonesian free-mint and airdrop hunter
who checks unknown tokens every day and needs the answer in plain
Indonesian, with receipts — not a vibes score from a chatbot.

**Live app:** https://risa19.github.io/tapis-solana-token-agent/
**Demo video (2m08s):** https://risa19.github.io/tapis-solana-token-agent/tapis-demo.mp4
**Repo:** https://github.com/Risa19/tapis-solana-token-agent

![BONK memo, Indonesian](screenshots/bonk.png)
![SOL memo, English](screenshots/sol-en.png)

## What the agent does on its own

1. **Resolves the asset.** A mint address goes through CoinGecko's contract
   endpoint. A ticker goes through search; when several assets share the
   symbol (BONK matches four), the agent checks the highest-ranked exact
   match and shows the others so you can switch — it never silently guesses.
2. **Pulls the market picture.** Price, market cap, 24h volume and
   turnover, 7/30-day change, distance from ATH, 30-day daily volatility
   computed from the market chart, and ticker-level venue concentration and
   stale-ticker share.
3. **Inspects the mint onchain.** Mint authority, freeze authority, supply,
   decimals, token program, and — when the RPC allows it — the share held
   by the 10 largest token accounts.
4. **Finds same-category comparables** and their median turnover, so
   "thin liquidity" is judged against peers, not in a vacuum.
5. **Writes the memo.** A transparent rule book assigns points per finding
   (live mint authority +25, freeze authority +15, thin liquidity +15, …);
   the score is exactly the sum, shown flag by flag. Indonesian by default,
   English toggle, copyable memo, downloadable evidence JSON.

### Grounded by design

- **No LLM in the loop**, so no number can be hallucinated. Every metric
  carries its source; the evidence ledger links the exact CoinGecko
  endpoints and the Solscan mint page, with fetch time and Solana slot.
- **Missing data is a finding, not a fill-in.** A mint CoinGecko doesn't
  list still gets a full onchain memo plus a "not listed" flag. A
  rate-limited RPC call is reported in the memo and lowers the data
  coverage figure instead of being papered over.
- **No wallet, no signing, no funds.** Read-only RPC methods only; the
  local server allowlists them.
- A risk score is not financial advice and not a safety guarantee, and the
  UI says so.

## Run it

Zero dependencies. Node 18+ for the local server, or any static host.

```bash
# Local, with your CoinGecko key kept out of the browser:
cp .env.example .env        # put COINGECKO_API_KEY in .env (never commit it)
COINGECKO_API_KEY=... node server.mjs
# → http://localhost:4173

# No key at all (CoinGecko public limits):
node server.mjs

# Static / GitHub Pages: publish index.html, styles.css, app.js as-is.
# The app detects there is no local server and calls the public
# CoinGecko API and Solana RPC directly.

node test.mjs               # unit tests for the scoring rule book
```

Deep links work: `/?q=BONK`, `/?q=<mint address>`, `/?q=SOL&lang=en`.

## How CoinGecko API is used

CoinGecko is the market core of the product — without it there is no memo:

| Endpoint | What it drives |
|---|---|
| `GET /search` | Ticker resolution and ambiguity candidates |
| `GET /coins/solana/contract/{mint}` | Mint address → listed asset (or the "not listed" finding) |
| `GET /coins/{id}` (market data + tickers) | Price, cap, volume, turnover, ATH distance, categories, venue concentration, stale tickers |
| `GET /coins/{id}/market_chart` | 30-day chart and computed daily volatility |
| `GET /coins/categories/list` + `GET /coins/markets?category=` | Same-category comparables and median peer turnover |
| `GET /onchain/networks/solana/tokens/{mint}/top_holders` (Analyst, Beta) | Labelled top-10 holder concentration, local server with key only |

With `COINGECKO_API_KEY` set, the local server sends it as
`x-cg-pro-api-key` to the pro host (Analyst/paid) or `x-cg-demo-api-key`
when `COINGECKO_PLAN=demo`; the key never reaches the browser, logs, or
repo. Market data is attributed to CoinGecko in the header, on every
metric, under the chart, and in the footer.

## How Solana is used

Direct Solana JSON-RPC reads of the token's mint account:
`getAccountInfo` (jsonParsed — mint/freeze authority, supply, decimals,
SPL Token vs Token-2022 program, slot) and `getTokenLargestAccounts`
(account concentration, labelled honestly: accounts can be DEX pools or
exchange wallets). The official RPC is tried first with a public fallback,
because the official endpoint rate-limits shared IPs — observed live while
building this. Native SOL is handled as what it is: no SPL mint to inspect.

## Verified live (11 Dec 2026)

- **BONK by ticker, Analyst key via local server** — 4 symbol matches
  surfaced, #160 checked: risk 18/100, coverage 100%, mint + freeze
  authority revoked onchain, turnover 8.68%, 100 tracked tickers, Solana
  Meme comparables, and CoinGecko `top_holders` showed the top 10 holders
  at 40.4% of supply (largest 10.6%), scored +8 for high concentration.
  The earlier public no-key run scored 10/100 at 83% coverage because the
  RPC largest-accounts call was rate-limited and reported unavailable.
  The public GitHub Pages build has no key, so the Analyst holder feature
  runs only through the local server with `COINGECKO_API_KEY` in its
  environment.
- **BONK by mint address** — resolved via the contract endpoint to the
  same memo.
- **SOL (English)** — risk 5/100, coverage 100%, native-asset handling.

## Honest limits / next

- Holder concentration: when the local server runs with an Analyst key,
  the memo uses CoinGecko's onchain `top_holders` endpoint (Beta) and
  prefers it over raw RPC token accounts; the public static build keeps
  the RPC largest-accounts check. Verified live 11 Dec 2026 (BONK top 10
  = 40.4%). Pool-level DEX liquidity is still next.
- The rule book is deliberately simple and fully visible in `app.js`
  (`assess()`); thresholds are judgement calls, not backtested alpha.
- Public CoinGecko limits mean a few checks per minute without a key;
  429s are surfaced with instructions, never retried into a ban.

## Files

`index.html` · `styles.css` · `app.js` (agent + rule book + UI, ID/EN) ·
`server.mjs` (zero-dep local server, key-safe proxy, read-only RPC relay) ·
`test.mjs` · `.env.example` · `screenshots/`

Market data provided by [CoinGecko API](https://www.coingecko.com/en/api).
