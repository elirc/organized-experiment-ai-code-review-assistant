import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { reviews, reviewFindings } from "@/lib/db/schema";

type RouteContext = { params: { id: string } };

export async function GET(_request: Request, { params }: RouteContext) {
  const review = await db.query.reviews.findFirst({
    where: eq(reviews.id, params.id),
    with: {
      findings: {
        columns: {
          id: true,
          filePath: true,
          startLine: true,
          endLine: true,
          severity: true,
          message: true,
          explanation: true,
          diffLinePosition: true
        },
        orderBy: [reviewFindings.startLine]
      },
      shareLinks: true
    }
  });

  if (!review) {
    return NextResponse.json({ error: "Review not found." }, { status: 404 });
  }

  return NextResponse.json({
    ...review,
    findings: review.findings ?? []
  });
}
