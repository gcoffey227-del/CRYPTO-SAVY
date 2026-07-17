import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { ArrowLeft, MessageSquare } from "lucide-react";
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import api from "@/lib/api";
import { fmtPrice, fmtCap, pctColor, signalColor } from "@/lib/format";
import { Center } from "@/pages/Dashboard";

export default function CoinDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => { api.get(`/market/coin/${id}`).then((r) => setData(r.data)); }, [id]);
  if (!data || !data.base) return <Center />;

  const c = data.base;
  const ind = c.indicators;
  const sig = signalColor(ind.signal);
  const up = c.change_7d >= 0;
  const chart = data.chart.map((p) => ({ t: p.t, p: p.p }));

  return (
    <div className="fade-up">
      <button data-testid="coin-back" onClick={() => nav(-1)}
        className="mb-6 flex items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-white">
        <ArrowLeft className="h-4 w-4" /> Back
      </button>

      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img src={c.image} alt="" className="h-14 w-14" />
          <div>
            <h1 className="font-heading text-3xl font-black">{c.name} <span className="text-muted-foreground">{c.symbol}</span></h1>
            <div className="text-sm text-muted-foreground">Rank #{c.market_cap_rank} · {fmtCap(c.market_cap)} mkt cap</div>
          </div>
        </div>
        <div className="text-right">
          <div className="font-num text-4xl font-bold">{fmtPrice(c.price)}</div>
          <div className={`font-num text-sm ${pctColor(c.change_24h)}`}>{c.change_24h}% (24h)</div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-border/60 bg-card p-6 lg:col-span-2" data-testid="price-chart">
          <div className="mb-4 flex items-center justify-between">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">7-day price</span>
            <span className={`rounded-full border px-3 py-1 text-xs font-num ${sig.bg} ${sig.border} ${sig.text}`}>
              {ind.signal} · {ind.surge_score}/100
            </span>
          </div>
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={chart} margin={{ left: 0, right: 0, top: 10, bottom: 0 }}>
              <defs>
                <linearGradient id="cg" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={up ? "#00FF66" : "#FF3366"} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={up ? "#00FF66" : "#FF3366"} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="t" hide />
              <YAxis domain={["dataMin", "dataMax"]} hide />
              <Tooltip
                contentStyle={{ background: "#0A0A0E", border: "1px solid #27272A", borderRadius: 8, fontFamily: "JetBrains Mono" }}
                labelFormatter={(t) => new Date(t).toLocaleString()}
                formatter={(v) => [fmtPrice(v), "Price"]} />
              <Area type="monotone" dataKey="p" stroke={up ? "#00FF66" : "#FF3366"} strokeWidth={2} fill="url(#cg)" />
            </AreaChart>
          </ResponsiveContainer>
        </div>

        <div className="space-y-4">
          <div className="rounded-xl border border-border/60 bg-card p-6" data-testid="indicators-panel">
            <span className="text-xs uppercase tracking-wider text-muted-foreground">Technical indicators</span>
            <div className="mt-4 space-y-3">
              <Row label="Surge score" value={`${ind.surge_score}/100`} color={sig.dot} />
              <Row label="RSI (14)" value={ind.rsi} />
              <Row label="Momentum" value={`${ind.momentum}%`} color={ind.momentum >= 0 ? "#00FF66" : "#FF3366"} />
              <Row label="Volatility" value={`${ind.volatility}%`} />
              <Row label="SMA trend" value={ind.sma_signal} color={ind.sma_signal === "bullish" ? "#00FF66" : "#FF3366"} />
              <Row label="1h change" value={`${c.change_1h}%`} color={c.change_1h >= 0 ? "#00FF66" : "#FF3366"} />
              <Row label="7d change" value={`${c.change_7d}%`} color={c.change_7d >= 0 ? "#00FF66" : "#FF3366"} />
            </div>
          </div>
          <button data-testid="ask-expert-btn" onClick={() => nav("/experts")}
            className="flex w-full items-center justify-center gap-2 rounded-full bg-surge-gold py-3 font-heading font-bold text-black transition-transform hover:scale-[1.02]">
            <MessageSquare className="h-4 w-4" /> Ask an expert about {c.symbol}
          </button>
        </div>
      </div>
    </div>
  );
}

function Row({ label, value, color }) {
  return (
    <div className="flex items-center justify-between border-b border-border/40 pb-2 last:border-0">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="font-num text-sm" style={color ? { color } : {}}>{value}</span>
    </div>
  );
}
