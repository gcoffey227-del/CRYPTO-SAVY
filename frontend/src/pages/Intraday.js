import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Timer, ShieldCheck, Zap, TrendingUp, TrendingDown, Minus, MessageSquare } from "lucide-react";
import api from "@/lib/api";
import { Sparkline } from "@/components/Sparkline";
import { fmtPrice, pctColor } from "@/lib/format";
import { Center } from "@/pages/Dashboard";

const TF = [
  { key: "15m", label: "15 min", api: "15m" },
  { key: "60m", label: "1 hour", api: "60m" },
];

function toneColor(tone) {
  if (tone === "up") return "#00FF66";
  if (tone === "down") return "#FF3366";
  return "#8A8A93";
}

function verdict(pred, cautious) {
  if (!pred) return { label: "NO DATA", color: "#8A8A93", take: false, note: "" };
  const p = pred.surge_prob;
  if (cautious) {
    if (p >= 72 && pred.direction === "UP")
      return { label: "TAKE · LONG", color: "#00FF66", take: true, note: "High conviction. Enter small, tight stop." };
    if (p >= 72 && pred.direction === "DOWN")
      return { label: "TAKE · SHORT / AVOID", color: "#FF3366", take: true, note: "High conviction down. Skip longs, small short only." };
    return { label: "WAIT — not sure enough", color: "#8A8A93", take: false, note: "Below the cautious threshold. Sit this one out." };
  }
  return {
    label: pred.signal,
    color: toneColor(pred.tone),
    take: p >= 56,
    note: pred.direction === "UP" ? "Bias upward this candle." : pred.direction === "DOWN" ? "Bias downward this candle." : "No clear bias.",
  };
}

export default function Intraday() {
  const [data, setData] = useState(null);
  const [tf, setTf] = useState("15m");
  const [cautious, setCautious] = useState(true);
  const nav = useNavigate();

  const load = () => api.get("/intraday").then((r) => setData(r.data));
  useEffect(() => {
    load();
    const t = setInterval(load, 90000);
    return () => clearInterval(t);
  }, []);

  if (!data) return <Center />;

  const coins = data.coins;
  const takeCount = coins.filter((c) => verdict(c.predictions[tf], cautious).take && verdict(c.predictions[tf], cautious).color !== "#FF3366").length;

  return (
    <div className="fade-up">
      <div className="flex items-center gap-3">
        <Timer className="h-5 w-5 text-surge-gold" />
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Scalp signals · Robinhood / Coinbase style</span>
      </div>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">Live Signals</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Surge probability for <span className="text-white">BTC, ETH, HYPE & DOGE</span> on the exact timeframes you trade —
        the 15-minute and 1-hour charts.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-4">
        <div className="inline-flex rounded-full border border-border bg-card p-1" data-testid="tf-toggle">
          {TF.map((t) => (
            <button key={t.key} data-testid={`tf-${t.key}`} onClick={() => setTf(t.key)}
              className={`rounded-full px-5 py-2 text-sm transition-colors ${tf === t.key ? "bg-surge-gold text-black" : "text-muted-foreground hover:text-white"}`}>
              {t.label}
            </button>
          ))}
        </div>

        <button data-testid="cautious-toggle" onClick={() => setCautious((v) => !v)}
          className={`inline-flex items-center gap-2 rounded-full border px-5 py-2.5 text-sm transition-colors ${
            cautious ? "border-surge-up/50 bg-surge-up/10 text-surge-up" : "border-border bg-card text-muted-foreground hover:text-white"
          }`}>
          {cautious ? <ShieldCheck className="h-4 w-4" /> : <Zap className="h-4 w-4" />}
          {cautious ? "Cautious mode: ON" : "Cautious mode: OFF"}
        </button>

        {cautious && (
          <span className="text-sm text-muted-foreground" data-testid="take-count">
            <span className="font-num text-surge-up">{takeCount}</span> high-conviction long{takeCount === 1 ? "" : "s"} right now
          </span>
        )}
      </div>

      {cautious && (
        <div className="mt-4 rounded-lg border border-surge-up/20 bg-surge-up/5 px-4 py-3 text-sm text-foreground/80" data-testid="cautious-note">
          Cautious mode only greenlights setups at <span className="font-num text-surge-up">≥72%</span> probability — smaller,
          more serious calls. If it's not near-certain, it says wait.
        </div>
      )}

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {coins.map((c) => {
          const pred = c.predictions[tf];
          const v = verdict(pred, cautious);
          const up = pred?.direction === "UP";
          const DirIcon = !pred ? Minus : up ? TrendingUp : TrendingDown;
          return (
            <div key={c.id} data-testid={`signal-card-${c.id}`}
              className="rounded-xl border bg-card p-6 transition-transform hover:-translate-y-0.5"
              style={{ borderColor: v.take ? `${v.color}55` : undefined }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {c.image && <img src={c.image} alt="" className="h-9 w-9" />}
                  <div>
                    <div className="font-heading text-lg font-bold">{c.symbol}</div>
                    <div className="text-xs text-muted-foreground">{c.name}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-num text-lg">{fmtPrice(c.price)}</div>
                  <div className={`font-num text-xs ${pctColor(c.change_1h)}`}>{c.change_1h}% · 1h</div>
                </div>
              </div>

              {pred ? (
                <>
                  <div className="mt-5 flex items-end justify-between">
                    <div>
                      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        {up ? "Surge probability" : "Downside probability"} · next {tf === "15m" ? "15m" : "1h"}
                      </div>
                      <div className="flex items-center gap-2">
                        <DirIcon className="h-6 w-6" style={{ color: v.color }} />
                        <span className="font-num text-4xl font-bold" style={{ color: v.color }}>{pred.surge_prob}%</span>
                      </div>
                    </div>
                    <div className="w-28">
                      <Sparkline data={pred.series} up={up} height={44} />
                    </div>
                  </div>

                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full transition-all" style={{ width: `${pred.surge_prob}%`, background: v.color }} />
                  </div>

                  <div className="mt-4 flex items-center justify-between rounded-lg border px-3 py-2.5"
                    style={{ borderColor: `${v.color}44`, background: `${v.color}0f` }}>
                    <span className="font-heading text-sm font-bold" style={{ color: v.color }}>{v.label}</span>
                    <span className="text-xs text-muted-foreground">exp. move ±{pred.expected_move}%</span>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">{v.note}</p>

                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border/40 pt-4 text-center">
                    <Metric label="RSI" value={pred.rsi} />
                    <Metric label="Momentum" value={`${pred.momentum}%`} cls={pctColor(pred.momentum)} />
                    <Metric label="Last candle" value={`${pred.last_change}%`} cls={pctColor(pred.last_change)} />
                  </div>

                  <details className="mt-3 group">
                    <summary className="cursor-pointer list-none text-xs text-surge-gold hover:underline" data-testid={`why-${c.id}`}>
                      Why this signal?
                    </summary>
                    <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-foreground/80">{pred.reasoning}</p>
                  </details>
                </>
              ) : (
                <p className="mt-6 text-sm text-muted-foreground">Signal data warming up — refreshing shortly.</p>
              )}

              <button data-testid={`ask-${c.id}`} onClick={() => nav("/experts")}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-full border border-border py-2.5 text-sm text-muted-foreground transition-colors hover:border-white/20 hover:text-white">
                <MessageSquare className="h-4 w-4" /> Ask an expert about {c.symbol}
              </button>
            </div>
          );
        })}
      </div>

      <p className="mt-8 text-center text-xs text-muted-foreground">
        Signals are probabilistic, not financial advice. Data via CoinGecko · refreshes every 90s.
      </p>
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
