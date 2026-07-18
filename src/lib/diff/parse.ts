export interface DiffLine {
  content: string;
  lineType: "add" | "del" | "context" | "meta";
  oldLineNumber: number | null;
  newLineNumber: number | null;
  diffPosition: number;
}

export interface ParsedDiffHunk {
  header: string;
  lines: DiffLine[];
}

export interface ParsedDiffFile {
  oldPath: string;
  newPath: string;
  filePath: string;
  isBinary: boolean;
  rawPatch: string;
  hunks: ParsedDiffHunk[];
}

export interface DiffPositionMap {
  filePath: string;
  lineToPositionNew: Map<number, number>;
  lineToPositionOld: Map<number, number>;
  positionToLine: Map<number, {
    oldLine: number | null;
    newLine: number | null;
    lineType: DiffLine["lineType"];
  }>;
}

export interface ParsedDiffResult {
  files: ParsedDiffFile[];
  filePositionMaps: DiffPositionMap[];
}

const HUNK_HEADER = /^@@\s+-(\d+)(?:,(\d+))?\s+\+(\d+)(?:,(\d+))?\s+@@/;

function addLine(
  target: ParsedDiffFile,
  hunk: ParsedDiffHunk,
  map: DiffPositionMap,
  lineType: DiffLine["lineType"],
  lineContent: string,
  oldLineNumber: number | null,
  newLineNumber: number | null,
  position: number
) {
  const diffLine: DiffLine = {
    content: lineContent,
    lineType,
    oldLineNumber,
    newLineNumber,
    diffPosition: position
  };
  hunk.lines.push(diffLine);
  map.positionToLine.set(position, { oldLine: oldLineNumber, newLine: newLineNumber, lineType });
  if (oldLineNumber !== null) map.lineToPositionOld.set(oldLineNumber, position);
  if (newLineNumber !== null) map.lineToPositionNew.set(newLineNumber, position);
}

export function normalizePath(pathLine: string | undefined): string {
  if (!pathLine) return "";
  return pathLine.replace(/^a\//, "").replace(/^b\//, "").trim();
}

export function parseUnifiedDiffToMaps(diff: string): ParsedDiffResult {
  const lines = diff.split(/\r?\n/);
  const files: ParsedDiffFile[] = [];
  const filePositionMaps: DiffPositionMap[] = [];

  let currentFile: ParsedDiffFile | null = null;
  let map: DiffPositionMap | null = null;
  let currentHunk: ParsedDiffHunk | null = null;
  let oldLine = 0;
  let newLine = 0;
  let diffPosition = 0;
  let rawBuffer: string[] = [];

  for (const rawLine of lines) {
    if (rawLine.startsWith("diff --git")) {
      if (currentFile && map) {
        currentFile.rawPatch = rawBuffer.join("\n");
        files.push(currentFile);
        filePositionMaps.push(map);
      }
      const match = rawLine.match(/diff --git (.+?) (.+)/);
      const filePaths = match ? [match[1].trim(), match[2].trim()] : [];
      currentFile = {
        oldPath: normalizePath(filePaths[0]),
        newPath: normalizePath(filePaths[1]),
        filePath: normalizePath(filePaths[1] || filePaths[0]),
        isBinary: false,
        rawPatch: "",
        hunks: []
      };
      map = {
        filePath: normalizePath(filePaths[1] || filePaths[0]),
        lineToPositionNew: new Map(),
        lineToPositionOld: new Map(),
        positionToLine: new Map()
      };
      oldLine = 0;
      newLine = 0;
      diffPosition = 0;
      rawBuffer = [rawLine];
      continue;
    }

    if (!currentFile || !map) continue;

    rawBuffer.push(rawLine);

    if (rawLine === "--- /dev/null") {
      currentFile.isBinary = currentFile.isBinary || false;
      continue;
    }

    if (rawLine.startsWith("---") || rawLine.startsWith("+++")) {
      continue;
    }

    if (rawLine.startsWith("@@")) {
      const match = rawLine.match(HUNK_HEADER);
      if (!match) {
        continue;
      }
      const [, oldStart, , newStart] = match;
      oldLine = Number(oldStart);
      newLine = Number(newStart);
      currentHunk = {
        header: rawLine,
        lines: []
      };
      currentFile.hunks.push(currentHunk);
      continue;
    }

    if (!currentHunk) {
      continue;
    }

    if (rawLine.startsWith("+") || rawLine.startsWith("-") || rawLine.startsWith(" ")) {
      const marker = rawLine[0];
      const body = rawLine.slice(1);
      diffPosition += 1;
      if (marker === "+") {
        addLine(currentFile, currentHunk, map, "add", body, null, newLine, diffPosition);
        newLine += 1;
      } else if (marker === "-") {
        addLine(currentFile, currentHunk, map, "del", body, oldLine, null, diffPosition);
        oldLine += 1;
      } else {
        addLine(currentFile, currentHunk, map, "context", body, oldLine, newLine, diffPosition);
        oldLine += 1;
        newLine += 1;
      }
    }
  }

  if (currentFile && map) {
    currentFile.rawPatch = rawBuffer.join("\n");
    files.push(currentFile);
    filePositionMaps.push(map);
  }

  return { files, filePositionMaps };
}

export function mapLineToDiffPosition(
  maps: DiffPositionMap[],
  filePath: string,
  startLine: number
): number | null {
  const normalizedTarget = normalizePath(filePath);
  const map = maps.find((entry) => normalizePath(entry.filePath) === normalizedTarget);
  return map ? (map.lineToPositionNew.get(startLine) ?? map.lineToPositionOld.get(startLine) ?? null) : null;
}

export function getDiffLineByPosition(
  maps: DiffPositionMap[],
  filePath: string,
  position: number
) {
  const normalizedTarget = normalizePath(filePath);
  const map = maps.find((entry) => normalizePath(entry.filePath) === normalizedTarget);
  if (!map) return null;
  return map.positionToLine.get(position) ?? null;
}

export function findPositionForRange(
  maps: DiffPositionMap[],
  filePath: string,
  startLine: number,
  endLine: number
): number | null {
  const normalizedTarget = normalizePath(filePath);
  const map = maps.find((entry) => normalizePath(entry.filePath) === normalizedTarget);
  if (!map) return null;
  const start = Math.min(startLine, endLine);
  const end = Math.max(startLine, endLine);
  for (let line = start; line <= end; line += 1) {
    const fromNew = map.lineToPositionNew.get(line);
    if (fromNew !== undefined) return fromNew;
    const fromOld = map.lineToPositionOld.get(line);
    if (fromOld !== undefined) return fromOld;
  }
  return null;
}

export function toCodeDiffFromFiles(
  files: { path: string; content: string }[]
): string {
  const chunks = files.map((file) => {
    const lines = file.content.split(/\r?\n/);
    const header = [
      `diff --git a/${file.path} b/${file.path}`,
      `--- /dev/null`,
      `+++ b/${file.path}`,
      `@@ -0,0 +1,${lines.length} @@`
    ];
    const additions = lines.map((line) => `+${line}`);
    return [...header, ...additions].join("\n");
  });
  return chunks.join("\n");
}

export function toPatchFromCodeSnippet(filePath: string, code: string): string {
  return toCodeDiffFromFiles([{ path: filePath, content: code }]);
}

export function splitDiffByFiles(
  diff: string,
  maxChars = 16_000
): { files: ParsedDiffFile[]; raw: string }[] {
  const parsed = parseUnifiedDiffToMaps(diff);
  if (!parsed.files.length) {
    return [];
  }

  const chunks: { files: ParsedDiffFile[]; raw: string }[] = [];
  let current: { files: ParsedDiffFile[]; raw: string; size: number } = {
    files: [],
    raw: "",
    size: 0
  };

  const finalize = () => {
    chunks.push({ files: current.files, raw: current.raw.trim() });
    current = { files: [], raw: "", size: 0 };
  };

  for (const file of parsed.files) {
    if (file.rawPatch.length > maxChars && current.files.length === 0) {
      const lines = file.rawPatch.split("\n");
      let bucket: string[] = [];
      let bucketLen = 0;
      for (const line of lines) {
        const nextLen = line.length + 1;
        if (bucketLen + nextLen > maxChars && bucket.length > 0) {
          chunks.push({
            files: [{ ...file, rawPatch: bucket.join("\n"), hunks: file.hunks }],
            raw: bucket.join("\n")
          });
          bucket = [];
          bucketLen = 0;
        }
        bucket.push(line);
        bucketLen += nextLen;
      }
      if (bucket.length) {
        chunks.push({ files: [{ ...file, rawPatch: bucket.join("\n"), hunks: file.hunks }], raw: bucket.join("\n") });
      }
      continue;
    }

    if (current.size + file.rawPatch.length > maxChars && current.files.length > 0) {
      finalize();
    }
    current.files.push(file);
    current.raw = current.raw ? `${current.raw}\n${file.rawPatch}` : file.rawPatch;
    current.size += file.rawPatch.length + (current.size ? 1 : 0);
    if (current.size >= maxChars) {
      finalize();
    }
  }

  if (current.files.length) {
    finalize();
  }

  return chunks.filter((chunk) => chunk.files.length > 0);
}
