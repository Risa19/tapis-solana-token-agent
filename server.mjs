// Zero-dependency local server. Its only job beyond static files is to
// keep COINGECKO_API_KEY out of the browser: the key is read from the
// environment, sent as a header, and never logged or returned.
// Without a key it proxies the public API; the static build also works
// on GitHub Pages with no server at all (public rate limits apply).
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const PORT = process.env.PORT || 4173;
const KEY = process.env.COINGECKO_API_KEY || "";
// Analyst/paid keys use the pro host + x-cg-pro-api-key; demo keys set
// COINGECKO_PLAN=demo. See https://docs.coingecko.com
const DEMO = process.env.COINGECKO_PLAN === "demo";
const BASE = KEY && !DEMO ? "https://pro-api.coingecko.com/api/v3" : "https://api.coingecko.com/api/v3";
const TYPES = { ".html": "text/html", ".css": "text/css", ".js": "text/javascript", ".md": "text/markdown", ".png": "image/png", ".json": "application/json" };

createServer(async (req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/health")
    return res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ tapis: true, keyConfigured: !!KEY }));
  if (url.pathname === "/api/solana" && req.method === "POST") {
    // Read-only RPC relay with endpoint fallback (official RPC rate-limits
    // shared IPs). Allowlisted methods only — never transactions.
    let body = ""; for await (const c of req) body += c;
    let call; try { call = JSON.parse(body); } catch { return res.writeHead(400).end(); }
    if (!["getAccountInfo", "getTokenLargestAccounts", "getTokenSupply", "getHealth"].includes(call.method))
      return res.writeHead(403, { "content-type": "application/json" }).end('{"error":{"message":"method not allowed"}}');
    let last = '{"error":{"message":"all RPC endpoints unreachable"}}';
    for (const ep of [process.env.SOLANA_RPC_URL, "https://api.mainnet-beta.solana.com", "https://solana-rpc.publicnode.com"].filter(Boolean)) {
      try {
        const r = await fetch(ep, { method: "POST", headers: { "content-type": "application/json" }, body });
        const text = await r.text();
        if (r.ok && !JSON.parse(text).error) return res.writeHead(200, { "content-type": "application/json" }).end(text);
        last = text;
      } catch { /* try next endpoint */ }
    }
    return res.writeHead(200, { "content-type": "application/json" }).end(last);
  }
  if (url.pathname.startsWith("/api/coingecko/")) {
    const path = url.pathname.slice("/api/coingecko".length) + url.search;
    if (!/^\/[a-z0-9/_.\-]+(\?[^#]*)?$/i.test(path)) return res.writeHead(400).end("bad path");
    try {
      const r = await fetch(BASE + path, { headers: { accept: "application/json",
        ...(KEY ? { [DEMO ? "x-cg-demo-api-key" : "x-cg-pro-api-key"]: KEY } : {}) } });
      return res.writeHead(r.status, { "content-type": "application/json" }).end(await r.text());
    } catch { return res.writeHead(502, { "content-type": "application/json" }).end('{"error":"upstream unreachable"}'); }
  }
  const file = normalize(url.pathname === "/" ? "index.html" : url.pathname.slice(1));
  if (file.startsWith("..")) return res.writeHead(403).end();
  try {
    const body = await readFile(join(process.cwd(), file));
    res.writeHead(200, { "content-type": TYPES[extname(file)] || "application/octet-stream" }).end(body);
  } catch { res.writeHead(404).end("not found"); }
}).listen(PORT, () => console.log(`Tapis on http://localhost:${PORT} (CoinGecko key: ${KEY ? "configured" : "none — public limits"})`));
