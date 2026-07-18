"use client";

import { FormEvent, useEffect, useState } from "react";
import { DiffViewer } from "@/components/review/diff-viewer";
import type { ReviewRecord, ReviewFindingView } from "@/lib/review/types";

export default function ReviewDetailsPage({ params }: { params: { id: string } }) {
  const [review, setReview] = useState<ReviewRecord & { unifiedDiff?: string } | null>(null);
  const [isPublic, setIsPublic] = useState(true);
  const [password, setPassword] = useState("");

  const load = async () => {
    const response = await fetch(`/api/reviews/${params.id}`);
    if (!response.ok) {
      return;
    }
    const payload = await response.json();
    setReview({
      ...payload,
      findings: (payload.findings ?? []).map((finding: ReviewFindingView) => finding)
    });
  };

  useEffect(() => {
    void load();
  }, []);

  const createShare = async (event: FormEvent) => {
    event.preventDefault();
    if (!review) return;
    const response = await fetch(`/api/reviews/${review.id}/share`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ isPublic, password: password || undefined, expiresInDays: 14 })
    });
    const payload = await response.json();
    if (response.ok) {
      alert(`Share URL: ${window.location.origin}/share/${payload.slug}`);
    }
  };

  return (
    <section className="panel">
      <h2>{review?.title || `Review ${params.id}`}</h2>
      {!review ? <p>Loading...</p> : null}
      {review ? (
        <>
          <p className="small">Status: {review.status}</p>
          <p className="small">{review.summary}</p>
          <div className="toolbar" style={{ marginBottom: "1rem" }}>
            <button
              className="btn-primary"
              onClick={() => (window.location.href = `/api/reviews/${review.id}/export?format=md`)}
            >
              Export markdown
            </button>
            <button
              className="btn-primary"
              onClick={() => (window.location.href = `/api/reviews/${review.id}/export?format=pdf`)}
            >
              Export PDF
            </button>
          </div>

          <form onSubmit={createShare} className="toolbar">
            <label>
              <strong>Share review</strong>
              <select
                className="input"
                value={isPublic ? "true" : "false"}
                onChange={(event) => setIsPublic(event.target.value === "true")}
              >
                <option value="true">Public</option>
                <option value="false">Private</option>
              </select>
            </label>
            {isPublic ? null : (
              <input
                className="input"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="Password (6+ chars)"
              />
            )}
            <button className="btn-primary" type="submit">
              Generate share link
            </button>
          </form>

          <DiffViewer diff={review.unifiedDiff ?? ""} findings={review.findings ?? []} />
        </>
      ) : null}
    </section>
  );
}
