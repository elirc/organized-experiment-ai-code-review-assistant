"use client";

import { useEffect, useMemo, useState } from "react";

type DashboardPayload = {
  totals: {
    reviews: number;
    complete: number;
    totalInputTokens: number;
    totalOutputTokens: number;
    estimatedUsd: number;
  };
  heatmap: { filePath: string; count: number }[];
  timeline: Array<{
    date: string;
    total: number;
    critical: number;
    warning: number;
    suggestion: number;
    praise: number;
  }>;
  latestReviews: Array<{ id: string; status: string; createdAt: string }>;
};

export default function DashboardPage() {
  const [projectId, setProjectId] = useState("");
  const [payload, setPayload] = useState<DashboardPayload | null>(null);

  const fetchStats = async () => {
    const search = new URLSearchParams();
    if (projectId) search.set("projectId", projectId);
    const response = await fetch(`/api/dashboard?${search.toString()}`);
    const data = await response.json();
    setPayload(data);
  };

  useEffect(() => {
    void fetchStats();
  }, []);

  const topRiskyFiles = useMemo(
    () => [...(payload?.heatmap ?? [])].sort((a, b) => b.count - a.count).slice(0, 20),
    [payload]
  );

  if (!payload) return <section className="panel">Loading dashboard...</section>;

  return (
    <section className="panel">
      <div className="toolbar">
        <h2>Review history</h2>
        <button className="btn-primary" onClick={fetchStats}>
          Refresh
        </button>
      </div>
      <div className="toolbar" style={{ alignItems: "center", marginBottom: "1rem" }}>
        <label style={{ flex: 1 }}>
          Project ID filter
          <input className="input" value={projectId} onChange={(event) => setProjectId(event.target.value)} />
        </label>
      </div>
      <div className="grid">
        <div>
          <h3>Totals</h3>
          <p>Reviews: {payload.totals.reviews}</p>
          <p>Completed: {payload.totals.complete}</p>
          <p>Input tokens: {payload.totals.totalInputTokens.toLocaleString()}</p>
          <p>Output tokens: {payload.totals.totalOutputTokens.toLocaleString()}</p>
          <p>Est. cost: ${payload.totals.estimatedUsd.toFixed(2)}</p>
        </div>
        <div>
          <h3>Issue trend</h3>
          <ul>
            {payload.timeline.slice(-30).map((entry) => (
              <li key={entry.date} className="small">
                {entry.date}: total {entry.total}, critical {entry.critical}, warning {entry.warning}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <h3>Heatmap: most problematic files</h3>
      <div style={{ maxHeight: 220, overflow: "auto", border: "1px solid var(--border)", padding: "0.5rem" }}>
        <ul>
          {topRiskyFiles.map((entry) => (
            <li key={entry.filePath} className="small">
              {entry.filePath}: {entry.count}
            </li>
          ))}
        </ul>
      </div>
      <h3>Latest reviews</h3>
      <ul>
        {payload.latestReviews.map((review) => (
          <li key={review.id} className="small">
            <a href={`/review/${review.id}`}>{review.id}</a> - {review.status}
          </li>
        ))}
      </ul>
    </section>
  );
}
