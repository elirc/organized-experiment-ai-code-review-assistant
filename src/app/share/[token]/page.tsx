"use client";

import { useEffect, useState } from "react";
import { DiffViewer } from "@/components/review/diff-viewer";
import type { ReviewFindingView, ReviewRecord } from "@/lib/review/types";

export default function ShareReviewPage({ params }: { params: { token: string } }) {
  const [review, setReview] = useState<ReviewRecord | null>(null);
  const [password, setPassword] = useState("");
  const [showPasswordInput, setShowPasswordInput] = useState(false);

  useEffect(() => {
    void load();
  }, []);

  const load = async () => {
    const search = password ? `?password=${encodeURIComponent(password)}` : "";
    const response = await fetch(`/api/reviews/share/${params.token}${search}`);
    if (response.status === 403) {
      setShowPasswordInput(true);
      return;
    }
    if (!response.ok) {
      setShowPasswordInput(false);
      return;
    }
    const payload = (await response.json()) as ReviewRecord & { unifiedDiff?: string };
    const normalizedFindings = (payload.findings as ReviewRecord["findings"] | undefined) ?? [];
    setReview({
      ...payload,
      findings: normalizedFindings as ReviewFindingView[],
      unifiedDiff: payload.unifiedDiff ?? ""
    });
  };

  if (!review) {
    return (
      <section className="panel">
        <h2>Shared review</h2>
        {showPasswordInput ? (
          <div>
            <p className="small">This link is password protected.</p>
            <input
              className="input"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              placeholder="Password"
            />
            <button className="btn-primary" onClick={load} style={{ marginTop: "0.4rem" }}>
              Unlock
            </button>
          </div>
        ) : (
          <p>Loading or link is invalid.</p>
        )}
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>{review.title || `Review ${review.id}`}</h2>
      <p className="small">
        {review.summary}
      </p>
      <DiffViewer diff={review.unifiedDiff ?? ""} findings={review.findings ?? []} />
      <p className="small">Status: {review.status}</p>
    </section>
  );
}
