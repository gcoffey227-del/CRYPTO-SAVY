import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Timer, ShieldCheck, TrendingUp, TrendingDown, Minus, ArrowUpCircle, ArrowDownCircle, Wallet, Zap } from "lucide-react";
import { toast } from "sonner";
import api, { formatApiErrorDetail } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Sparkline } from "@/components/Sparkline";
import { fmtPrice, pctColor } from "@/lib/format";
import { RISK, sizeCall, fmtUsd } from "@/lib/sizing";
import { Center } from "@/pages/Dashboard";

const TF = [
  { key: "15m", label: "15 min" },
  { key: "30m", label: "30 min" },
  { key: "45m", label: "45 min" },
  { key: "60m", label: "1 hour" },
];

export default function Intraday() {
  const { user, refreshUser } = useAuth();
  const [data, setData] = useState(null);
  const [tf, setTf] = useState("15m");
  const [risk, setRisk] = useState(user?.risk || "balanced");
  const nav = useNavigate();

  const capital = Number(user?.wallet_balance) || 0;

  const load = () => api.get("/intraday").then((r) => setData(r.data));
  useEffect(() => {
    load();
    refreshUser();
    const t = setInterval(load, 90000);
    return () => clearInterval(t);
  }, []);
  useEffect(() => { if (user?.risk) setRisk(user.risk); }, [user?.risk]);

  const changeRisk = async (r) => {
    setRisk(r);
    try { await api.post("/settings", { risk: r }); refreshUser(); } catch (e) {}
  };

  const [placing, setPlacing] = useState("");
  const trade = async (c, v) => {
    if (capital <= 0) { nav("/wallet"); return; }
    const stake = v.stake > 0 ? v.stake : Math.min(capital, Math.max(1, Math.round(capital * 0.05)));
    setPlacing(c.id);
    try {
      await api.post("/trades", { coin_id: c.id, timeframe: tf, side: v.side, stake });
      toast.success(`⚡ ${v.side} ${c.symbol} placed — $${stake}`);
      await refreshUser();
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail) || "Trade failed");
    } finally { setPlacing(""); }
  };

  if (!data) return <Center />;

  const coins = data.coins;
  const takes = coins.filter((c) => { const v = sizeCall(c.predictions[tf], capital, risk); return v.take && v.side === "CALL"; }).length;

  return (
    <div className="fade-up">
      <div className="flex items-center gap-3">
        <Timer className="h-5 w-5 text-surge-gold" />
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Scalp signals · up / down options</span>
      </div>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">Live Signals</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Surge probability and CALL / PUT plays for <span className="text-white">BTC, ETH, SOL, XRP, DOGE, BNB & HYPE</span> on the
        15 / 30 / 45-minute and 1-hour charts — sized to your funded capital.
      </p>

      <div className="mt-6 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-full border border-border bg-card p-1" data-testid="tf-toggle">
          {TF.map((t) => (
            <button key={t.key} data-testid={`tf-${t.key}`} onClick={() => setTf(t.key)}
              className={`rounded-full px-5 py-2 text-sm transition-colors ${tf === t.key ? "bg-surge-gold text-black" : "text-muted-foreground hover:text-white"}`}>
              {t.label}
            </button>
          ))}
        </div>

        <div className="inline-flex rounded-full border border-border bg-card p-1" data-testid="risk-toggle">
          {Object.entries(RISK).map(([k, r]) => (
            <button key={k} data-testid={`risk-${k}`} onClick={() => changeRisk(k)}
              className="rounded-full px-4 py-2 text-sm transition-colors"
              style={risk === k ? { background: r.color, color: "#000" } : { color: "#8A8A93" }}>
              {r.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2 rounded-full border border-border bg-card px-4 py-2 text-sm">
          <Wallet className="h-4 w-4 text-surge-gold" />
          <span className="text-muted-foreground">Capital</span>
          <span className="font-num text-white">{fmtUsd(capital)}</span>
        </div>
      </div>

      <div className="mt-4 rounded-lg border px-4 py-3 text-sm"
        style={{ borderColor: `${RISK[risk].color}33`, background: `${RISK[risk].color}0d` }} data-testid="risk-note">
        <span style={{ color: RISK[risk].color }} className="font-bold">{RISK[risk].label} mode</span>
        <span className="text-foreground/80"> — greenlights CALLs at ≥{RISK[risk].threshold}% and risks up to {Math.round(RISK[risk].frac * 100)}% of capital per trade. </span>
        {capital > 0
          ? <span className="text-muted-foreground">{takes} high-conviction long{takes === 1 ? "" : "s"} right now.</span>
          : <button onClick={() => nav("/wallet")} className="text-surge-gold hover:underline" data-testid="fund-nudge">Fund your wallet to size trades →</button>}
      </div>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {coins.map((c) => {
          const pred = c.predictions[tf];
          const v = sizeCall(pred, capital, risk);
          const up = pred?.direction === "UP";
          const DirIcon = !pred ? Minus : up ? TrendingUp : TrendingDown;
          const col = !pred ? "#8A8A93" : up ? "#00FF66" : "#FF3366";
          return (
            <div key={c.id} data-testid={`signal-card-${c.id}`}
              className="rounded-xl border bg-card p-6 transition-transform hover:-translate-y-0.5"
              style={{ borderColor: v.take ? `${col}55` : undefined }}>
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
                        {up ? "Surge probability" : "Downside probability"} · next {tf === "60m" ? "1h" : tf}
                      </div>
                      <div className="flex items-center gap-2">
                        <DirIcon className="h-6 w-6" style={{ color: col }} />
                        <span className="font-num text-4xl font-bold" style={{ color: col }}>{pred.surge_prob}%</span>
                      </div>
                    </div>
                    <div className="w-28"><Sparkline data={pred.series} up={up} height={44} /></div>
                  </div>

                  <div className="mt-3 h-2 overflow-hidden rounded-full bg-white/5">
                    <div className="h-full rounded-full transition-all" style={{ width: `${pred.surge_prob}%`, background: col }} />
                  </div>

                  {/* Up/Down option block */}
                  <div className="mt-4 rounded-lg border p-4" data-testid={`option-${c.id}`}
                    style={{ borderColor: `${col}33`, background: `${col}0a` }}>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        {up ? <ArrowUpCircle className="h-5 w-5" style={{ color: col }} /> : <ArrowDownCircle className="h-5 w-5" style={{ color: col }} />}
                        <span className="font-heading font-bold" style={{ color: col }}>{v.side}</span>
                        <span className="text-xs text-muted-foreground">up/down option</span>
                      </div>
                      <span className={`rounded-full px-2.5 py-1 text-[11px] font-bold ${v.take ? "" : "text-muted-foreground"}`}
                        style={v.take ? { background: col, color: "#000" } : { border: "1px solid #27272A" }}
                        data-testid={`verdict-${c.id}`}>
                        {v.take ? "YES" : "NO"}
                      </span>
                    </div>
                    <div className="mt-3 grid grid-cols-2 gap-3">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Suggested stake</div>
                        <div className="font-num text-lg" style={{ color: v.stake > 0 ? "#fff" : "#8A8A93" }}>{fmtUsd(v.stake)}</div>
                      </div>
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-muted-foreground">Est. payout (~80%)</div>
                        <div className="font-num text-lg text-surge-up">+{fmtUsd(v.payout)}</div>
                      </div>
                    </div>
                    <button data-testid={`trade-${c.id}`} disabled={placing === c.id}
                      onClick={() => trade(c, v)}
                      className="mt-3 flex w-full items-center justify-center gap-2 rounded-full py-2.5 text-sm font-bold text-black transition-transform hover:scale-[1.02] disabled:opacity-60"
                      style={{ background: capital > 0 ? col : "#EAB308" }}>
                      <Zap className="h-4 w-4" fill="black" />
                      {capital <= 0 ? "Add funds to trade" : placing === c.id ? "Placing…" : `Trade ${v.side} · lightning`}
                    </button>
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2 border-t border-border/40 pt-4 text-center">
                    <Metric label="RSI" value={pred.rsi} />
                    <Metric label="Momentum" value={`${pred.momentum}%`} cls={pctColor(pred.momentum)} />
                    <Metric label="Exp. move" value={`±${pred.expected_move}%`} />
                  </div>

                  <details className="mt-3">
                    <summary className="cursor-pointer list-none text-xs text-surge-gold hover:underline" data-testid={`why-${c.id}`}>Why this signal?</summary>
                    <p className="mt-2 whitespace-pre-line text-xs leading-relaxed text-foreground/80">{pred.reasoning}</p>
                  </details>
                </>
              ) : (
                <p className="mt-6 text-sm text-muted-foreground">Signal data warming up — refreshing shortly.</p>
              )}
            </div>
          );
        })}
      </div>

      <p className="mt-8 text-center text-xs text-muted-foreground">
        Probabilistic calls, not financial advice. Never risk more than your authorized capital. Data via CoinGecko · refreshes every 90s.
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
