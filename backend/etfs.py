"""Curated reference list of major crypto-linked ETFs (no external key required)."""

ETFS = [
    {"ticker": "IBIT", "name": "iShares Bitcoin Trust", "issuer": "BlackRock", "underlying": "BTC", "type": "Spot Bitcoin", "expense": "0.25%", "note": "Largest spot BTC ETF by AUM; strong institutional inflows."},
    {"ticker": "FBTC", "name": "Fidelity Wise Origin Bitcoin Fund", "issuer": "Fidelity", "underlying": "BTC", "type": "Spot Bitcoin", "expense": "0.25%", "note": "Fidelity's spot BTC vehicle; deep liquidity."},
    {"ticker": "GBTC", "name": "Grayscale Bitcoin Trust", "issuer": "Grayscale", "underlying": "BTC", "type": "Spot Bitcoin", "expense": "1.50%", "note": "Converted from trust; higher fee, steady outflows."},
    {"ticker": "ARKB", "name": "ARK 21Shares Bitcoin ETF", "issuer": "ARK / 21Shares", "underlying": "BTC", "type": "Spot Bitcoin", "expense": "0.21%", "note": "Low-fee spot BTC ETF."},
    {"ticker": "BITB", "name": "Bitwise Bitcoin ETF", "issuer": "Bitwise", "underlying": "BTC", "type": "Spot Bitcoin", "expense": "0.20%", "note": "Transparent on-chain holdings."},
    {"ticker": "ETHA", "name": "iShares Ethereum Trust", "issuer": "BlackRock", "underlying": "ETH", "type": "Spot Ethereum", "expense": "0.25%", "note": "Largest spot ETH ETF."},
    {"ticker": "FETH", "name": "Fidelity Ethereum Fund", "issuer": "Fidelity", "underlying": "ETH", "type": "Spot Ethereum", "expense": "0.25%", "note": "Fidelity's spot ETH vehicle."},
    {"ticker": "BITO", "name": "ProShares Bitcoin Strategy ETF", "issuer": "ProShares", "underlying": "BTC Futures", "type": "Futures", "expense": "0.95%", "note": "First US BTC futures ETF; tracks CME futures."},
]


def etf_bias(btc_change_24h: float, eth_change_24h: float):
    """Qualitative flow bias derived from underlying momentum."""
    out = []
    for e in ETFS:
        drv = btc_change_24h if e["underlying"].startswith("BTC") else eth_change_24h
        if drv is None:
            bias = "neutral"
        elif drv > 1.5:
            bias = "inflow tailwind"
        elif drv < -1.5:
            bias = "outflow pressure"
        else:
            bias = "neutral"
        out.append({**e, "underlying_change_24h": round(drv or 0, 2), "flow_bias": bias})
    return out
