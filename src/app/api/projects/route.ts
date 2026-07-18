import { db } from "@/lib/db/client";
import { projectRules, projects, promptTemplates } from "@/lib/db/schema";
import { projectCreateSchema } from "@/lib/validation/schemas";
import { NextResponse } from "next/server";

export async function GET() {
  const data = await db.query.projects.findMany({
    with: {
      rules: true,
      templates: true
    }
  });
  return NextResponse.json(data);
}

export async function POST(request: Request) {
  const body = await request.json();
  const parsed = projectCreateSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: parsed.error.issues }, { status: 400 });
  }
  const project = (
    await db
      .insert(projects)
      .values({
        name: parsed.data.name,
        slug: parsed.data.slug,
        description: parsed.data.description
      })
      .returning()
  )[0];

  if (!project) {
    return NextResponse.json({ error: "Failed creating project." }, { status: 500 });
  }

  await db.insert(projectRules).values({
    projectId: project.id,
    language: "typescript",
    framework: "unknown",
    preferredPatterns: ["strictNullChecks"],
    ignorePatterns: ["node_modules/", "dist/"]
  });

  await db.insert(promptTemplates).values({
    projectId: project.id,
    name: "Default",
    reviewType: "general",
    systemPrompt:
      "Review changes for correctness, reliability, security, and maintainability.",
    isActive: true,
    version: 1
  });

  return NextResponse.json(project, { status: 201 });
}
