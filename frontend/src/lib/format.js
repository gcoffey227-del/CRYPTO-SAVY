export const fmtPrice = (n) => {
  if (n == null) return "—";
  if (n >= 1000) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 0 });
  if (n >= 1) return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 2 });
  return "$" + n.toLocaleString("en-US", { maximumFractionDigits: 6 });
};

export const fmtCap = (n) => {
  if (!n) return "—";
  if (n >= 1e12) return "$" + (n / 1e12).toFixed(2) + "T";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  return "$" + n.toLocaleString();
};

export const pctColor = (v) => (v > 0 ? "text-surge-up" : v < 0 ? "text-surge-down" : "text-muted-foreground");

export const signalColor = (signal) => {
  switch (signal) {
    case "STRONG SURGE": return { text: "text-surge-up", bg: "bg-surge-up/10", border: "border-surge-up/40", dot: "#00FF66" };
    case "SURGE WATCH": return { text: "text-surge-info", bg: "bg-surge-info/10", border: "border-surge-info/40", dot: "#00F0FF" };
    case "HOLD": return { text: "text-surge-gold", bg: "bg-surge-gold/10", border: "border-surge-gold/40", dot: "#EAB308" };
    case "COOLING": return { text: "text-orange-400", bg: "bg-orange-400/10", border: "border-orange-400/40", dot: "#fb923c" };
    default: return { text: "text-surge-down", bg: "bg-surge-down/10", border: "border-surge-down/40", dot: "#FF3366" };
  }
};
