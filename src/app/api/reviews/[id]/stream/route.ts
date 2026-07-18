export const runtime = "nodejs";

import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { reviews, projectRules, promptTemplates } from "@/lib/db/schema";
import { streamReviewForDiff } from "@/lib/review/anthropic-review";

type RouteContext = { params: { id: string } };

function sse(event: string, data: unknown) {
  return `event: ${event}\ndata: ${JSON.stringify(data)}\n\n`;
}

export async function GET(_request: Request, { params }: RouteContext) {
  const review = await db.query.reviews.findFirst({
    where: eq(reviews.id, params.id),
  });

  if (!review) {
    return new Response("Review not found", { status: 404 });
  }

  const template = await db.query.promptTemplates.findFirst({
    where: and(eq(promptTemplates.projectId, review.projectId), eq(promptTemplates.isActive, true))
  });
  const rules = await db.query.projectRules.findFirst({
    where: eq(projectRules.projectId, review.projectId)
  });
  const sourceMetadata = (review.sourceMetadata ?? {}) as Record<string, unknown>;
  const rawProjectContext = Array.isArray(sourceMetadata.projectContext)
    ? sourceMetadata.projectContext
    : [];
  const contextFiles = rawProjectContext
    .map((entry) => {
      if (!entry || typeof entry !== "object") return null;
      const { path, content } = entry as { path?: unknown; content?: unknown };
      if (typeof path !== "string" || !path.trim() || typeof content !== "string") return null;
      return { path: path.trim(), content };
    })
    .filter((entry): entry is { path: string; content: string } => Boolean(entry));

  const stream = new ReadableStream({
    async start(controller) {
      const encoder = new TextEncoder();
      const push = (event: string, payload: unknown) =>
        controller.enqueue(encoder.encode(sse(event, payload)));

      push("status", { message: "Starting review stream..." });
      try {
        for await (const event of streamReviewForDiff(params.id, review.unifiedDiff, {
          projectRules: rules
            ? {
                language: rules.language,
                framework: rules.framework ?? undefined,
                preferredPatterns: rules.preferredPatterns ?? [],
                ignorePatterns: rules.ignorePatterns ?? []
              }
            : undefined,
          template: template?.systemPrompt,
          contextFiles
        })) {
          if (event.kind === "finding") {
            push("finding", {
              id: event.data.id,
              file: event.data.file,
              startLine: event.data.startLine,
              endLine: event.data.endLine,
              severity: event.data.severity,
              message: event.data.message,
              explanation: event.data.explanation,
              diffLinePosition: event.data.diffLinePosition
            });
          }
          if (event.kind === "usage") {
            push("usage", event.data);
          }
          if (event.kind === "summary") {
            push("summary", event.data);
          }
          if (event.kind === "status") {
            push("status", event.data);
          }
          if (event.kind === "done") {
            push("done", event.data);
          }
        }
      } catch (error) {
        push("error", { message: (error as Error).message });
      } finally {
        controller.close();
      }
    }
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive"
    }
  });
}
