import { useEffect, useRef, useState } from "react";
import { Send, Loader2, ArrowLeft, Dot } from "lucide-react";
import api from "@/lib/api";
import { Center } from "@/pages/Dashboard";

const AI_AVATAR = "https://images.unsplash.com/photo-1658243766433-0144532e850c?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1ODh8MHwxfHNlYXJjaHwyfHxyb2JvdCUyMG5lb258ZW58MHx8fHwxNzg0MTc0Mjc2fDA&ixlib=rb-4.1.0&q=85";

const STARTERS = [
  "What is most likely to surge in the next 24 hours?",
  "Read the current Bitcoin chart for me.",
  "What did you account for in that signal?",
  "Where is the biggest reversal risk right now?",
];

export default function Experts() {
  const [experts, setExperts] = useState(null);
  const [active, setActive] = useState(null);
  const [coins, setCoins] = useState([]);
  const [coinId, setCoinId] = useState("");
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [autopilotAccess, setAutopilotAccess] = useState(false);
  const [autopilotCost, setAutopilotCost] = useState(0);
  const [loadingAccess, setLoadingAccess] = useState(false);
  const [accessMessage, setAccessMessage] = useState("");
  const endRef = useRef(null);

  useEffect(() => {
    api.get("/experts").then((r) => {
      setExperts(r.data.experts || []);
      setAutopilotAccess(r.data.autopilot_access || false);
      setAutopilotCost(r.data.autopilot_cost || 0);
    });
    api.get("/market/coins").then((r) => setCoins(r.data));
  }, []);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [messages, sending]);

  const open = async (e) => {
    setActive(e); setMessages([]);
    const { data } = await api.get(`/experts/${e.id}/history`);
    setMessages(data.map((m) => ({ role: m.role, content: m.content })));
  };

  const send = async (text) => {
    const msg = (text ?? input).trim();
    if (!msg || sending) return;
    setInput("");
    setMessages((m) => [...m, { role: "user", content: msg }]);
    setSending(true);
    try {
      const { data } = await api.post(`/experts/${active.id}/chat`, { message: msg, coin_id: coinId || null });
      setMessages((m) => [...m, { role: "assistant", content: data.reply }]);
    } catch (err) {
      setMessages((m) => [...m, { role: "assistant", content: "The analyst is unavailable right now. Try again in a moment." }]);
    } finally { setSending(false); }
  };

  if (!experts) return <Center />;

  if (active) {
    return (
      <div className="fade-up flex h-[calc(100vh-9rem)] flex-col">
        <div className="flex items-center gap-4 border-b border-border/60 pb-4">
          <button data-testid="back-to-team" onClick={() => setActive(null)}
            className="grid h-9 w-9 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:text-white">
            <ArrowLeft className="h-4 w-4" />
          </button>
          <img src={AI_AVATAR} alt="" className="h-11 w-11 rounded-full object-cover ring-2" style={{ ringColor: active.accent }} />
          <div className="flex-1">
            <div className="flex items-center gap-2">
              <span className="font-heading text-lg font-bold">{active.name}</span>
              <span className="live-dot h-2 w-2 rounded-full" style={{ background: active.accent }} />
            </div>
            <div className="text-xs" style={{ color: active.accent }}>{active.title}</div>
          </div>
          <select data-testid="coin-focus-select" value={coinId} onChange={(e) => setCoinId(e.target.value)}
            className="rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-surge-gold">
            <option value="">Whole market</option>
            {coins.map((c) => <option key={c.id} value={c.id}>{c.symbol}</option>)}
          </select>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto py-6" data-testid="chat-thread">
          {messages.length === 0 && (
            <div className="mx-auto max-w-lg text-center">
              <p className="text-muted-foreground">Ask {active.name.split(" ")[0]} about {active.specialty.join(", ").toLowerCase()}.</p>
              <div className="mt-5 grid gap-2">
                {STARTERS.map((s) => (
                  <button key={s} data-testid="starter-prompt" onClick={() => send(s)}
                    className="rounded-lg border border-border bg-card px-4 py-3 text-left text-sm text-foreground/80 transition-colors hover:border-white/20 hover:bg-white/5">
                    {s}
                  </button>
                ))}
              </div>
            </div>
          )}
          {messages.map((m, i) => (
            <div key={i} className={`flex gap-3 ${m.role === "user" ? "justify-end" : ""}`}>
              {m.role === "assistant" && <img src={AI_AVATAR} alt="" className="h-8 w-8 flex-shrink-0 rounded-full object-cover" />}
              <div className={`max-w-[75%] whitespace-pre-line rounded-2xl px-4 py-3 text-sm leading-relaxed ${
                m.role === "user" ? "bg-surge-gold text-black" : "border border-border/60 bg-card"
              }`}>{m.content}</div>
            </div>
          ))}
          {sending && (
            <div className="flex gap-3">
              <img src={AI_AVATAR} alt="" className="h-8 w-8 rounded-full object-cover" />
              <div className="flex items-center gap-1 rounded-2xl border border-border/60 bg-card px-4 py-3">
                <Dot className="h-4 w-4 animate-bounce" style={{ animationDelay: "0ms" }} />
                <Dot className="h-4 w-4 animate-bounce" style={{ animationDelay: "150ms" }} />
                <Dot className="h-4 w-4 animate-bounce" style={{ animationDelay: "300ms" }} />
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-3 border-t border-border/60 pt-4">
          <input data-testid="chat-input" value={input} onChange={(e) => setInput(e.target.value)}
            placeholder={`Message ${active.name.split(" ")[0]}...`}
            className="flex-1 rounded-full border border-border bg-card px-5 py-3 text-sm outline-none transition-colors focus:border-surge-gold" />
          <button data-testid="chat-send" disabled={sending}
            className="grid h-12 w-12 place-items-center rounded-full bg-surge-gold text-black transition-transform hover:scale-105 disabled:opacity-50">
            {sending ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
          </button>
        </form>
      </div>
    );
  }

  return (
    <div className="fade-up">
      <span className="text-xs uppercase tracking-widest text-muted-foreground">Programmed for one thing only</span>
      <h1 className="mt-2 font-heading text-4xl font-black sm:text-5xl">The Expert Team</h1>
      <p className="mt-2 max-w-2xl text-muted-foreground">
        Four specialist AI analysts, each trained purely on chart reading, surges and predictions.
        Talk to any of them and ask exactly what they accounted for behind every signal.
      </p>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {experts.map((e, i) => (
          <button key={e.id} data-testid={`expert-card-${e.id}`} onClick={() => open(e)}
            className="group relative overflow-hidden rounded-xl border border-border/60 bg-card p-6 text-left transition-all hover:-translate-y-1 hover:border-white/20"
            style={{ animationDelay: `${i * 70}ms` }}>
            <div className="absolute right-0 top-0 h-32 w-32 rounded-full opacity-10 blur-3xl transition-opacity group-hover:opacity-30" style={{ background: e.accent }} />
            <div className="flex items-start gap-4">
              <img src={AI_AVATAR} alt="" className="h-14 w-14 rounded-full object-cover ring-2" style={{ ringColor: e.accent }} />
              <div className="flex-1">
                <div className="font-heading text-xl font-bold">{e.name}</div>
                <div className="text-sm" style={{ color: e.accent }}>{e.title}</div>
                <p className="mt-2 text-sm text-muted-foreground">{e.tagline}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  {e.specialty.map((s) => (
                    <span key={s} className="rounded-full border border-border bg-white/5 px-2.5 py-0.5 text-[11px] text-foreground/70">{s}</span>
                  ))}
                </div>
              </div>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
