# SURGE.ai — Real-Time Crypto Predictions Advisor

## Original Problem Statement
Real-time crypto predictions advisor with insights on what's likely to surge, based on
real-time data (Robinhood/Coinbase style). User trades the 15-minute and 1-hour timeframes
and specifically follows BTC, ETH, HYPE, DOGE. Wants a team of AI chart-reading experts to
talk to, and a cautious mode that only surfaces high-conviction calls.

## Architecture
- **Frontend**: React 19, Tailwind, Recharts, framer-motion. Dark "trading desk" theme
  (Chivo / IBM Plex Sans / JetBrains Mono).
- **Backend**: FastAPI + MongoDB (motor). JWT auth (httpOnly cookie + bearer).
- **Data**: CoinGecko free API. Background refresher (`refresh_loop`) keeps caches warm;
  endpoints serve cached data instantly. Retry+backoff + stale fallback for 429s.
- **AI**: Emergent LLM key via emergentintegrations, model `openai/gpt-5.4`.

## Core Features Implemented (2026-06)
- JWT auth (register/login/logout/me). Seeded demo account trader@surge.ai / surge123.
- **Dashboard**: top-50 live market, prices, 1h/24h changes, sparklines, composite surge score.
- **Live Signals** (`/signals`): 15m & 1h surge-probability % for BTC, ETH, HYPE, DOGE, with
  RSI/momentum/last-candle metrics, expected move, reasoning. **Cautious Mode** gates to ≥72%
  conviction ("TAKE" vs "WAIT").
- **Predictions**: technical surge ranking of all coins + AI market brief (LLM).
- **Expert Team** (`/experts`): 4 specialist AI analysts (Surge, Technician, Momentum, Sentinel),
  chat grounded in live market data, per-user history in Mongo.
- **Coin Detail**: 7-day chart + full technical indicator panel.

## Known Limitations
- AI features (Predictions brief, Expert chat) require Emergent Universal Key balance.
  Current key budget is nearly exhausted → AI falls back gracefully to technical-only output.
- CoinGecko free tier is rate-limited; mitigated with background caching.

## Backlog / Next
- P1: WebSocket/live-tick updates; per-coin price alerts (email/push).
- P1: Add own CoinGecko API key or Coinbase/Robinhood keys for higher rate limits & finer candles.
- P2: Backtesting of surge-score accuracy; user-configurable watchlist on Live Signals.
- P2: Streaming (SSE) expert chat responses.
