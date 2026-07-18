import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { NextResponse } from "next/server";
import { db } from "@/lib/db/client";
import { projects, promptTemplates, reviews, projectRules } from "@/lib/db/schema";
import { projectRuleSchema, reviewSourceSchema } from "@/lib/validation/schemas";
import { normalizeReviewSource } from "@/lib/review/ingest";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const projectId = url.searchParams.get("projectId");
  const from = url.searchParams.get("from");
  const to = url.searchParams.get("to");

  const where = [];
  if (projectId) where.push(eq(reviews.projectId, projectId));
  if (from) where.push(gte(reviews.createdAt, new Date(from)));
  if (to) where.push(lte(reviews.completedAt, new Date(to)));

  const data = await db.query.reviews.findMany({
    where: where.length ? and(...where) : undefined,
    orderBy: [desc(reviews.createdAt)],
    with: {
      findings: {
        columns: {
          id: true
        }
      }
    }
  });
  return NextResponse.json(
    data.map((review) => ({
      ...review,
      findingCount: review.findings.length
    }))
  );
}

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = reviewSourceSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues }, { status: 400 });
  }
  const source = parsed.data;
  const project = await db.query.projects.findFirst({
    where: eq(projects.id, source.projectId)
  });

  if (!project) {
    return NextResponse.json({ error: "Project does not exist." }, { status: 404 });
  }

  const unifiedDiff = await normalizeReviewSource(source);
  const projectContext =
    source.projectContext?.filter((entry) => Boolean(entry.path) && Boolean(entry.content)) ?? [];
  const sourceMetadata = {
    ...(source.inputType === "github_pr"
      ? { githubPrUrl: source.githubPrUrl }
      : {}),
    ...(source.inputType === "files" ? { files: source.files.map((f) => f.path) } : {}),
    ...(projectContext.length ? { projectContext } : {}),
    inputType: source.inputType
  };

  const templateId = source.promptTemplateId ?? null;
  const projectTemplate = templateId
    ? await db.query.promptTemplates.findFirst({
      where: and(
        eq(promptTemplates.id, templateId),
        eq(promptTemplates.projectId, project.id)
      )
    })
    : null;

  const inserted = await db
    .insert(reviews)
    .values({
      projectId: project.id,
      title: source.title,
      sourceType: source.inputType,
      sourceMetadata,
      status: "pending",
      unifiedDiff
    })
    .returning({ id: reviews.id, sourceMetadata: reviews.sourceMetadata });

  const row = inserted[0];
  if (!row) {
    return NextResponse.json({ error: "Could not create review." }, { status: 500 });
  }

  const rules = await db.query.projectRules.findFirst({
    where: eq(projectRules.projectId, project.id)
  });
  const parsedRules = source.rules ? projectRuleSchema.safeParse(source.rules) : null;
  if (parsedRules?.success) {
    if (rules) {
      await db.update(projectRules).set({
        language: parsedRules.data.language,
        framework: parsedRules.data.framework ?? "",
        preferredPatterns: parsedRules.data.preferredPatterns,
        ignorePatterns: parsedRules.data.ignorePatterns
      }).where(eq(projectRules.projectId, project.id));
    } else {
      await db.insert(projectRules).values({
        projectId: project.id,
        language: parsedRules.data.language,
        framework: parsedRules.data.framework ?? "",
        preferredPatterns: parsedRules.data.preferredPatterns,
        ignorePatterns: parsedRules.data.ignorePatterns
      });
    }
  }

  const template = source.promptTemplateId
    ? projectTemplate?.systemPrompt
    : (await db.query.promptTemplates.findFirst({
      where: and(eq(promptTemplates.projectId, project.id), eq(promptTemplates.isActive, true))
    }))?.systemPrompt;

  await db
    .update(reviews)
    .set({ sourceMetadata: { ...sourceMetadata, template, rules: rules ? { ...rules } : undefined } })
    .where(eq(reviews.id, row.id));

  return NextResponse.json({
    reviewId: row.id,
    unifiedDiff,
    sourceMetadata: row.sourceMetadata,
    status: "pending"
  });
}
