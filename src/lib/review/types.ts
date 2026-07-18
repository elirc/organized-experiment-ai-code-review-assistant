import type { ReviewSeverity } from "@/lib/db/schema";

export type ReviewInputType = "diff" | "code" | "files" | "github_pr";

export interface ReviewFinding {
  id: string;
  file: string;
  startLine: number;
  endLine: number;
  severity: ReviewSeverity;
  message: string;
  explanation?: string;
}

export interface ReviewFindingView {
  id: string;
  filePath: string;
  startLine: number;
  endLine: number;
  severity: ReviewSeverity;
  message: string;
  explanation?: string;
  diffLinePosition?: number | null;
}

export interface ReviewRecord {
  id: string;
  title?: string | null;
  sourceType: ReviewInputType;
  unifiedDiff?: string | null;
  status: string;
  summary?: string | null;
  createdAt: string;
  completedAt?: string | null;
  inputTokens?: number | null;
  outputTokens?: number | null;
  estimatedCostUsd?: number | null;
  findings?: ReviewFindingView[];
}
