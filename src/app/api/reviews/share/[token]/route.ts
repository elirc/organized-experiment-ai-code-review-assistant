import crypto from "crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { reviews, shareLinks } from "@/lib/db/schema";

type RouteContext = { params: { token: string } };

function hashPassword(password: string) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

export async function GET(request: Request, { params }: RouteContext) {
  const url = new URL(request.url);
  const password = url.searchParams.get("password");

  const share = await db.query.shareLinks.findFirst({
    where: eq(shareLinks.slug, params.token)
  });

  if (!share) {
    return NextResponse.json({ error: "Invalid review link." }, { status: 404 });
  }
  if (share.expiresAt && share.expiresAt < new Date()) {
    return NextResponse.json({ error: "Review link expired." }, { status: 410 });
  }
  if (!share.isPublic) {
    const providedHash = password ? hashPassword(password) : "";
    if (!password || share.passwordHash !== providedHash) {
      return NextResponse.json({ error: "Password required." }, { status: 403 });
    }
  }

  const review = await db.query.reviews.findFirst({
    where: eq(reviews.id, share.reviewId),
    with: {
      findings: {
        columns: {
          id: true,
          filePath: true,
          startLine: true,
          endLine: true,
          severity: true,
          message: true,
          explanation: true
        }
      }
    }
  });
  if (!review) return NextResponse.json({ error: "Review not found." }, { status: 404 });

  return NextResponse.json(review);
}
