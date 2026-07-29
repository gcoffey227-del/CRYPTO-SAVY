import { useEffect, useState, useCallback } from "react";
import { useSearchParams, useNavigate } from "react-router-dom";
import { Wallet as WalletIcon, Loader2, CreditCard, Check, X, Zap } from "lucide-react";
import { toast } from "sonner";
import api, { formatApiErrorDetail } from "@/lib/api";
import { useAuth } from "@/context/AuthContext";
import { fmtUsd } from "@/lib/sizing";
import { Center } from "@/pages/Dashboard";

const CHIPS = [1, 5, 10, 25, 50, 100];

export default function Wallet() {
  const { refreshUser } = useAuth();
  const [data, setData] = useState(null);
  const [trades, setTrades] = useState([]);
  const [amount, setAmount] = useState(10);
  const [loading, setLoading] = useState(false);
  const [params, setParams] = useSearchParams();
  const [polling, setPolling] = useState(false);
  const nav = useNavigate();

  const load = useCallback(() => api.get("/wallet").then((r) => setData(r.data)), []);
  const loadTrades = useCallback(() => api.get("/trades").then((r) => setTrades(r.data || [])), []);
  useEffect(() => { load(); loadTrades(); }, [load, loadTrades]);

  const poll = useCallback(async (sessionId, attempts = 0) => {
    if (attempts >= 6) { setPolling(false); toast.error("Payment status check timed out. Refresh in a moment."); return; }
    try {
      const { data: s } = await api.get(`/payments/checkout/status/${sessionId}`);
      if (s.payment_status === "paid") {
        setPolling(false);
        toast.success(`Payment successful — ${fmtUsd(s.amount_total / 100)} added!`);
        await load(); await refreshUser(); await loadTrades();
        setParams({}, { replace: true });
        return;
      }
      if (s.status === "expired") { setPolling(false); toast.error("Payment session expired."); setParams({}, { replace: true }); return; }
      setTimeout(() => poll(sessionId, attempts + 1), 2000);
    } catch (e) {
      setTimeout(() => poll(sessionId, attempts + 1), 2000);
    }
  }, [load, refreshUser, loadTrades, setParams]);

  useEffect(() => {
    const sid = params.get("session_id");
    if (sid) { setPolling(true); poll(sid); }
  }, [params, poll]);

  const topUp = async () => {
    const amt = Number(amount);
    if (!amt || amt < 1) { toast.error("Minimum top-up is $1"); return; }
    setLoading(true);
    try {
      const { data: s } = await api.post("/payments/checkout/session", {
        amount: amt, origin_url: window.location.origin,
      });
      window.location.href = s.url;
    } catch (e) {
      toast.error(formatApiErrorDetail(e.response?.data?.detail) || "Could not start checkout");
      setLoading(false);
    }
  };

  if (!data) return <Center />;

  return (
    <div className="fade-up">
      <div className="flex items-center gap-3">
        <WalletIcon className="h-5 w-5 text-surge-gold" />
        <span className="text-xs uppercase tracking-widest text-muted-foreground">Fund your trading capital</span>
      </div>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">Wallet</h1>

      {polling && (
        <div className="mt-4 flex items-center gap-2 rounded-lg border border-surge-gold/30 bg-surge-gold/10 px-4 py-3 text-sm text-surge-gold" data-testid="poll-banner">
          <Loader2 className="h-4 w-4 animate-spin" /> Confirming your payment…
        </div>
      )}

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <div>
          <div className="rounded-xl border border-surge-gold/30 bg-gradient-to-br from-surge-gold/10 to-transparent p-8" data-testid="balance-card">
            <div className="text-xs uppercase tracking-wider text-muted-foreground">Authorized capital</div>
            <div className="mt-2 font-num text-5xl font-black text-surge-gold">{fmtUsd(data.balance)}</div>
            <div className="mt-2 text-sm text-muted-foreground">Risk level: <span className="capitalize text-white">{data.risk}</span> · used to size every call.</div>
          </div>

          <div className="mt-6 rounded-xl border border-border/60 bg-card p-6">
            <div className="mb-4 font-heading font-bold">Add funds — play from $1</div>
            <div className="grid grid-cols-3 gap-2" data-testid="amount-chips">
              {CHIPS.map((c) => (
                <button key={c} data-testid={`chip-${c}`} onClick={() => setAmount(c)}
                  className={`rounded-lg border py-2.5 font-num text-sm transition-colors ${
                    Number(amount) === c ? "border-surge-gold bg-surge-gold/10 text-surge-gold" : "border-border text-muted-foreground hover:text-white"
                  }`}>
                  ${c}
                </button>
              ))}
            </div>
            <div className="mt-3 flex items-center gap-2 rounded-lg border border-border bg-background px-4 py-3">
              <span className="font-num text-muted-foreground">$</span>
              <input data-testid="amount-input" type="number" min="1" step="1" value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full bg-transparent font-num text-lg outline-none" />
            </div>

            <button data-testid="topup-btn" onClick={topUp} disabled={loading}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-full bg-surge-gold py-3.5 font-heading font-bold text-black transition-transform hover:scale-[1.02] disabled:opacity-60">
              {loading ? <Loader2 className="h-5 w-5 animate-spin" /> : <CreditCard className="h-5 w-5" />}
              Top up {fmtUsd(amount || 0)}
            </button>

            <div className="mt-4 flex items-center justify-center gap-3 text-xs text-muted-foreground">
              <span className="flex items-center gap-1"><CreditCard className="h-3.5 w-3.5" /> Card</span>
              <span className="flex items-center gap-1"><Zap className="h-3.5 w-3.5 text-surge-up" /> Cash App Pay</span>
              <span className="opacity-50">PayPal / Venmo soon</span>
            </div>
            <p className="mt-2 text-center text-[11px] text-muted-foreground">Secured by Stripe · test mode</p>
          </div>
        </div>

        <div className="rounded-xl border border-border/60 bg-card p-6" data-testid="txn-history">
          <div className="mb-4 font-heading font-bold">Transaction history</div>
          {data.transactions.length === 0 && <div className="text-sm text-muted-foreground">No transactions yet. Add funds to get started.</div>}
          <div className="space-y-2">
            {data.transactions.map((t) => {
              const paid = t.payment_status === "paid";
              return (
                <div key={t.session_id} className="flex items-center justify-between rounded-lg border border-border/40 px-4 py-3">
                  <div className="flex items-center gap-3">
                    <span className={`grid h-8 w-8 place-items-center rounded-full ${paid ? "bg-surge-up/10 text-surge-up" : "bg-white/5 text-muted-foreground"}`}>
                      {paid ? <Check className="h-4 w-4" /> : t.payment_status === "pending" ? <Loader2 className="h-4 w-4" /> : <X className="h-4 w-4" />}
                    </span>
                    <div>
                      <div className="font-num text-sm">{fmtUsd(t.amount)}</div>
                      <div className="text-xs text-muted-foreground">{new Date(t.created_at).toLocaleString()}</div>
                    </div>
                  </div>
                  <span className={`text-xs capitalize ${paid ? "text-surge-up" : "text-muted-foreground"}`}>{t.payment_status}</span>
                </div>
              );
            })}
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-xl border border-border/60 bg-card p-6" data-testid="positions">
        <div className="mb-4 flex items-center gap-2 font-heading font-bold">
          <Zap className="h-4 w-4 text-surge-gold" /> Up / Down positions
        </div>
        {trades.length === 0 && <div className="text-sm text-muted-foreground">No trades yet. Place a lightning trade from Easy mode or Live Signals.</div>}
        <div className="space-y-2">
          {trades.map((t) => {
            const open = t.status === "open";
            const won = t.status === "won";
            const col = open ? "#EAB308" : won ? "#00FF66" : "#FF3366";
            return (
              <div key={t.id} className="flex items-center justify-between rounded-lg border border-border/40 px-4 py-3" data-testid={`position-${t.id}`}>
                <div className="flex items-center gap-3">
                  <span className="rounded-full px-2.5 py-1 text-[11px] font-bold" style={{ background: `${col}1a`, color: col }}>
                    {t.side}
                  </span>
                  <div>
                    <div className="text-sm font-medium">{t.symbol} <span className="text-muted-foreground">· {t.timeframe}</span></div>
                    <div className="font-num text-xs text-muted-foreground">stake {fmtUsd(t.stake)} @ {t.entry_price}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-sm font-bold capitalize" style={{ color: col }}>
                    {open ? "Open" : won ? `Won +${fmtUsd(t.payout || 0)}` : "Lost"}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {open ? "settles at expiry" : t.resolve_price ? `@ ${t.resolve_price}` : ""}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
