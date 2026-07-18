interface ContextFile {
  path: string;
  content: string;
}

export function retrieveContextSnippets(
  diff: string,
  codebaseFiles: ContextFile[],
  limit = 5
) {
  if (!codebaseFiles.length) {
    return [] as string[];
  }

  const tokens = new Set(
    diff
      .toLowerCase()
      .split(/[^a-z0-9_]+/gi)
      .filter((token) => token.length > 2)
  );

  const scored = codebaseFiles.map((file) => {
    const body = file.content.toLowerCase();
    let score = 0;
    for (const token of tokens) {
      if (body.includes(token)) {
        score += 1;
      }
    }
    return { path: file.path, content: file.content, score };
  });

  const ranked = scored
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit);

  return ranked.map((item) => `--- ${item.path}\n${item.content}`);
}
