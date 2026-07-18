import { and, desc, eq, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { reviews, reviewFindings } from "@/lib/db/schema";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const reviewWhere = [];
  if (projectId) reviewWhere.push(eq(reviews.projectId, projectId));
  if (from) reviewWhere.push(sql`${reviews.createdAt} >= ${new Date(from)}`);
  if (to) reviewWhere.push(sql`${reviews.createdAt} <= ${new Date(to)}`);
  const completeWhere = [eq(reviews.status, "complete"), ...reviewWhere];

  const reviewRows = await db
    .select({
      id: reviews.id,
      createdAt: reviews.createdAt,
      status: reviews.status,
      inputTokens: reviews.inputTokens,
      outputTokens: reviews.outputTokens,
      cost: reviews.estimatedCostUsd
    })
    .from(reviews)
    .where(reviewWhere.length ? and(...reviewWhere) : undefined)
    .orderBy(desc(reviews.createdAt));

  const findingsRows = await db
    .select({
      filePath: reviewFindings.filePath,
      count: sql<number>`count(*)`
    })
    .from(reviewFindings)
    .leftJoin(reviews, eq(reviewFindings.reviewId, reviews.id))
    .where(and(...completeWhere))
    .groupBy(reviewFindings.filePath);

  const byDate = new Map<string, { total: number; critical: number; warning: number; suggestion: number; praise: number }>();
  const rawFindings = await db
    .select({
      reviewId: reviewFindings.reviewId,
      filePath: reviewFindings.filePath,
      severity: reviewFindings.severity,
      createdAt: reviews.createdAt
    })
    .from(reviewFindings)
    .leftJoin(reviews, eq(reviewFindings.reviewId, reviews.id))
    .where(and(...completeWhere));

  for (const finding of rawFindings) {
    if (!finding.createdAt) continue;
    const day = finding.createdAt.toISOString().slice(0, 10);
    const existing = byDate.get(day) ?? { total: 0, critical: 0, warning: 0, suggestion: 0, praise: 0 };
    existing.total += 1;
    if (finding.severity === "critical") existing.critical += 1;
    if (finding.severity === "warning") existing.warning += 1;
    if (finding.severity === "suggestion") existing.suggestion += 1;
    if (finding.severity === "praise") existing.praise += 1;
    byDate.set(day, existing);
  }

  return NextResponse.json({
    totals: {
      reviews: reviewRows.length,
      complete: reviewRows.filter((review) => review.status === "complete").length,
      totalInputTokens: reviewRows.reduce((acc, review) => acc + (review.inputTokens ?? 0), 0),
      totalOutputTokens: reviewRows.reduce((acc, review) => acc + (review.outputTokens ?? 0), 0),
      estimatedUsd: reviewRows
        .filter((review) => review.status === "complete")
        .reduce((acc, review) => acc + (review.cost ?? 0), 0)
    },
    heatmap: findingsRows.map((entry) => ({
      filePath: entry.filePath,
      count: Number(entry.count)
    })),
    latestReviews: reviewRows.slice(0, 25),
    timeline: Array.from(byDate.entries())
      .map(([date, counts]) => ({ date, ...counts }))
      .sort((a, b) => (a.date > b.date ? 1 : -1))
  });
}
