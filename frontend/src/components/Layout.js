import { NavLink, useNavigate } from "react-router-dom";
import { Activity, LineChart, Users, LogOut, Radar, Timer, Globe, Wallet, Sparkles } from "lucide-react";
import { useAuth } from "@/context/AuthContext";
import { fmtUsd } from "@/lib/sizing";

const links = [
  { to: "/easy", label: "Easy", icon: Sparkles },
  { to: "/", label: "Dashboard", icon: Activity, end: true },
  { to: "/signals", label: "Signals", icon: Timer },
  { to: "/macro", label: "Macro", icon: Globe },
  { to: "/predictions", label: "Predict", icon: Radar },
  { to: "/experts", label: "Experts", icon: Users },
];

export function Layout({ children }) {
  const { user, logout } = useAuth();
  const nav = useNavigate();
  return (
    <div className="min-h-screen">
      <header className="glass sticky top-0 z-50 border-b border-white/10" data-testid="app-header">
        <div className="mx-auto flex max-w-[1400px] items-center gap-8 px-6 py-4">
          <div className="flex items-center gap-2.5" data-testid="brand">
            <div className="grid h-9 w-9 place-items-center rounded-lg bg-surge-gold text-black">
              <LineChart className="h-5 w-5" strokeWidth={2.5} />
            </div>
            <span className="font-heading text-lg font-black tracking-tight">SURGE<span className="text-surge-gold">.ai</span></span>
          </div>
          <nav className="flex items-center gap-1">
            {links.map((l) => (
              <NavLink
                key={l.to}
                to={l.to}
                end={l.end}
                data-testid={`nav-${l.label.toLowerCase().replace(" ", "-")}`}
                className={({ isActive }) =>
                  `flex items-center gap-2 rounded-full px-4 py-2 text-sm transition-colors ${
                    isActive ? "bg-white/10 text-white" : "text-muted-foreground hover:bg-white/5 hover:text-white"
                  }`
                }
              >
                <l.icon className="h-4 w-4" /> {l.label}
              </NavLink>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3">
            <NavLink to="/wallet" data-testid="wallet-chip"
              className="flex items-center gap-2 rounded-full border border-surge-gold/40 bg-surge-gold/10 px-4 py-2 text-sm text-surge-gold transition-colors hover:bg-surge-gold/20">
              <Wallet className="h-4 w-4" />
              <span className="font-num">{fmtUsd(user?.wallet_balance || 0)}</span>
            </NavLink>
            <div className="hidden text-right sm:block">
              <div className="text-sm font-medium text-white">{user?.name}</div>
              <div className="text-xs text-muted-foreground">{user?.email}</div>
            </div>
            <button
              data-testid="logout-btn"
              onClick={async () => { await logout(); nav("/login"); }}
              className="grid h-9 w-9 place-items-center rounded-full border border-border text-muted-foreground transition-colors hover:border-surge-down hover:text-surge-down"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-[1400px] px-6 py-8">{children}</main>
    </div>
  );
}
