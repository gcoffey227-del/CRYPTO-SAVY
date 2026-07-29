"""Market data (CoinGecko) + technical indicator computation."""
import time
import asyncio
import httpx
import numpy as np

CG_BASE = "https://api.coingecko.com/api/v3"

_cache = {"coins": {"ts": 0, "data": None}}
CACHE_TTL = 60  # seconds


async def _get(path: str, params: dict, retries: int = 3):
    delay = 1.0
    last_exc = None
    async with httpx.AsyncClient(timeout=20, headers={"accept": "application/json"}) as c:
        for _ in range(retries):
            try:
                r = await c.get(f"{CG_BASE}{path}", params=params)
                if r.status_code == 429 or r.status_code >= 500:
                    last_exc = httpx.HTTPStatusError("rate/5xx", request=r.request, response=r)
                    await asyncio.sleep(delay)
                    delay = min(delay * 2.0, 6.0)
                    continue
                r.raise_for_status()
                return r.json()
            except httpx.TransportError as e:
                last_exc = e
                await asyncio.sleep(delay)
                delay = min(delay * 2.0, 6.0)
    raise last_exc


def _rsi(prices, period=14):
    if len(prices) < period + 1:
        return 50.0
    deltas = np.diff(prices)
    seed = deltas[:period]
    up = seed[seed > 0].sum() / period
    down = -seed[seed < 0].sum() / period
    rs = up / down if down != 0 else 100
    rsi = 100 - 100 / (1 + rs)
    for d in deltas[period:]:
        up = (up * (period - 1) + max(d, 0)) / period
        down = (down * (period - 1) + max(-d, 0)) / period
        rs = up / down if down != 0 else 100
        rsi = 100 - 100 / (1 + rs)
    return round(float(rsi), 1)


def compute_indicators(sparkline, ch1h, ch24h, ch7d):
    """Return a dict of technical indicators + composite surge score (0-100)."""
    prices = np.array(sparkline, dtype=float) if sparkline else np.array([])
    ch1h = ch1h or 0.0
    ch24h = ch24h or 0.0
    ch7d = ch7d or 0.0

    if len(prices) < 20:
        return {
            "rsi": 50.0, "momentum": 0.0, "trend": "neutral",
            "volatility": 0.0, "sma_signal": "flat",
            "surge_score": 50, "signal": "HOLD",
        }

    rsi = _rsi(prices)
    returns = np.diff(prices) / prices[:-1]
    volatility = round(float(np.std(returns) * 100), 2)
    sma_fast = float(np.mean(prices[-12:]))
    sma_slow = float(np.mean(prices[-48:]))
    sma_signal = "bullish" if sma_fast > sma_slow else "bearish"
    momentum = round(float((prices[-1] - prices[-24]) / prices[-24] * 100), 2) if len(prices) >= 24 else round(ch24h, 2)

    # Composite surge score
    score = 50.0
    score += np.clip(ch24h, -20, 20) * 1.2
    score += np.clip(ch1h, -10, 10) * 1.5
    score += np.clip(ch7d, -30, 30) * 0.3
    score += 12 if sma_signal == "bullish" else -12
    if rsi < 30:
        score += 10  # oversold bounce potential
    elif rsi > 72:
        score -= 8   # overbought
    elif 45 <= rsi <= 65:
        score += 6   # healthy uptrend room
    score += np.clip(momentum, -15, 15) * 0.6
    score = int(np.clip(round(score), 1, 99))

    if score >= 70:
        signal = "STRONG SURGE"
    elif score >= 58:
        signal = "SURGE WATCH"
    elif score >= 45:
        signal = "HOLD"
    elif score >= 32:
        signal = "COOLING"
    else:
        signal = "PULLBACK RISK"

    trend = "up" if momentum > 1 else "down" if momentum < -1 else "neutral"

    return {
        "rsi": rsi, "momentum": momentum, "trend": trend,
        "volatility": volatility, "sma_signal": sma_signal,
        "surge_score": score, "signal": signal,
    }


async def fetch_coins(force=False):
    now = time.time()
    if not force and _cache["coins"]["data"] and now - _cache["coins"]["ts"] < CACHE_TTL:
        return _cache["coins"]["data"]

    try:
        raw = await _get("/coins/markets", {
            "vs_currency": "usd",
            "order": "market_cap_desc",
            "per_page": 50,
            "page": 1,
            "sparkline": "true",
            "price_change_percentage": "1h,24h,7d",
        })
    except Exception:
        if _cache["coins"]["data"]:
            return _cache["coins"]["data"]  # serve stale on failure
        raise

    coins = []
    for c in raw:
        spark = (c.get("sparkline_in_7d") or {}).get("price", [])
        ind = compute_indicators(
            spark,
            c.get("price_change_percentage_1h_in_currency"),
            c.get("price_change_percentage_24h_in_currency"),
            c.get("price_change_percentage_7d_in_currency"),
        )
        coins.append({
            "id": c["id"],
            "symbol": c["symbol"].upper(),
            "name": c["name"],
            "image": c["image"],
            "price": c["current_price"],
            "market_cap": c["market_cap"],
            "market_cap_rank": c["market_cap_rank"],
            "volume": c.get("total_volume"),
            "change_1h": round(c.get("price_change_percentage_1h_in_currency") or 0, 2),
            "change_24h": round(c.get("price_change_percentage_24h_in_currency") or 0, 2),
            "change_7d": round(c.get("price_change_percentage_7d_in_currency") or 0, 2),
            "sparkline": [round(p, 4) for p in spark[-72:]],
            "indicators": ind,
        })

    _cache["coins"] = {"ts": now, "data": coins}
    return coins


FOCUS = {
    "bitcoin": "BTC",
    "ethereum": "ETH",
    "solana": "SOL",
    "ripple": "XRP",
    "dogecoin": "DOGE",
    "binancecoin": "BNB",
    "hyperliquid": "HYPE",
}
_intra_cache = {"ts": 0, "data": None}


def _tf_prediction(prices, minutes):
    arr = np.array(prices, dtype=float)
    if len(arr) < 8:
        return None
    n = len(arr)
    rsi = _rsi(arr, min(14, max(2, n // 3)))
    rets = np.diff(arr) / arr[:-1]
    vol = float(np.std(rets) * 100)
    last = arr[-1]

    # step change (one bucket) and short momentum (last ~4 buckets)
    step_chg = float((arr[-1] - arr[-2]) / arr[-2] * 100)
    k = min(4, n - 1)
    mom = float((arr[-1] - arr[-1 - k]) / arr[-1 - k] * 100)
    # acceleration: is the recent slope steeper than earlier?
    half = n // 2
    early = float((arr[half] - arr[0]) / arr[0] * 100)
    late = float((arr[-1] - arr[half]) / arr[half] * 100)
    accel = late - early

    prob = 50.0
    prob += np.clip(mom, -6, 6) * 3.2
    prob += np.clip(step_chg, -3, 3) * 2.5
    prob += np.clip(accel, -5, 5) * 2.0
    if rsi < 32:
        prob += 8
    elif rsi > 70:
        prob -= 10
    elif 48 <= rsi <= 66:
        prob += 5
    prob = int(np.clip(round(prob), 5, 95))

    direction = "UP" if prob >= 50 else "DOWN"
    surge_prob = prob if direction == "UP" else 100 - prob
    expected_move = round(min(vol * 1.6 + abs(mom) * 0.4, 12), 2)

    if surge_prob >= 68 and direction == "UP":
        signal, tone = "SURGE LIKELY", "up"
    elif surge_prob >= 68 and direction == "DOWN":
        signal, tone = "DROP LIKELY", "down"
    elif surge_prob >= 56:
        signal, tone = ("LEAN UP" if direction == "UP" else "LEAN DOWN"), (direction.lower())
    else:
        signal, tone = "CHOPPY / NO EDGE", "neutral"

    reason = (
        f"On the {minutes}m timeframe, price moved {mom:+.2f}% over the last {k} candles "
        f"({step_chg:+.2f}% on the latest). RSI is {rsi} and momentum is "
        f"{'accelerating' if accel > 0.2 else 'decelerating' if accel < -0.2 else 'flat'}. "
        f"Volatility ~{round(vol,2)}%. "
    )
    if signal == "SURGE LIKELY":
        reason += "Upward pressure is building — a continuation pop is the higher-probability path."
    elif signal == "DROP LIKELY":
        reason += "Sellers are in control — near-term downside is more likely than a bounce."
    elif "LEAN" in signal:
        reason += f"Slight edge {direction.lower()}, but keep size small and confirm on your chart."
    else:
        reason += "No clear directional edge right now — better to wait for a cleaner setup."

    return {
        "timeframe": f"{minutes}m",
        "prob_up": prob,
        "surge_prob": surge_prob,
        "direction": direction,
        "signal": signal,
        "tone": tone,
        "rsi": rsi,
        "momentum": round(mom, 2),
        "last_change": round(step_chg, 2),
        "volatility": round(vol, 2),
        "expected_move": expected_move,
        "reasoning": reason,
        "series": [round(x, 6) for x in arr[-40:]],
    }


async def fetch_intraday(force=False):
    now = time.time()
    if not force and _intra_cache["data"] and now - _intra_cache["ts"] < 90:
        return _intra_cache["data"]

    # Reuse the coins cache for metadata (price, image) to save API calls.
    coins = await fetch_coins()
    meta = {c["id"]: c for c in coins}
    prev = {c["id"]: c for c in (_intra_cache["data"] or [])}

    out = []
    for cid, sym in FOCUS.items():
        m = meta.get(cid, {})
        prices = []
        try:
            chart = await _get(f"/coins/{cid}/market_chart", {"vs_currency": "usd", "days": 1})
            prices = [p[1] for p in chart.get("prices", [])]
        except Exception:
            prices = []
        await asyncio.sleep(2.0)  # spread calls to respect CoinGecko rate limits

        # Fallback: use the 7d hourly sparkline from the coins list when the
        # per-coin chart is rate-limited, so predictions are never empty.
        if not prices and m.get("sparkline"):
            prices = [p for p in m["sparkline"] if p]

        if prices:
            # CoinGecko 1-day chart returns ~5-minute buckets. Downsample per
            # timeframe, but never below the 8-point minimum needed to predict.
            def _bucket(step):
                s = prices[::step]
                return s if len(s) >= 8 else prices[-max(8 * step // 3, 8):]
            p15 = _bucket(3)
            p30 = _bucket(6)
            p45 = _bucket(9)
            p60 = _bucket(12)
            preds = {
                "15m": _tf_prediction(p15, 15),
                "30m": _tf_prediction(p30, 30),
                "45m": _tf_prediction(p45, 45),
                "60m": _tf_prediction(p60, 60),
            }
        elif cid in prev:
            preds = prev[cid]["predictions"]  # keep last good predictions on failure
        else:
            preds = {"15m": None, "30m": None, "45m": None, "60m": None}

        out.append({
            "id": cid,
            "symbol": sym,
            "name": m.get("name", prev.get(cid, {}).get("name", sym)),
            "image": m.get("image", prev.get(cid, {}).get("image")),
            "price": m.get("price", prev.get(cid, {}).get("price")),
            "change_1h": round(m.get("change_1h", 0) or 0, 2),
            "change_24h": round(m.get("change_24h", 0) or 0, 2),
            "predictions": preds,
        })

    # If any coin failed to produce predictions, cache briefly so it self-heals.
    complete = all(c["predictions"]["15m"] for c in out)
    _intra_cache.update({"ts": now if complete else now - 75, "data": out})
    return out


async def fetch_coin_detail(coin_id: str):
    coins = await fetch_coins()
    base = next((c for c in coins if c["id"] == coin_id), None)
    try:
        chart = await _get(f"/coins/{coin_id}/market_chart", {"vs_currency": "usd", "days": 7})
        prices = [{"t": int(p[0]), "p": round(p[1], 4)} for p in chart.get("prices", [])]
    except Exception:
        prices = []
    return {"base": base, "chart": prices}


async def coins_cached():
    if _cache["coins"]["data"]:
        return _cache["coins"]["data"]
    try:
        return await fetch_coins()
    except Exception:
        return []


async def intraday_cached():
    if _intra_cache["data"]:
        return _intra_cache["data"]
    try:
        return await fetch_intraday()
    except Exception:
        return []


# ---------------- Macro / Derivatives / Trending ----------------
_macro_cache = {"ts": 0, "data": None}
_deriv_cache = {"ts": 0, "data": None}
_trend_cache = {"ts": 0, "data": None}
DERIV_TARGETS = {"BTC", "ETH", "SOL", "XRP", "DOGE"}


async def fetch_macro(force=False):
    now = time.time()
    if not force and _macro_cache["data"] and now - _macro_cache["ts"] < 300:
        return _macro_cache["data"]
    macro = dict(_macro_cache["data"] or {})
    try:
        g = await _get("/global", {})
        d = g.get("data", {})
        mcp = d.get("market_cap_percentage", {})
        macro.update({
            "total_market_cap": d.get("total_market_cap", {}).get("usd"),
            "total_volume": d.get("total_volume", {}).get("usd"),
            "market_cap_change_24h": round(d.get("market_cap_change_percentage_24h_usd", 0) or 0, 2),
            "btc_dominance": round(mcp.get("btc", 0) or 0, 2),
            "eth_dominance": round(mcp.get("eth", 0) or 0, 2),
            "active_coins": d.get("active_cryptocurrencies"),
        })
    except Exception:
        pass
    try:
        async with httpx.AsyncClient(timeout=12) as c:
            r = await c.get("https://api.alternative.me/fng/", params={"limit": 1})
            fng = r.json()["data"][0]
            macro["fear_greed"] = int(fng["value"])
            macro["fear_greed_label"] = fng["value_classification"]
    except Exception:
        macro.setdefault("fear_greed", None)
        macro.setdefault("fear_greed_label", None)
    if macro:
        _macro_cache.update({"ts": now, "data": macro})
    return macro


def _f(x, default=0.0):
    try:
        return float(x)
    except (TypeError, ValueError):
        return default


async def fetch_derivatives(force=False):
    now = time.time()
    if not force and _deriv_cache["data"] and now - _deriv_cache["ts"] < 180:
        return _deriv_cache["data"]
    try:
        data = await _get("/derivatives", {})
    except Exception:
        return _deriv_cache["data"] or []

    agg = {}
    for it in data:
        if it.get("contract_type") != "perpetual":
            continue
        idx = (it.get("index_id") or "").upper()
        if idx not in DERIV_TARGETS:
            continue
        a = agg.setdefault(idx, {"fr": [], "oi": 0.0, "vol": 0.0, "n": 0, "price": None})
        fr = it.get("funding_rate")
        if fr is not None:
            a["fr"].append(_f(fr))
        a["oi"] += _f(it.get("open_interest"))
        a["vol"] += _f(it.get("volume_24h"))
        a["n"] += 1
        if a["price"] is None and it.get("price"):
            a["price"] = _f(it.get("price"))

    out = []
    for sym, a in agg.items():
        avg_fr = round(sum(a["fr"]) / len(a["fr"]), 4) if a["fr"] else 0.0
        out.append({
            "symbol": sym,
            "avg_funding": avg_fr,
            "open_interest": round(a["oi"]),
            "volume_24h": round(a["vol"]),
            "markets": a["n"],
            "price": a["price"],
            "bias": "Longs crowded" if avg_fr > 0.005 else "Shorts crowded" if avg_fr < -0.005 else "Balanced",
        })
    out.sort(key=lambda x: x["open_interest"], reverse=True)
    _deriv_cache.update({"ts": now, "data": out})
    return out


async def fetch_trending(force=False):
    now = time.time()
    if not force and _trend_cache["data"] and now - _trend_cache["ts"] < 300:
        return _trend_cache["data"]
    try:
        data = await _get("/search/trending", {})
    except Exception:
        return _trend_cache["data"] or []
    out = []
    for i, c in enumerate(data.get("coins", [])[:12]):
        it = c.get("item", {})
        d = it.get("data", {})
        chg = (d.get("price_change_percentage_24h") or {}).get("usd")
        out.append({
            "id": it.get("id"),
            "name": it.get("name"),
            "symbol": (it.get("symbol") or "").upper(),
            "thumb": it.get("large") or it.get("thumb"),
            "rank": it.get("market_cap_rank"),
            "buzz_rank": i + 1,
            "change_24h": round(chg, 2) if chg is not None else None,
            "sparkline": d.get("sparkline"),
        })
    _trend_cache.update({"ts": now, "data": out})
    return out


async def macro_cached():
    return _macro_cache["data"] or await fetch_macro()


async def deriv_cached():
    return _deriv_cache["data"] if _deriv_cache["data"] is not None else await fetch_derivatives()


async def trending_cached():
    return _trend_cache["data"] if _trend_cache["data"] is not None else await fetch_trending()


_news_cache = {"ts": 0, "data": None}


async def fetch_news(force=False):
    now = time.time()
    if not force and _news_cache["data"] and now - _news_cache["ts"] < 300:
        return _news_cache["data"]
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get("https://min-api.cryptocompare.com/data/v2/news/",
                            params={"lang": "EN"})
            items = r.json().get("Data", [])
    except Exception:
        return _news_cache["data"] or []
    out = []
    for it in items[:24]:
        out.append({
            "id": str(it.get("id")),
            "title": it.get("title"),
            "url": it.get("url"),
            "source": (it.get("source_info") or {}).get("name") or it.get("source"),
            "image": it.get("imageurl"),
            "published_on": it.get("published_on"),
            "categories": (it.get("categories") or "").split("|")[:3],
            "body": (it.get("body") or "")[:220],
        })
    _news_cache.update({"ts": now, "data": out})
    return out


async def news_cached():
    return _news_cache["data"] if _news_cache["data"] is not None else await fetch_news()


async def refresh_loop():
    """Keep caches warm in the background so user requests never block on CoinGecko."""
    while True:
        for fn in (fetch_coins, fetch_macro, fetch_derivatives, fetch_trending, fetch_news, fetch_intraday):
            try:
                await fn(force=True)
            except Exception:
                pass
            await asyncio.sleep(9)
        await asyncio.sleep(6)
