import { Area, AreaChart, ResponsiveContainer, YAxis } from "recharts";

export function Sparkline({ data, up, height = 40 }) {
  const chartData = (data || []).map((p, i) => ({ i, p }));
  const color = up ? "#00FF66" : "#FF3366";
  const id = `spark-${up ? "u" : "d"}-${Math.round(Math.random() * 1e6)}`;
  if (!chartData.length) return <div style={{ height }} />;
  return (
    <ResponsiveContainer width="100%" height={height}>
      <AreaChart data={chartData} margin={{ top: 2, bottom: 2, left: 0, right: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.4} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <YAxis hide domain={["dataMin", "dataMax"]} />
        <Area type="monotone" dataKey="p" stroke={color} strokeWidth={1.6} fill={`url(#${id})`} isAnimationActive={false} />
      </AreaChart>
    </ResponsiveContainer>
  );
}
