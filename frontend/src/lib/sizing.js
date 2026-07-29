export const RISK = {
  aggressive: { frac: 0.25, threshold: 56, label: "Aggressive", color: "#FF3366" },
  balanced: { frac: 0.12, threshold: 62, label: "Balanced", color: "#EAB308" },
  cautious: { frac: 0.05, threshold: 72, label: "Cautious", color: "#00FF66" },
};

export function sizeCall(pred, capital, risk) {
  const r = RISK[risk] || RISK.balanced;
  const cap = Number(capital) || 0;
  if (!pred) return { take: false, stake: 0, side: "—", payout: 0, threshold: r.threshold };
  const p = pred.surge_prob;
  const edge = Math.max(0, (p - 50) / 50);
  const stake = Math.max(0, Math.round(cap * r.frac * Math.min(edge * 2, 1)));
  const take = p >= r.threshold;
  const side = pred.direction === "UP" ? "CALL" : "PUT";
  return { take, stake, side, payout: Math.round(stake * 0.8), threshold: r.threshold, edge };
}

export const fmtUsd = (n) =>
  "$" + (Number(n) || 0).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });

export const fmtBig = (n) => {
  if (!n) return "—";
  if (n >= 1e12) return "$" + (n / 1e12).toFixed(2) + "T";
  if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
  if (n >= 1e6) return "$" + (n / 1e6).toFixed(2) + "M";
  return "$" + n.toLocaleString();
};
