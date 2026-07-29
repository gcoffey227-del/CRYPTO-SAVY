import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Sparkles, ArrowUp, ArrowDown, Minus, Zap } from "lucide-react";
import { toast } from "sonner";
import api, { formatApiErrorDetail } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { Sparkline } from "@/components/Sparkline";
import { NewsFeed } from "@/components/NewsFeed";
import { fmtPrice } from "@/lib/format";
import { RISK, sizeCall, fmtUsd } from "@/lib/sizing";
import { Center } from "@/pages/Dashboard";

const TF = [
  { key: "15m", label: "Next 15 min" },
  { key: "30m", label: "Next 30 min" },
  { key: "45m", label: "Next 45 min" },
  { key: "60m", label: "Next hour" },
];

export default function Easy() {
  const { user, refreshUser } = useAuth();
  const [data, setData] = useState(null);
  const [tf, setTf] = useState("15m");
  const [placing, setPlacing] = useState("");
  const nav = useNavigate();
  const capital = Number(user?.wallet_balance) || 0;
  const risk = user?.risk || "balanced";

  const load = () => api.get("/intraday").then((r) => setData(r.data));
  useEffect(() => {
    load();
    refreshUser();
    const t = setInterval(load, 90000);
    return () => clearInterval(t);
  }, []);

  const trade = async (c, pred, v) => {
    if (capital <= 0) { nav("/wallet"); return; }
    const stake = v.stake > 0 ? v.stake : Math.min(capital, Math.max(1, Math.round(capital * 0.05)));
    setPlacing(c.id);
    try {
      await api.post("/trades", { coin_id: c.id, timeframe: tf, side: v.side, stake });
      toast.success(`⚡ ${v.side} ${c.symbol} placed — ${fmtUsd(stake)}`);
      await refreshUser();
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail) || "Trade failed");
    } finally { setPlacing(""); }
  };

  if (!data) return <Center />;

  return (
    <div className="fade-up">
      <div className="flex items-center gap-3">
        <Sparkles className="h-5 w-5 text-surge-gold" />
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Easy mode · yes / no · lightning trades</span>
      </div>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">Should I trade — yes or no?</h1>
      <p className="mt-2 text-muted-foreground">One clear answer per coin, with the odds. Tap to trade in one shot.</p>

      <div className="mt-6 inline-flex rounded-full border border-border bg-card p-1" data-testid="easy-tf">
        {TF.map((t) => (
          <button key={t.key} data-testid={`easy-tf-${t.key}`} onClick={() => setTf(t.key)}
            className={`rounded-full px-6 py-2.5 text-sm transition-colors ${tf === t.key ? "bg-surge-gold text-black" : "text-muted-foreground hover:text-white"}`}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="mt-8 grid gap-5 sm:grid-cols-2">
        {data.coins.map((c) => {
          const pred = c.predictions[tf];
          const v = sizeCall(pred, capital, risk);
          const up = pred?.direction === "UP";
          const col = !pred ? "#8A8A93" : up ? "#00FF66" : "#FF3366";
          const Icon = !pred ? Minus : up ? ArrowUp : ArrowDown;
          const yes = v.take;
          const answerCol = !pred ? "#8A8A93" : yes ? "#00FF66" : "#FF3366";
          return (
            <div key={c.id} data-testid={`easy-card-${c.id}`}
              className="overflow-hidden rounded-2xl border bg-card p-6 transition-transform hover:-translate-y-1"
              style={{ borderColor: yes ? `${answerCol}66` : "#27272A" }}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  {c.image && <img src={c.image} alt="" className="h-11 w-11" />}
                  <div>
                    <div className="font-heading text-xl font-bold">{c.symbol}</div>
                    <div className="font-num text-sm text-muted-foreground">{fmtPrice(c.price)}</div>
                  </div>
                </div>
                <div className="h-14 w-28"><Sparkline data={pred?.series} up={up} height={56} /></div>
              </div>

              {/* Big YES / NO answer */}
              <div className="mt-5 flex items-center justify-between rounded-xl px-5 py-4" style={{ background: `${answerCol}14` }}>
                <div>
                  <div className="text-[11px] uppercase tracking-wider text-muted-foreground">Trade it?</div>
                  <div className="font-heading text-4xl font-black" style={{ color: answerCol }} data-testid={`answer-${c.id}`}>
                    {pred ? (yes ? "YES" : "NO") : "…"}
                  </div>
                </div>
                <div className="text-right">
                  <div className="flex items-center justify-end gap-1.5">
                    <Icon className="h-5 w-5" style={{ color: col }} />
                    <span className="font-num text-3xl font-bold" style={{ color: col }}>{pred ? `${pred.surge_prob}%` : "—"}</span>
                  </div>
                  <div className="text-xs text-muted-foreground">{pred ? `${v.side} · ${up ? "up" : "down"}` : "warming up"}</div>
                </div>
              </div>

              {pred && (
                <button data-testid={`easy-trade-${c.id}`} disabled={placing === c.id}
                  onClick={() => trade(c, pred, v)}
                  className="mt-4 flex w-full items-center justify-center gap-2 rounded-full py-3 font-heading font-bold text-black transition-transform hover:scale-[1.02] disabled:opacity-60"
                  style={{ background: capital > 0 ? answerCol : "#EAB308" }}>
                  <Zap className="h-4 w-4" fill="black" />
                  {capital <= 0 ? "Add funds to trade" : placing === c.id ? "Placing…" : `Trade ${v.side} now`}
                </button>
              )}
            </div>
          );
        })}
      </div>

      <div className="mt-10 rounded-lg border px-4 py-3 text-sm" style={{ borderColor: `${RISK[risk].color}33`, background: `${RISK[risk].color}0d` }}>
        You're in <span className="font-bold capitalize" style={{ color: RISK[risk].color }}>{risk}</span> mode with {fmtUsd(capital)} capital · YES means the odds clear your {RISK[risk].threshold}% bar.
        {" "}Tune it on <button onClick={() => nav("/signals")} className="text-surge-gold hover:underline">Live Signals</button>.
      </div>

      <div className="mt-10"><NewsFeed limit={8} /></div>
    </div>
  );
}
