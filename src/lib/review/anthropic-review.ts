import { randomUUID } from "crypto";
import Anthropic from "@anthropic-ai/sdk";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db/client";
import { reviewFindings, reviews } from "@/lib/db/schema";
import { findPositionForRange, parseUnifiedDiffToMaps, splitDiffByFiles } from "@/lib/diff/parse";
import { PartialJsonAccumulator, safeParseJson } from "@/lib/streaming/partial-json";
import { renderChunkPrompt, findingTool, summaryTool } from "@/lib/review/prompt";
import { reviewFindingSchema } from "@/lib/validation/schemas";
import { retrieveContextSnippets } from "@/lib/review/rag";

const client = new Anthropic({ apiKey: process.env.ANTHROPIC_API_KEY });

const MODEL = process.env.ANALYSIS_MODEL ?? "claude-3-5-sonnet-20241022";

type ToolName = "review_finding" | "review_summary" | string;

export type ReviewStreamEvent =
  | {
      kind: "finding";
      data: {
        id: string;
        file: string;
        startLine: number;
        endLine: number;
        severity: "critical" | "warning" | "suggestion" | "praise";
        message: string;
        explanation?: string;
        diffLinePosition: number | null;
      };
    }
  | {
      kind: "status";
      data: { message: string };
    }
  | {
      kind: "usage";
      data: { inputTokens: number; outputTokens: number };
    }
  | {
      kind: "summary";
      data: { summary: string; risk: "low" | "medium" | "high"; chunkIndex: number };
    }
  | {
      kind: "done";
      data: { summary?: string; risk?: "low" | "medium" | "high" };
    };

export async function* streamReviewForDiff(
  reviewId: string,
  diff: string,
  options: {
    projectRules?: {
      language: string;
      framework?: string | null;
      preferredPatterns: string[];
      ignorePatterns: string[];
    };
    contextFiles?: { path: string; content: string }[];
    template?: string;
    chunkSize?: number;
  }
): AsyncGenerator<ReviewStreamEvent> {
  const map = parseUnifiedDiffToMaps(diff);
  const chunks = splitDiffByFiles(diff, options.chunkSize ?? 16_000);
  const accumulator = new PartialJsonAccumulator();
  const handledToolCalls = new Set<string>();
  const toolNameByBlockIndex = new Map<number, string>();
  const toolNameByBlockId = new Map<string, string>();

  await db.update(reviews).set({ status: "running" }).where(eq(reviews.id, reviewId));

  let priorSummary = "";
  let finalSummary = "";
  let finalRisk: "low" | "medium" | "high" = "low";
  let inputTokens = 0;
  let outputTokens = 0;

  try {
    for (let chunkIndex = 0; chunkIndex < chunks.length; chunkIndex++) {
      const chunk = chunks[chunkIndex];
      yield { kind: "status", data: { message: `Reviewing chunk ${chunkIndex + 1}/${chunks.length}` } };

      const context = retrieveContextSnippets(
        chunk.raw,
        options.contextFiles ?? [],
        3
      );

      const systemPrompt = renderChunkPrompt({
        chunk: chunk.raw,
        chunkIndex,
        totalChunks: chunks.length,
        rules: options.projectRules,
        priorSummary,
        additionalContext: context,
        template: options.template
      });

      const stream = await client.messages.create({
        model: MODEL,
        max_tokens: 8192,
        messages: [{ role: "user", content: systemPrompt }],
        tools: [findingTool, summaryTool],
        stream: true
      });

      const finalizeToolPayload = async (params: {
        toolCallKey: string;
        toolName: ToolName;
        payload: string;
      }): Promise<ReviewStreamEvent | null> => {
        if (handledToolCalls.has(params.toolCallKey)) return null;
        const parsedPayload = await handleToolPayload({
          toolName: params.toolName,
          payload: params.payload,
          map: map.filePositionMaps,
          onSummary: (summary, risk) => {
            priorSummary = `${priorSummary}\n- ${summary}`;
            finalSummary = summary;
            finalRisk = risk;
          }
        });
        if (!parsedPayload) return null;
        handledToolCalls.add(params.toolCallKey);

        if (parsedPayload.kind === "summary") {
          return { kind: "summary", data: { ...parsedPayload, chunkIndex } };
        }

        const finding = parsedPayload.value;
        const id = randomUUID();
        await db.insert(reviewFindings).values({
          id,
          reviewId,
          filePath: finding.file,
          startLine: finding.startLine,
          endLine: finding.endLine,
          severity: finding.severity,
          message: finding.message,
          explanation: finding.explanation,
          diffLinePosition: finding.diffLinePosition,
          chunkIndex
        });
        return {
          kind: "finding",
          data: { ...finding, id }
        };
      };

      const getToolCallKey = (indexOrId: number | string | undefined, fallback: ToolName) => {
        if (typeof indexOrId === "number") return `index:${indexOrId}`;
        if (typeof indexOrId === "string" && indexOrId.length > 0) return `id:${indexOrId}`;
        return `tool:${fallback}:${chunkIndex}:${Math.random()}`;
      };

      for await (const rawEvent of stream) {
        const event = rawEvent as any;
        if (!event || typeof event !== "object") continue;

        if (event.type === "message_delta" && event.delta?.usage) {
          inputTokens = event.delta.usage.input_tokens ?? inputTokens;
          outputTokens = event.delta.usage.output_tokens ?? outputTokens;
          yield { kind: "usage", data: { inputTokens, outputTokens } };
        }

        if (event.type === "message_stop" && event.message?.usage) {
          inputTokens = event.message.usage.input_tokens ?? inputTokens;
          outputTokens = event.message.usage.output_tokens ?? outputTokens;
          yield { kind: "usage", data: { inputTokens, outputTokens } };
        }

        if (event.type === "content_block_start" && event.content_block?.type === "tool_use") {
          const contentBlock = event.content_block;
          const toolName = contentBlock.name as ToolName | undefined;
          const index = typeof event.index === "number" ? event.index : undefined;
          const id = typeof contentBlock.id === "string" ? contentBlock.id : undefined;
          if (!toolName || (!id && index == null) || handledToolCalls.has(getToolCallKey(id ?? index, toolName))) {
            continue;
          }
          if (typeof index === "number" && typeof toolName === "string") {
            toolNameByBlockIndex.set(index, toolName);
          }
          if (typeof id === "string") {
            toolNameByBlockId.set(id, toolName);
          }

          const key = getToolCallKey(id ?? index, toolName);
          if (contentBlock.input && typeof contentBlock.input === "object") {
            const payload = JSON.stringify(contentBlock.input);
            const eventOrNull = await finalizeToolPayload({ toolCallKey: key, toolName, payload });
            if (eventOrNull) yield eventOrNull;
          } else if (typeof contentBlock.input === "string" && contentBlock.input.length > 0) {
            const maybeJson = contentBlock.input.trim();
            if (safeParseJson(maybeJson).ok) {
              const eventOrNull = await finalizeToolPayload({
                toolCallKey: key,
                toolName,
                payload: maybeJson
              });
              if (eventOrNull) yield eventOrNull;
            }
          }
          continue;
        }

        if (event.type === "content_block_delta" && event.delta) {
          const partial =
            event.delta.partial_json ??
            event.delta.input_json_delta ??
            event.delta.partialJson ??
            null;
          if (!partial) continue;

          const index = typeof event.index === "number" ? event.index : undefined;
          const id = event.id;
          const key = getToolCallKey(id ?? index, event.content_block?.type === "tool_use" ? event.content_block.name : "tool_use");
          if (handledToolCalls.has(key)) continue;

          const toolName =
            (typeof index === "number"
              ? toolNameByBlockIndex.get(index)
              : typeof id === "string"
                ? toolNameByBlockId.get(id)
                : undefined) ?? undefined;
          if (!toolName) continue;

          const completed = accumulator.addBlock(key, String(partial));
          if (!completed) continue;

          const eventOrNull = await finalizeToolPayload({ toolCallKey: key, toolName, payload: completed });
          if (eventOrNull) yield eventOrNull;
          continue;
        }

        if (event.type === "message" && Array.isArray(event.content)) {
          for (const item of event.content) {
            if (item.type === "tool_use") {
              const toolName = item.name as ToolName | undefined;
              const key = getToolCallKey(item.id, toolName ?? "tool_use");
              if (!toolName || handledToolCalls.has(key)) continue;
              if (typeof item.input === "object") {
                const eventOrNull = await finalizeToolPayload({
                  toolCallKey: key,
                  toolName,
                  payload: JSON.stringify(item.input)
                });
                if (eventOrNull) yield eventOrNull;
              }
            }
          }
        }
      }
    }

    await db.update(reviews).set({
      status: "complete",
      summary: finalSummary,
      inputTokens,
      outputTokens,
      estimatedCostUsd: (inputTokens * 0.0026 + outputTokens * 0.0064) / 1000,
      completedAt: new Date()
    }).where(eq(reviews.id, reviewId));
    yield { kind: "done", data: { summary: finalSummary, risk: finalRisk } };
  } catch (error) {
    await db.update(reviews).set({ status: "error" }).where(eq(reviews.id, reviewId));
    throw error;
  }
}

async function handleToolPayload(params: {
  toolName: string;
  payload: string;
  map: ReturnType<typeof parseUnifiedDiffToMaps>["filePositionMaps"];
  onSummary?: (summary: string, risk: "low" | "medium" | "high") => void;
}): Promise<
  | { kind: "finding"; value: ReturnType<typeof buildFindingFromPayload> }
  | { kind: "summary"; summary: string; risk: "low" | "medium" | "high" }
  | null
> {
  const parsed = safeParseJson(params.payload);
  if (!parsed.ok) return null;

  if (params.toolName === "review_finding") {
    const parsedFinding = reviewFindingSchema.safeParse(parsed.value);
    if (!parsedFinding.success) return null;
    const mappedPos = findPositionForRange(
      params.map,
      parsedFinding.data.file,
      parsedFinding.data.startLine,
      parsedFinding.data.endLine
    );
    return { kind: "finding", value: buildFindingFromPayload(parsedFinding.data, mappedPos) };
  }

  if (params.toolName === "review_summary") {
    const summary = parsed.value as {
      summary?: unknown;
      risk?: unknown;
    };
    if (typeof summary.summary === "string" && typeof summary.risk === "string") {
      const risk = normalizeRisk(summary.risk);
      if (params.onSummary) params.onSummary(summary.summary, risk);
      return { kind: "summary", summary: summary.summary, risk };
    }
  }
  return null;
}

function buildFindingFromPayload(
  data: {
    file: string;
    startLine: number;
    endLine: number;
    severity: "critical" | "warning" | "suggestion" | "praise";
    message: string;
    explanation?: string;
  },
  position: number | null
) {
  return {
    ...data,
    diffLinePosition: position
  };
}

function normalizeRisk(value: string): "low" | "medium" | "high" {
  const normalized = value.toLowerCase();
  if (normalized === "medium" || normalized === "high") return normalized;
  return "low";
}
