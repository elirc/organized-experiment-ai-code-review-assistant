import { projectRuleSchema, reviewFindingSchema } from "@/lib/validation/schemas";
import { z } from "zod";

export const defaultTemplate = `You are an AI code-review engineer for production systems.
You receive file-by-file unified diffs.
You must call a structured tool for each finding.

Severity meanings:
- critical: will break correctness/security and should be fixed first.
- warning: likely bug or regression risk.
- suggestion: style, maintainability, or performance suggestion.
- praise: strong implementation choice worth reinforcing.

Return concise, actionable comments anchored to changed lines.
Do not include free-form prose findings.
If no issues are found, still return only a final summary tool call.`;

export const findingTool = {
  name: "review_finding",
  description:
    "Emit a single structured finding anchored to a line range in a changed file.",
  input_schema: {
    type: "object",
    properties: {
      file: { type: "string" },
      startLine: { type: "integer", minimum: 0 },
      endLine: { type: "integer", minimum: 0 },
      severity: {
        type: "string",
        enum: ["critical", "warning", "suggestion", "praise"]
      },
      message: { type: "string" },
      explanation: { type: "string" }
    },
    required: ["file", "startLine", "endLine", "severity", "message"],
    additionalProperties: false
  }
};

export const summaryTool = {
  name: "review_summary",
  description:
    "Emit once at the end of chunk processing with a short summary of what was reviewed.",
  input_schema: {
    type: "object",
    properties: {
      summary: { type: "string" },
      risk: { type: "string", enum: ["low", "medium", "high"] }
    },
    required: ["summary", "risk"],
    additionalProperties: false
  }
};

export type ReviewFindingInput = z.infer<typeof reviewFindingSchema>;

export function renderChunkPrompt(params: {
  chunk: string;
  chunkIndex: number;
  totalChunks: number;
  rules?: z.infer<typeof projectRuleSchema>;
  priorSummary?: string;
  additionalContext?: string[];
  template?: string;
}) {
  const {
    chunk,
    chunkIndex,
    totalChunks,
    rules,
    priorSummary,
    additionalContext = [],
    template
  } = params;

  const parts = [
    template || defaultTemplate,
    "Review instructions:",
    `Process chunk ${chunkIndex + 1}/${totalChunks}.`,
    "Output each finding only through the review_finding tool.",
    "Each finding must map to the file and line range present in this chunk.",
    "Use startLine/endLine from the file's NEW lines when possible.",
    "If a finding does not map to new lines, use old lines from the target file.",
    priorSummary ? `Prior chunks summary:\n${priorSummary}` : "No prior summary.",
    rules
      ? [
          "Project rules:",
          `language=${rules.language}`,
          `framework=${rules.framework ?? "unknown"}`,
          `preferredPatterns=${rules.preferredPatterns.join(",")}`,
          `ignorePatterns=${rules.ignorePatterns.join(",")}`
        ].join("\n")
      : "No project rules supplied.",
    additionalContext.length > 0
      ? `Relevant codebase context:\n${additionalContext.join("\n\n")}`
      : "No additional context files.",
    "Chunk diff:",
    "```diff",
    chunk,
    "```"
  ];

  return parts.join("\n\n");
}
