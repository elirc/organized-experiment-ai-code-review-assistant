import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { promptTemplates } from "@/lib/db/schema";
import { templateSchema } from "@/lib/validation/schemas";
import { NextResponse } from "next/server";

type RouteContext = { params: { id: string } };

export async function GET(_req: Request, { params }: RouteContext) {
  const rows = await db
    .select()
    .from(promptTemplates)
    .where(eq(promptTemplates.projectId, params.id));
  return NextResponse.json(rows);
}

export async function POST(request: Request, { params }: RouteContext) {
  const body = await request.json();
  const payload = {
    ...body,
    projectId: params.id
  };
  const parsed = templateSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues }, { status: 400 });
  }

  const rows = await db
    .insert(promptTemplates)
    .values({
      projectId: params.id,
      name: parsed.data.name,
      reviewType: parsed.data.reviewType,
      systemPrompt: parsed.data.systemPrompt,
      version: parsed.data.version,
      isActive: parsed.data.isActive
    })
    .returning();
  return NextResponse.json(rows[0], { status: 201 });
}
