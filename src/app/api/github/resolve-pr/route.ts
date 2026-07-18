import { NextResponse } from "next/server";
import { parseGitHubPrUrl, fetchPullRequestDiff } from "@/lib/github/github-client";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const input = url.searchParams.get("url");
  if (!input) {
    return NextResponse.json({ error: "Missing url query param." }, { status: 400 });
  }
  let parsed;
  try {
    parsed = parseGitHubPrUrl(input);
  } catch {
    return NextResponse.json({ error: "Invalid GitHub PR URL." }, { status: 400 });
  }
  const diff = await fetchPullRequestDiff(parsed.owner, parsed.repo, parsed.number);
  return NextResponse.json({ diff });
}
