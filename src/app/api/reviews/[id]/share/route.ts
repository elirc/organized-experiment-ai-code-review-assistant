import crypto from "crypto";
import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { reviews, shareLinks } from "@/lib/db/schema";
import { shareLinkSchema } from "@/lib/validation/schemas";

type RouteContext = { params: { id: string } };

function hashPassword(password: string) {
  return crypto.createHash("sha256").update(password).digest("hex");
}

export async function POST(request: Request, { params }: RouteContext) {
  const body = await request.json();
  const parsed = shareLinkSchema.safeParse({ ...body, reviewId: params.id });
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues }, { status: 400 });
  }

  const review = await db.query.reviews.findFirst({
    where: eq(reviews.id, params.id)
  });
  if (!review) {
    return NextResponse.json({ error: "Review does not exist." }, { status: 404 });
  }

  const token = crypto.randomUUID();
  const entry = await db
    .insert(shareLinks)
    .values({
      reviewId: params.id,
      slug: token,
      isPublic: parsed.data.isPublic,
      passwordHash: parsed.data.password ? hashPassword(parsed.data.password) : null,
      expiresAt: parsed.data.expiresInDays
        ? new Date(Date.now() + parsed.data.expiresInDays * 24 * 60 * 60 * 1000)
        : null
    })
    .returning();

  return NextResponse.json({ slug: entry[0]?.slug, url: `/share/${entry[0]?.slug}` });
}
