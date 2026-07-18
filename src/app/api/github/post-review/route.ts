import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { reviews } from "@/lib/db/schema";
import { postReviewComment } from "@/lib/github/github-client";

type PostReviewPayload = {
  owner: string;
  repo: string;
  pullNumber: number;
  githubToken: string;
};

export async function POST(request: Request) {
  const url = new URL(request.url);
  const reviewId = url.searchParams.get("reviewId");
  if (!reviewId) {
    return NextResponse.json({ error: "reviewId missing" }, { status: 400 });
  }

  const payload = (await request.json()) as PostReviewPayload;
  const { owner, repo, pullNumber, githubToken } = payload;
  if (!owner || !repo || !pullNumber || !githubToken) {
    return NextResponse.json({ error: "owner, repo, pullNumber and githubToken required." }, { status: 400 });
  }

  const review = await db.query.reviews.findFirst({
    where: eq(reviews.id, reviewId),
    with: {
      findings: {
        columns: {
          filePath: true,
          startLine: true,
          endLine: true,
          message: true,
          explanation: true,
          severity: true,
          diffLinePosition: true
        }
      }
    }
  });
  if (!review) {
    return NextResponse.json({ error: "Review not found." }, { status: 404 });
  }

  for (const finding of review.findings ?? []) {
    await postReviewComment(owner, repo, pullNumber, {
      file: finding.filePath,
      startLine: finding.startLine,
      endLine: finding.endLine,
      message: `${finding.message}${finding.explanation ? `\n\n${finding.explanation}` : ""}`,
      severity: finding.severity,
      diffPosition: finding.diffLinePosition
    }, githubToken);
  }

  return NextResponse.json({ posted: (review.findings ?? []).length });
}
