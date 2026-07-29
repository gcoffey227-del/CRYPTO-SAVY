import { useEffect, useState } from "react";
import { Newspaper, ExternalLink } from "lucide-react";
import api from "@/lib/api";

function timeAgo(ts) {
  if (!ts) return "";
  const s = Math.floor(Date.now() / 1000 - ts);
  if (s < 3600) return `${Math.max(1, Math.floor(s / 60))}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

export function NewsFeed({ limit = 12, compact = false }) {
  const [news, setNews] = useState([]);
  useEffect(() => { api.get("/news").then((r) => setNews(r.data || [])); }, []);

  return (
    <div>
      <div className="mb-4 flex items-center gap-2">
        <Newspaper className="h-5 w-5 text-surge-info" />
        <h2 className="font-heading text-lg font-bold">Latest crypto news</h2>
      </div>
      <div className={compact ? "space-y-2" : "grid gap-3 sm:grid-cols-2"} data-testid="news-feed">
        {news.length === 0 && <div className="text-sm text-muted-foreground">Loading headlines…</div>}
        {news.slice(0, limit).map((n) => (
          <a key={n.id} href={n.url} target="_blank" rel="noopener noreferrer" data-testid="news-item"
            className="group flex gap-3 rounded-xl border border-border/60 bg-card p-4 transition-colors hover:border-white/20">
            {n.image && <img src={n.image} alt="" className="h-16 w-16 flex-shrink-0 rounded-lg object-cover" />}
            <div className="min-w-0">
              <div className="line-clamp-2 text-sm font-medium text-foreground group-hover:text-white">{n.title}</div>
              <div className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                <span className="text-surge-gold">{n.source}</span>
                <span>·</span>
                <span>{timeAgo(n.published_on)}</span>
                <ExternalLink className="h-3 w-3 opacity-0 transition-opacity group-hover:opacity-100" />
              </div>
            </div>
          </a>
        ))}
      </div>
    </div>
  );
}
