import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { reviews, reviewFindings } from "@/lib/db/schema";
import { toMarkdownExport, toPdfExport } from "@/lib/export/review-export";

type RouteContext = { params: { id: string } };

export async function GET(request: Request, { params }: RouteContext) {
  const url = new URL(request.url);
  const format = url.searchParams.get("format") ?? "md";

  const review = await db.query.reviews.findFirst({
    where: eq(reviews.id, params.id),
    with: {
      findings: {
        columns: {
          filePath: true,
          startLine: true,
          endLine: true,
          severity: true,
          message: true,
          explanation: true
        },
        orderBy: [reviewFindings.filePath, reviewFindings.startLine]
      }
    }
  });
  if (!review) return NextResponse.json({ error: "Review not found." }, { status: 404 });

  const payload = {
    id: review.id,
    title: review.title,
    summary: review.summary,
    findings: review.findings
  };

  if (format === "pdf") {
    const pdf = await toPdfExport(payload);
    return new NextResponse(pdf, {
      headers: {
        "content-type": "application/pdf",
        "content-disposition": `attachment; filename="review-${review.id}.pdf"`
      }
    });
  }

  const markdown = toMarkdownExport(payload);
  return new NextResponse(markdown, {
    headers: {
      "content-type": "text/markdown; charset=utf-8",
      "content-disposition": `attachment; filename="review-${review.id}.md"`
    }
  });
}
