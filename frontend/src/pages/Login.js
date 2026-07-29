import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { LineChart, TrendingUp, Loader2 } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { formatApiErrorDetail } from "@/lib/api";

export default function Login() {
  const { user, login, register } = useAuth();
  const nav = useNavigate();
  const [mode, setMode] = useState("login");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("trader@surge.ai");
  const [password, setPassword] = useState("surge123");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  useEffect(() => { if (user) nav("/"); }, [user, nav]);

  const submit = async (e) => {
    e.preventDefault();
    setError(""); setLoading(true);
    try {
      if (mode === "login") await login(email, password);
      else await register(name, email, password);
      nav("/");
    } catch (err) {
      setError(formatApiErrorDetail(err.response?.data?.detail) || err.message);
    } finally { setLoading(false); }
  };

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="relative hidden overflow-hidden border-r border-white/10 lg:block">
        <img
          src="https://images.pexels.com/photos/36346048/pexels-photo-36346048.jpeg?auto=compress&cs=tinysrgb&dpr=2&h=650&w=940"
          alt="grid" className="absolute inset-0 h-full w-full object-cover opacity-40" />
        <div className="absolute inset-0 bg-gradient-to-br from-black/80 via-black/50 to-black/90" />
        <div className="relative z-10 flex h-full flex-col justify-between p-12">
          <div className="flex items-center gap-2.5">
            <div className="grid h-10 w-10 place-items-center rounded-lg bg-surge-gold text-black">
              <LineChart className="h-6 w-6" strokeWidth={2.5} />
            </div>
            <span className="font-heading text-xl font-black">SURGE<span className="text-surge-gold">.ai</span></span>
          </div>
          <div>
            <h1 className="font-heading text-5xl font-black leading-[1.05]">
              A team of AI experts<br />that read the charts<br /><span className="text-surge-up">before the surge.</span>
            </h1>
            <p className="mt-6 max-w-md text-muted-foreground">
              Real-time technical signals on the top 30 coins, ranked surge scores, and four specialist
              analysts you can interrogate about every call.
            </p>
          </div>
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <TrendingUp className="h-4 w-4 text-surge-up" /> Live data from CoinGecko · Updated every minute
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6">
        <form onSubmit={submit} className="w-full max-w-sm fade-up" data-testid="auth-form">
          <h2 className="font-heading text-3xl font-bold">{mode === "login" ? "Welcome back" : "Create account"}</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {mode === "login" ? "Sign in to your trading desk." : "Join the surge desk in seconds."}
          </p>

          <div className="mt-8 space-y-4">
            {mode === "register" && (
              <input data-testid="name-input" value={name} onChange={(e) => setName(e.target.value)}
                placeholder="Name" required
                className="w-full rounded-lg border border-border bg-card px-4 py-3 text-sm outline-none transition-colors focus:border-surge-gold" />
            )}
            <input data-testid="email-input" type="email" value={email} onChange={(e) => setEmail(e.target.value)}
              placeholder="Email" required
              className="w-full rounded-lg border border-border bg-card px-4 py-3 text-sm outline-none transition-colors focus:border-surge-gold" />
            <input data-testid="password-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              placeholder="Password" required
              className="w-full rounded-lg border border-border bg-card px-4 py-3 text-sm outline-none transition-colors focus:border-surge-gold" />
          </div>

          {error && <p data-testid="auth-error" className="mt-3 text-sm text-surge-down">{error}</p>}

          <button data-testid="auth-submit" disabled={loading}
            className="mt-6 flex w-full items-center justify-center gap-2 rounded-full bg-surge-gold py-3 font-heading font-bold text-black transition-transform hover:scale-[1.02] disabled:opacity-60">
            {loading && <Loader2 className="h-4 w-4 animate-spin" />}
            {mode === "login" ? "Sign in" : "Create account"}
          </button>

          <p className="mt-5 text-center text-sm text-muted-foreground">
            {mode === "login" ? "No account?" : "Already registered?"}{" "}
            <button type="button" data-testid="toggle-mode"
              onClick={() => { setMode(mode === "login" ? "register" : "login"); setError(""); }}
              className="text-surge-gold hover:underline">
              {mode === "login" ? "Sign up" : "Sign in"}
            </button>
          </p>
          <p className="mt-6 rounded-lg border border-border bg-card/60 p-3 text-center text-xs text-muted-foreground">
            Demo login prefilled · trader@surge.ai / surge123
          </p>
        </form>
      </div>
    </div>
  );
}
