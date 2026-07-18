import { Octokit } from "@octokit/rest";

const octokit = process.env.GITHUB_APP_TOKEN
  ? new Octokit({ auth: process.env.GITHUB_APP_TOKEN })
  : null;

export interface GitHubPatchFile {
  filename: string;
  patch: string;
}

export async function fetchPullRequestDiff(owner: string, repo: string, pullNumber: number): Promise<string> {
  if (!octokit) {
    throw new Error("GITHUB_APP_TOKEN is not configured");
  }

  const files: GitHubPatchFile[] = [];
  let page = 1;
  while (true) {
    const response = await octokit.request("GET /repos/{owner}/{repo}/pulls/{pull_number}/files", {
      owner,
      repo,
      pull_number: pullNumber,
      per_page: 100,
      page
    });
    const batch = (response.data ?? []) as GitHubPatchFile[];
    files.push(...batch);
    if (batch.length < 100) break;
    page += 1;
  }

  const filtered = files.filter((file) => file.patch);
  const raw = filtered
    .map((file) => {
      const lines = file.patch
        .split(/\r?\n/)
        .map((line) => line.replace(/\r/g, ""));
      const header = [
        `diff --git a/${file.filename} b/${file.filename}`,
        `--- a/${file.filename}`,
        `+++ b/${file.filename}`
      ];
      return [...header, ...lines].join("\n");
    })
    .join("\n");
  return raw;
}

export function parseGitHubPrUrl(url: string): { owner: string; repo: string; number: number } {
  const match = url.match(/github\.com\/([^/]+)\/([^/]+)\/pull\/(\d+)/i);
  if (!match) {
    throw new Error(`Invalid GitHub PR URL: ${url}`);
  }
  return { owner: match[1], repo: match[2], number: Number(match[3]) };
}

export async function postReviewComment(
  owner: string,
  repo: string,
  pullNumber: number,
  finding: {
    file: string;
    startLine: number;
    endLine: number;
    message: string;
    severity: "critical" | "warning" | "suggestion" | "praise";
    diffPosition?: number | null;
  },
  githubToken: string
) {
  const client = new Octokit({ auth: githubToken });
  const line = Math.max(finding.startLine, finding.endLine);
  const payload = {
    body: `**${finding.severity.toUpperCase()}**: ${finding.message}`,
    path: finding.file,
    line,
    side: "RIGHT",
    position: finding.diffPosition ?? undefined
  };
  await client.request("POST /repos/{owner}/{repo}/pulls/{pull_number}/comments", {
    owner,
    repo,
    pull_number: pullNumber,
    ...payload
  } as any);
}
