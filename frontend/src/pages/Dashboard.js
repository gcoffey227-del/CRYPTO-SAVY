import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Star, Loader2, TrendingUp, TrendingDown, Zap } from "lucide-react";
import api from "@/lib/api";
import { Sparkline } from "@/components/Sparkline";
import { fmtPrice, fmtCap, pctColor, signalColor } from "@/lib/format";

export default function Dashboard() {
  const [coins, setCoins] = useState(null);
  const [watch, setWatch] = useState([]);
  const [trending, setTrending] = useState([]);
  const nav = useNavigate();

  const load = () => api.get("/market/coins").then((r) => setCoins(r.data));
  useEffect(() => {
    load();
    api.get("/auth/me").then((r) => setWatch(r.data.watchlist || []));
    api.get("/trending").then((r) => setTrending(r.data || []));
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  const toggle = async (e, id) => {
    e.stopPropagation();
    const { data } = await api.post("/watchlist/toggle", { coin_id: id });
    setWatch(data.watchlist);
  };

  if (!coins) return <Center />;

  const gainers = [...coins].sort((a, b) => b.change_24h - a.change_24h).slice(0, 3);
  const topSurge = [...coins].sort((a, b) => b.indicators.surge_score - a.indicators.surge_score)[0];

  return (
    <div className="fade-up">
      <div className="flex items-center gap-3">
        <span className="live-dot h-2.5 w-2.5 rounded-full bg-surge-up" />
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Live market · top 30</span>
      </div>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">Market Desk</h1>
      <p className="mt-2 text-muted-foreground">Real-time prices with technical surge signals on every coin.</p>

      <div className="mt-8 grid gap-4 md:grid-cols-3">
        <StatCard title="Top Surge Signal" icon={Zap} accent="#EAB308">
          <div className="flex items-center gap-3">
            <img src={topSurge.image} alt="" className="h-8 w-8" />
            <div>
              <div className="font-heading text-xl font-bold">{topSurge.symbol}</div>
              <div className={`font-num text-sm ${signalColor(topSurge.indicators.signal).text}`}>
                {topSurge.indicators.signal} · {topSurge.indicators.surge_score}/100
              </div>
            </div>
          </div>
        </StatCard>
        {gainers.map((g, i) => i === 0 && (
          <StatCard key={g.id} title="Biggest 24h Gainer" icon={TrendingUp} accent="#00FF66">
            <div className="flex items-center gap-3">
              <img src={g.image} alt="" className="h-8 w-8" />
              <div>
                <div className="font-heading text-xl font-bold">{g.symbol}</div>
                <div className="font-num text-sm text-surge-up">+{g.change_24h}%</div>
              </div>
            </div>
          </StatCard>
        ))}
        <StatCard title="Coins Tracked" icon={TrendingDown} accent="#00F0FF">
          <div className="font-heading text-3xl font-black">{coins.length}</div>
          <div className="text-xs text-muted-foreground">refreshing every 60s</div>
        </StatCard>
      </div>

      <div className="mt-8 overflow-hidden rounded-xl border border-border/60 bg-card" data-testid="coins-table">
        <div className="grid grid-cols-12 gap-2 border-b border-border/60 px-6 py-3 text-xs uppercase tracking-wider text-muted-foreground">
          <div className="col-span-4 sm:col-span-3">Asset</div>
          <div className="col-span-3 sm:col-span-2 text-right">Price</div>
          <div className="hidden text-right sm:col-span-1 sm:block">1h</div>
          <div className="col-span-2 text-right">24h</div>
          <div className="hidden sm:col-span-2 sm:block">7d chart</div>
          <div className="col-span-3 sm:col-span-2 text-right">Signal</div>
        </div>
        {coins.map((c) => {
          const sig = signalColor(c.indicators.signal);
          return (
            <div key={c.id} onClick={() => nav(`/coin/${c.id}`)} data-testid={`coin-row-${c.id}`}
              className="grid cursor-pointer grid-cols-12 items-center gap-2 border-b border-border/40 px-6 py-3.5 transition-colors hover:bg-white/5">
              <div className="col-span-4 flex items-center gap-3 sm:col-span-3">
                <button data-testid={`watch-${c.id}`} onClick={(e) => toggle(e, c.id)}
                  className="text-muted-foreground transition-colors hover:text-surge-gold">
                  <Star className="h-4 w-4" fill={watch.includes(c.id) ? "#EAB308" : "none"}
                    stroke={watch.includes(c.id) ? "#EAB308" : "currentColor"} />
                </button>
                <img src={c.image} alt="" className="h-7 w-7" />
                <div className="min-w-0">
                  <div className="truncate font-medium">{c.symbol}</div>
                  <div className="truncate text-xs text-muted-foreground">#{c.market_cap_rank} · {fmtCap(c.market_cap)}</div>
                </div>
              </div>
              <div className="col-span-3 text-right font-num text-sm sm:col-span-2">{fmtPrice(c.price)}</div>
              <div className={`hidden text-right font-num text-sm sm:col-span-1 sm:block ${pctColor(c.change_1h)}`}>{c.change_1h}%</div>
              <div className={`col-span-2 text-right font-num text-sm ${pctColor(c.change_24h)}`}>{c.change_24h}%</div>
              <div className="hidden sm:col-span-2 sm:block">
                <Sparkline data={c.sparkline} up={c.change_7d >= 0} />
              </div>
              <div className="col-span-3 flex justify-end sm:col-span-2">
                <span className={`rounded-full border px-2.5 py-1 text-[11px] font-num ${sig.bg} ${sig.border} ${sig.text}`}>
                  {c.indicators.surge_score}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function StatCard({ title, icon: Icon, accent, children }) {
  return (
    <div className="rounded-xl border border-border/60 bg-card p-6 transition-transform hover:-translate-y-0.5">
      <div className="mb-4 flex items-center justify-between">
        <span className="text-xs uppercase tracking-wider text-muted-foreground">{title}</span>
        <Icon className="h-4 w-4" style={{ color: accent }} />
      </div>
      {children}
    </div>
  );
}

export function Center() {
  return <div className="grid h-[60vh] place-items-center"><Loader2 className="h-8 w-8 animate-spin text-surge-gold" /></div>;
}
