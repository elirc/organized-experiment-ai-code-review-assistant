import { PDFDocument, rgb, StandardFonts } from "pdf-lib";
import type { ReviewSeverity } from "@/lib/db/schema";

type ExportFinding = {
  filePath: string;
  startLine: number;
  endLine: number;
  severity: ReviewSeverity;
  message: string;
  explanation?: string | null;
};

type ExportReview = {
  id: string;
  title?: string | null;
  summary?: string | null;
  findings: ExportFinding[];
};

export function toMarkdownExport(review: ExportReview): string {
  const lines = [
    `# Review ${review.title ?? review.id}`,
    "",
    review.summary ? `## Summary` : "",
    review.summary ?? "",
    "",
    "## Findings",
    ""
  ];

  for (const finding of review.findings) {
    lines.push(
      `### ${finding.severity.toUpperCase()} ${finding.filePath}:${finding.startLine}-${finding.endLine}`,
      finding.message,
      finding.explanation ? finding.explanation : ""
    );
    lines.push("");
  }
  return lines.filter((line) => line !== "").join("\n");
}

function colorForSeverity(severity: ReviewSeverity) {
  switch (severity) {
    case "critical":
      return rgb(0.86, 0.14, 0.14);
    case "warning":
      return rgb(0.92, 0.57, 0.03);
    case "suggestion":
      return rgb(0.11, 0.56, 0.87);
    case "praise":
      return rgb(0.14, 0.7, 0.38);
  }
}

export async function toPdfExport(review: ExportReview): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  let page = doc.addPage([612, 792]);
  const { width, height } = page.getSize();
  const regular = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const marginX = 48;
  let y = height - 56;
  let idx = 0;

  page.drawText(review.title ?? `Review ${review.id}`, {
    x: marginX,
    y,
    size: 20,
    font: bold
  });
  y -= 24;

  if (review.summary) {
    page.drawText("Summary", {
      x: marginX,
      y,
      size: 14,
      font: bold
    });
    y -= 20;
    page.drawText(review.summary.substring(0, 350), {
      x: marginX,
      y,
      size: 10,
      font: regular
    });
    y -= 28;
  }

  for (const finding of review.findings) {
    const heading = `${finding.severity.toUpperCase()} #${idx + 1}: ${finding.filePath}:${finding.startLine}-${finding.endLine}`;
    page.drawText(heading, {
      x: marginX,
      y,
      size: 12,
      font: bold,
      color: colorForSeverity(finding.severity)
    });
    y -= 18;

    page.drawText(finding.message.substring(0, 950), {
      x: marginX + 12,
      y,
      size: 10,
      font: regular
    });
    y -= 20;

    if (finding.explanation) {
      page.drawText(`-> ${finding.explanation}`.substring(0, 950), {
        x: marginX + 12,
        y,
        size: 9,
        font: regular,
        color: rgb(0.3, 0.3, 0.3)
      });
      y -= 16;
    }

    y -= 10;
    if (y < 90) {
      page = doc.addPage([612, 792]);
      y = height - 56;
      idx += 1;
    }
  }

  return doc.save();
}
