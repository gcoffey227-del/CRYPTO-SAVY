import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Radar, Sparkles, Loader2 } from "lucide-react";
import api from "@/lib/api";
import { Sparkline } from "@/components/Sparkline";
import { fmtPrice, pctColor, signalColor } from "@/lib/format";
import { Center } from "@/pages/Dashboard";

export default function Predictions() {
  const [data, setData] = useState(null);
  const nav = useNavigate();

  useEffect(() => {
    api.get("/predictions").then((r) => setData(r.data));
  }, []);

  if (!data) return <Center />;

  return (
    <div className="fade-up">
      <div className="flex items-center gap-3">
        <Radar className="h-5 w-5 text-surge-gold" />
        <span className="text-xs uppercase tracking-widest text-muted-foreground">AI + Technical surge engine</span>
      </div>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">Surge Predictions</h1>

      <div className="mt-6 rounded-xl border border-surge-gold/30 bg-gradient-to-br from-surge-gold/10 to-transparent p-6" data-testid="ai-brief">
        <div className="mb-3 flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-surge-gold" />
          <span className="font-heading text-sm font-bold uppercase tracking-wider text-surge-gold">Live AI Market Brief</span>
        </div>
        <p className="whitespace-pre-line leading-relaxed text-foreground/90">{data.ai_summary}</p>
      </div>

      <h2 className="mt-10 font-heading text-lg font-bold">Top surge candidates</h2>
      <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {data.top.map((c, i) => {
          const sig = signalColor(c.indicators.signal);
          return (
            <div key={c.id} onClick={() => nav(`/coin/${c.id}`)} data-testid={`pred-card-${c.id}`}
              className="cursor-pointer rounded-xl border border-border/60 bg-card p-6 transition-all hover:-translate-y-1 hover:border-white/20"
              style={{ animationDelay: `${i * 60}ms` }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <img src={c.image} alt="" className="h-9 w-9" />
                  <div>
                    <div className="font-heading text-lg font-bold">{c.symbol}</div>
                    <div className="text-xs text-muted-foreground">{c.name}</div>
                  </div>
                </div>
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-num ${sig.bg} ${sig.border} ${sig.text}`}>
                  {c.indicators.signal}
                </span>
              </div>

              <div className="my-4"><Sparkline data={c.sparkline} up={c.change_7d >= 0} height={54} /></div>

              <div className="flex items-end justify-between">
                <div className="font-num text-xl">{fmtPrice(c.price)}</div>
                <div className="text-right">
                  <div className="font-num text-3xl font-bold" style={{ color: sig.dot }}>{c.indicators.surge_score}</div>
                  <div className="text-[10px] uppercase tracking-wider text-muted-foreground">surge score</div>
                </div>
              </div>

              <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border/40 pt-4 text-center">
                <Metric label="24h" value={`${c.change_24h}%`} cls={pctColor(c.change_24h)} />
                <Metric label="RSI" value={c.indicators.rsi} />
                <Metric label="Mom" value={`${c.indicators.momentum}%`} cls={pctColor(c.indicators.momentum)} />
              </div>
            </div>
          );
        })}
      </div>

      <h2 className="mt-10 font-heading text-lg font-bold">Full ranking</h2>
      <div className="mt-4 overflow-hidden rounded-xl border border-border/60 bg-card">
        {data.all.map((c, i) => {
          const sig = signalColor(c.indicators.signal);
          return (
            <div key={c.id} onClick={() => nav(`/coin/${c.id}`)}
              className="flex cursor-pointer items-center gap-4 border-b border-border/40 px-6 py-3 transition-colors hover:bg-white/5">
              <span className="w-6 font-num text-sm text-muted-foreground">{i + 1}</span>
              <img src={c.image} alt="" className="h-6 w-6" />
              <span className="w-16 font-medium">{c.symbol}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-white/5">
                <div className="h-full rounded-full" style={{ width: `${c.indicators.surge_score}%`, background: sig.dot }} />
              </div>
              <span className="w-10 text-right font-num text-sm" style={{ color: sig.dot }}>{c.indicators.surge_score}</span>
              <span className={`hidden w-24 text-right font-num text-xs sm:block ${sig.text}`}>{c.indicators.signal}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function Metric({ label, value, cls = "" }) {
  return (
    <div>
      <div className={`font-num text-sm ${cls}`}>{value}</div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
    </div>
  );
}
