import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Globe, Gauge, Layers, Landmark, Flame } from "lucide-react";
import api from "@/lib/api";
import { pctColor } from "@/lib/format";
import { fmtBig } from "@/lib/sizing";
import { Center } from "@/pages/Dashboard";

function fgColor(v) {
  if (v == null) return "#8A8A93";
  if (v >= 75) return "#00FF66";
  if (v >= 55) return "#a3e635";
  if (v >= 45) return "#EAB308";
  if (v >= 25) return "#fb923c";
  return "#FF3366";
}

export default function Macro() {
  const [data, setData] = useState(null);
  const [trending, setTrending] = useState([]);
  const nav = useNavigate();

  useEffect(() => {
    api.get("/macro").then((r) => setData(r.data));
    api.get("/trending").then((r) => setTrending(r.data));
  }, []);

  if (!data) return <Center />;
  const m = data.market || {};
  const fg = m.fear_greed;

  return (
    <div className="fade-up">
      <div className="flex items-center gap-3">
        <Globe className="h-5 w-5 text-surge-info" />
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Macro · derivatives · ETFs</span>
      </div>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">Macro & Flows</h1>

      {/* Bento stats */}
      <div className="mt-8 grid gap-4 md:grid-cols-4">
        <Stat title="Total Market Cap" value={fmtBig(m.total_market_cap)} sub={`${m.market_cap_change_24h ?? 0}% 24h`} subCls={pctColor(m.market_cap_change_24h)} />
        <Stat title="24h Volume" value={fmtBig(m.total_volume)} sub={`${m.active_coins ?? "—"} active coins`} />
        <Stat title="BTC Dominance" value={`${m.btc_dominance ?? "—"}%`} sub={`ETH ${m.eth_dominance ?? "—"}%`} />
        <div className="rounded-xl border border-border/60 bg-card p-6" data-testid="fear-greed">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Fear & Greed</span>
            <Gauge className="h-4 w-4" style={{ color: fgColor(fg) }} />
          </div>
          <div className="flex items-end gap-3">
            <span className="font-num text-4xl font-bold" style={{ color: fgColor(fg) }}>{fg ?? "—"}</span>
            <span className="mb-1 text-sm" style={{ color: fgColor(fg) }}>{m.fear_greed_label ?? ""}</span>
          </div>
          <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/5">
            <div className="h-full rounded-full" style={{ width: `${fg ?? 0}%`, background: fgColor(fg) }} />
          </div>
        </div>
      </div>

      {/* Trending */}
      <div className="mt-10 flex items-center gap-2">
        <Flame className="h-5 w-5 text-surge-gold" />
        <h2 className="font-heading text-lg font-bold">Trending now</h2>
        <span className="text-xs text-muted-foreground">(social & search buzz)</span>
      </div>
      <div className="mt-4 flex gap-3 overflow-x-auto pb-2" data-testid="trending-row">
        {trending.map((t) => (
          <button key={t.id} onClick={() => nav(`/coin/${t.id}`)} data-testid={`trend-${t.id}`}
            className="flex min-w-[180px] items-center gap-3 rounded-xl border border-border/60 bg-card p-4 text-left transition-colors hover:border-white/20">
            <span className="font-num text-sm text-surge-gold">#{t.buzz_rank}</span>
            {t.thumb && <img src={t.thumb} alt="" className="h-8 w-8 rounded-full" />}
            <div className="min-w-0">
              <div className="truncate font-medium">{t.symbol}</div>
              <div className={`font-num text-xs ${pctColor(t.change_24h)}`}>{t.change_24h != null ? `${t.change_24h}%` : "—"}</div>
            </div>
          </button>
        ))}
      </div>

      {/* Derivatives */}
      <div className="mt-10 flex items-center gap-2">
        <Layers className="h-5 w-5 text-surge-info" />
        <h2 className="font-heading text-lg font-bold">Perpetual funding & open interest</h2>
      </div>
      <div className="mt-4 overflow-hidden rounded-xl border border-border/60 bg-card" data-testid="derivatives-table">
        <div className="grid grid-cols-5 gap-2 border-b border-border/60 px-6 py-3 text-xs uppercase tracking-wider text-muted-foreground">
          <div>Asset</div><div className="text-right">Avg funding</div><div className="text-right">Open interest</div><div className="text-right">24h volume</div><div className="text-right">Bias</div>
        </div>
        {data.derivatives.length === 0 && <div className="px-6 py-4 text-sm text-muted-foreground">Loading derivatives…</div>}
        {data.derivatives.map((d) => (
          <div key={d.symbol} className="grid grid-cols-5 items-center gap-2 border-b border-border/40 px-6 py-3">
            <div className="font-medium">{d.symbol}</div>
            <div className={`text-right font-num text-sm ${d.avg_funding >= 0 ? "text-surge-up" : "text-surge-down"}`}>{d.avg_funding}%</div>
            <div className="text-right font-num text-sm">{fmtBig(d.open_interest)}</div>
            <div className="text-right font-num text-sm">{fmtBig(d.volume_24h)}</div>
            <div className="text-right text-xs text-muted-foreground">{d.bias}</div>
          </div>
        ))}
      </div>

      {/* ETFs */}
      <div className="mt-10 flex items-center gap-2">
        <Landmark className="h-5 w-5 text-surge-gold" />
        <h2 className="font-heading text-lg font-bold">Crypto ETFs</h2>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="etf-grid">
        {data.etfs.map((e) => (
          <div key={e.ticker} className="rounded-xl border border-border/60 bg-card p-5">
            <div className="flex items-center justify-between">
              <span className="font-heading text-lg font-bold">{e.ticker}</span>
              <span className={`font-num text-sm ${pctColor(e.underlying_change_24h)}`}>{e.underlying_change_24h}%</span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">{e.name}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <span className="rounded-full border border-border bg-white/5 px-2 py-0.5 text-[11px]">{e.type}</span>
              <span className="rounded-full border border-border bg-white/5 px-2 py-0.5 text-[11px]">{e.expense}</span>
            </div>
            <div className="mt-3 text-xs" style={{ color: e.flow_bias === "inflow tailwind" ? "#00FF66" : e.flow_bias === "outflow pressure" ? "#FF3366" : "#8A8A93" }}>
              {e.flow_bias}
            </div>
          </div>
        ))}
      </div>

      <p className="mt-8 text-xs text-muted-foreground">
        ETF flow bias is derived from underlying momentum (qualitative). Live derivatives & macro via CoinGecko / alternative.me.
      </p>
    </div>
  );
}

function Stat({ title, value, sub, subCls = "text-muted-foreground" }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-6">
      <span className="text-xs uppercase tracking-wider text-muted-foreground">{title}</span>
      <div className="mt-2 font-num text-2xl font-bold">{value}</div>
      <div className={`mt-1 font-num text-xs ${subCls}`}>{sub}</div>
    </div>
  );
}
