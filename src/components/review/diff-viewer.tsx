"use client";

import { useMemo, useState } from "react";
import type { ReviewFindingView } from "@/lib/review/types";
import { parseUnifiedDiffToMaps } from "@/lib/diff/parse";

type ViewerMode = "split" | "unified";

type AnnotatedFinding = ReviewFindingView & { icon: string };

interface DiffViewerProps {
  diff: string;
  findings: ReviewFindingView[];
}

function severityIcon(severity: ReviewFindingView["severity"]) {
  switch (severity) {
    case "critical":
      return "!!";
    case "warning":
      return "!!";
    case "suggestion":
      return "->";
    case "praise":
      return "[+]";
    default:
      return "•";
  }
}

function annotateFindings(findings: ReviewFindingView[]): AnnotatedFinding[] {
  return findings.map((finding) => ({
    ...finding,
    icon: severityIcon(finding.severity)
  }));
}

export function DiffViewer({ diff, findings }: DiffViewerProps) {
  const [mode, setMode] = useState<ViewerMode>("split");
  const parsed = useMemo(() => parseUnifiedDiffToMaps(diff), [diff]);
  const annotated = useMemo(() => annotateFindings(findings), [findings]);

  const byFile = annotated.reduce<Record<string, AnnotatedFinding[]>>((acc, finding) => {
    acc[finding.filePath] = acc[finding.filePath] || [];
    acc[finding.filePath].push(finding);
    return acc;
  }, {});

  return (
    <section className="panel">
      <div className="toolbar">
        <div>
          <strong>Review Diff</strong>
          <p className="small" style={{ marginTop: 0 }}>
            Inline annotations are anchored directly to diff lines below.
          </p>
        </div>
        <button
          type="button"
          className="btn-primary"
          onClick={() => setMode(mode === "split" ? "unified" : "split")}
        >
          Toggle {mode === "split" ? "Unified" : "Split"} view
        </button>
      </div>
      <div className="diff-viewer" aria-live="polite">
        {parsed.files.length === 0 ? (
          <p className="small">No diff to render.</p>
        ) : null}
        {parsed.files.map((file) => {
          const allLines = file.hunks.flatMap((h) => h.lines);
          const fileFindings = byFile[file.filePath] ?? [];
          return (
            <article key={file.filePath} style={{ marginBottom: "1.2rem" }}>
              <h4 style={{ margin: "0.2rem 0 0.35rem" }}>{file.filePath}</h4>
              <div style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden" }}>
                {allLines.map((line, lineIndex) => {
                  const cls =
                    line.lineType === "add"
                      ? "diff-add"
                      : line.lineType === "del"
                        ? "diff-del"
                        : "diff-context";
                  const matching = fileFindings.filter((finding) => {
                    if (finding.diffLinePosition != null) {
                      return finding.diffLinePosition === line.diffPosition;
                    }
                    const inNew =
                      line.newLineNumber !== null &&
                      finding.startLine <= line.newLineNumber &&
                      line.newLineNumber <= finding.endLine;
                    const inOld =
                      line.oldLineNumber !== null &&
                      finding.startLine <= line.oldLineNumber &&
                      line.oldLineNumber <= finding.endLine;
                    return inNew || inOld;
                  });
                  const annotationNodes = matching.map((finding) => (
                    <p key={`${finding.id}`} style={{ margin: "0.2rem 0" }}>
                      <span className={`severity-chip severity-${finding.severity}`}>{finding.icon} {finding.severity}</span>{" "}
                      {finding.message}
                    </p>
                  ));
                  return (
                    <div key={`${line.diffPosition}-${lineIndex}`}>
                      <div className={`diff-row ${cls}`}>
                        {mode === "split" ? (
                          <>
                            <span style={{ color: "var(--muted)" }}>{line.oldLineNumber ?? ""}</span>
                            <span style={{ color: "var(--muted)" }}>{line.newLineNumber ?? ""}</span>
                          </>
                        ) : (
                          <span style={{ color: "var(--muted)" }}>{line.newLineNumber ?? line.oldLineNumber ?? ""}</span>
                        )}
                        <span style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>
                          {line.lineType === "add" ? "+" : line.lineType === "del" ? "-" : " "}
                          {line.content}
                        </span>
                        <span />
                        {mode === "split" ? null : <span />}
                      </div>
                      {annotationNodes.length ? (
                        <div key={`${line.diffPosition}-${lineIndex}-ann`} className="inline-comment">
                          {annotationNodes}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </article>
          );
        })}
      </div>
    </section>
  );
}
