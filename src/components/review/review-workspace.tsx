"use client";

import { type ChangeEvent, type FormEvent, useMemo, useState } from "react";
import { DiffViewer } from "@/components/review/diff-viewer";
import type { ReviewFindingView, ReviewRecord } from "@/lib/review/types";

type InputType = "diff" | "code" | "files" | "github_pr";

type ReviewPayload = {
  inputType: InputType;
  projectId: string;
  title?: string;
  diff?: string;
  filePath?: string;
  code?: string;
  files?: { path: string; content: string }[];
  githubPrUrl?: string;
  rules?: unknown;
  promptTemplateId?: string;
  projectContext?: { path: string; content: string }[];
};

type FileDraft = { path: string; content: string };

const defaultRules = JSON.stringify(
  {
    language: "typescript",
    framework: "",
    preferredPatterns: ["strictNullChecks", "avoid any"],
    ignorePatterns: ["node_modules/", "dist/"]
  },
  null,
  2
);

export function ReviewWorkspace() {
  const [inputType, setInputType] = useState<InputType>("diff");
  const [projectId, setProjectId] = useState("");
  const [title, setTitle] = useState("");
  const [diffText, setDiffText] = useState("");
  const [filePath, setFilePath] = useState("");
  const [codeText, setCodeText] = useState("");
  const [files, setFiles] = useState<FileDraft[]>([]);
  const [githubPrUrl, setGithubPrUrl] = useState("");
  const [rulesText, setRulesText] = useState(defaultRules);
  const [projectContextText, setProjectContextText] = useState("");
  const [isRunning, setIsRunning] = useState(false);
  const [review, setReview] = useState<ReviewRecord | null>(null);
  const [activeUnifiedDiff, setActiveUnifiedDiff] = useState("");
  const [findings, setFindings] = useState<ReviewFindingView[]>([]);
  const [inputTokens, setInputTokens] = useState(0);
  const [outputTokens, setOutputTokens] = useState(0);
  const [error, setError] = useState("");

  const preview = useMemo(() => {
    return {
      inputType,
      projectId: projectId.trim(),
      title: title.trim() || undefined,
      diff: diffText,
      filePath: filePath.trim() || undefined,
      code: codeText,
      files: files.length ? files : undefined,
      githubPrUrl: githubPrUrl.trim() || undefined,
      rules: safeParse(rulesText),
      projectContext: parseProjectContext(projectContextText)
    };
  }, [inputType, projectId, title, diffText, filePath, codeText, files, githubPrUrl, rulesText, projectContextText]);

  const estimatedInputTokens = useMemo(() => {
    if (inputType === "diff") return Math.ceil((preview.diff?.length ?? 0) / 4);
    if (inputType === "code") return Math.ceil(((preview.code?.length ?? 0) + (preview.filePath?.length ?? 0)) / 4);
    if (inputType === "files") {
      return Math.ceil((preview.files?.reduce((total, file) => total + file.content.length, 0) ?? 0) / 4);
    }
    return 1000;
  }, [inputType, preview]);
  const isOverBudgetLikely = estimatedInputTokens > 16_000;

  const isReady = useMemo(() => {
    if (!preview.projectId) return false;
    if (inputType === "diff") return Boolean(preview.diff);
    if (inputType === "code") return Boolean(preview.filePath && preview.code);
    if (inputType === "files") return files.length > 0;
    return Boolean(preview.githubPrUrl);
  }, [inputType, preview, files]);

  const onFileUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const selected = event.target.files;
    if (!selected) return;
    const next: FileDraft[] = [];
    for (const file of Array.from(selected)) {
      const text = await file.text();
      next.push({ path: file.name, content: text });
    }
    setFiles((current) => [...current, ...next]);
  };

  const startReview = async (event: FormEvent) => {
    event.preventDefault();
    if (!isReady || isRunning) return;
    setIsRunning(true);
    setError("");
    setFindings([]);
    setReview(null);
    setInputTokens(0);
    setOutputTokens(0);
    try {
      const createResponse = await fetch("/api/reviews", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(preview)
      });
      const createPayload = await createResponse.json();
      if (!createResponse.ok) throw new Error(createPayload?.error ?? "Failed to create review");
      const reviewId = createPayload.reviewId as string;
      const reviewDiff = createPayload.unifiedDiff as string;
      setActiveUnifiedDiff(reviewDiff || "");

      const stream = new EventSource(`/api/reviews/${reviewId}/stream`);
      stream.addEventListener("finding", (event) => {
        const parsed = safeParseJson<ReviewFindingView>(event.data);
        if (!parsed) return;
        setFindings((current) => [
          ...current,
          {
            ...parsed,
            filePath: parsed.file,
            diffLinePosition: parsed.diffLinePosition
          } as ReviewFindingView
        ]);
      });

      stream.addEventListener("usage", (event) => {
        const data = safeParseJson<{ inputTokens: number; outputTokens: number }>(event.data);
        if (!data) return;
        setInputTokens(data.inputTokens);
        setOutputTokens(data.outputTokens);
      });

      stream.addEventListener("status", () => {
        setReview((prev) =>
          prev ? { ...prev, status: "running", summary: prev.summary ?? "Running model..." } : null
        );
      });

      stream.addEventListener("done", async () => {
        stream.close();
        const reviewResponse = await fetch(`/api/reviews/${reviewId}`);
        const finalReview: ReviewRecord = await reviewResponse.json();
        if (finalReview.unifiedDiff) setActiveUnifiedDiff(finalReview.unifiedDiff);
        setReview(finalReview);
        setIsRunning(false);
      });

      stream.addEventListener("error", async () => {
        stream.close();
        const reviewResponse = await fetch(`/api/reviews/${reviewId}`);
        const failedReview = await reviewResponse.json();
        setReview(failedReview);
        setError("Review failed to complete.");
        setIsRunning(false);
      });

      setReview({ id: reviewId, title, status: "running", sourceType: inputType, createdAt: new Date().toISOString() } as ReviewRecord);
    } catch (err) {
      setError((err as Error).message);
      setIsRunning(false);
    }
  };

  return (
    <section className="panel">
      <form onSubmit={startReview} className="toolbar" style={{ alignItems: "flex-start", gap: "0.9rem" }}>
        <div style={{ flex: 1, minWidth: 250 }}>
          <label>
            <strong>Project ID</strong>
            <input
              className="input"
              value={projectId}
              onChange={(event) => setProjectId(event.target.value)}
              placeholder="e.g. 4d8f..."
              required
            />
          </label>
        </div>
        <div style={{ flex: 1, minWidth: 220 }}>
          <label>
            <strong>Input Type</strong>
            <select className="select input" value={inputType} onChange={(event) => setInputType(event.target.value as InputType)}>
              <option value="diff">Unified diff</option>
              <option value="code">Single code file</option>
              <option value="files">Upload files</option>
              <option value="github_pr">GitHub PR URL</option>
            </select>
          </label>
        </div>
        <div style={{ width: 360 }}>
          <label>
            <strong>Review title (optional)</strong>
            <input
              className="input"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g. auth middleware review"
            />
          </label>
        </div>
        <div style={{ width: "100%" }}>
          {inputType === "diff" ? (
            <label>
              <strong>Paste unified diff</strong>
              <textarea
                className="textarea"
                value={diffText}
                onChange={(event) => setDiffText(event.target.value)}
                placeholder="diff --git a/src/app.tsx b/src/app.tsx..."
              />
            </label>
          ) : inputType === "code" ? (
            <>
              <label>
                <strong>File path</strong>
                <input
                  className="input"
                  value={filePath}
                  onChange={(event) => setFilePath(event.target.value)}
                  placeholder="src/lib/auth.ts"
                />
              </label>
              <label>
                <strong>File content</strong>
                <textarea
                  className="textarea"
                  value={codeText}
                  onChange={(event) => setCodeText(event.target.value)}
                  placeholder="paste code"
                />
              </label>
            </>
          ) : inputType === "files" ? (
            <label>
              <strong>Upload files</strong>
              <input className="input" type="file" multiple onChange={onFileUpload} />
              <p className="small">{files.length} files loaded.</p>
            </label>
          ) : (
            <label>
              <strong>GitHub PR URL</strong>
              <input
                className="input"
                value={githubPrUrl}
                onChange={(event) => setGithubPrUrl(event.target.value)}
                placeholder="https://github.com/org/repo/pull/123"
              />
            </label>
          )}
        </div>
      <div style={{ width: "100%" }}>
        <label>
          <strong>Project rules JSON</strong>
          <textarea
            className="textarea"
            value={rulesText}
            onChange={(event) => setRulesText(event.target.value)}
            placeholder='{"language":"typescript","framework":"nextjs","preferredPatterns":[],"ignorePatterns":[]}'
          />
        </label>
      </div>
      <div style={{ width: "100%" }}>
        <label>
          <strong>Optional project context (JSON array)</strong>
          <textarea
            className="textarea"
            value={projectContextText}
            onChange={(event) => setProjectContextText(event.target.value)}
            placeholder='[{"path":"src/lib/auth.ts","content":"export ..."}]'
          />
          <p className="small">Upload snippets to help Anthropic anchor findings with nearby project context.</p>
        </label>
      </div>
        <button className="btn-primary" type="submit" disabled={!isReady || isRunning}>
          {isRunning ? "Reviewing..." : "Run AI Review"}
        </button>
      </form>

      {error ? <p style={{ color: "var(--critical)" }}>{error}</p> : null}

      <div style={{ marginTop: "0.8rem" }} className="small">
        Token usage: {inputTokens.toLocaleString()} input / {outputTokens.toLocaleString()} output
        <span style={{ display: "block" }}>
          Estimated input size: ~{estimatedInputTokens.toLocaleString()} tokens
        </span>
      </div>
      {isOverBudgetLikely ? (
        <p className="small" style={{ color: "var(--warning)" }}>
          This payload is large. Claude token usage can increase quickly. Continue if this is expected.
        </p>
      ) : null}

      {review?.summary ? <p style={{ marginTop: "0.6rem" }}>{review.summary}</p> : null}

      {findings.length > 0 ? (
      <DiffViewer
          diff={activeUnifiedDiff || diffText || ""}
          findings={findings}
        />
      ) : null}

      {review?.status === "complete" ? (
        <p className="small" style={{ marginTop: "1rem" }}>
          Review finished. Open share/export actions in the review detail page.
        </p>
      ) : null}
    </section>
  );
}

function safeParse(value: string) {
  try {
    return JSON.parse(value);
  } catch {
    return undefined;
  }
}

function safeParseJson<T>(value: string): T | null {
  try {
    return JSON.parse(value) as T;
  } catch {
    return null;
  }
}

function parseProjectContext(value: string) {
  const parsed = safeParse(value);
  if (!Array.isArray(parsed)) return undefined;
  const normalized = parsed
    .filter((entry): entry is { path: string; content: string } => {
      return (
        Boolean(entry) &&
        typeof entry === "object" &&
        typeof (entry as { path: string }).path === "string" &&
        typeof (entry as { content: string }).content === "string"
      );
    })
    .map((entry) => ({ path: entry.path, content: entry.content }));
  return normalized.length ? normalized : undefined;
}
