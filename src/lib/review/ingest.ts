import { toCodeDiffFromFiles, toPatchFromCodeSnippet } from "@/lib/diff/parse";
import { parseGitHubPrUrl, fetchPullRequestDiff } from "@/lib/github/github-client";

export async function normalizeReviewSource(payload: {
  inputType: "diff" | "code" | "files" | "github_pr";
  diff?: string;
  filePath?: string;
  code?: string;
  files?: { path: string; content: string }[];
  githubPrUrl?: string;
  projectContext?: { path: string; content: string }[];
}) {
  if (payload.inputType === "diff") {
    return payload.diff?.trim() ?? "";
  }

  if (payload.inputType === "code") {
    if (!payload.code || !payload.filePath) {
      throw new Error("code input requires filePath and code");
    }
    return toPatchFromCodeSnippet(payload.filePath, payload.code);
  }

  if (payload.inputType === "files") {
    if (!payload.files?.length) throw new Error("files input requires non-empty file array");
    return toCodeDiffFromFiles(payload.files);
  }

  if (payload.inputType === "github_pr") {
    if (!payload.githubPrUrl) throw new Error("github_pr input requires githubPrUrl");
    const parsed = parseGitHubPrUrl(payload.githubPrUrl);
    return fetchPullRequestDiff(parsed.owner, parsed.repo, parsed.number);
  }

  throw new Error("Unsupported input type");
}
