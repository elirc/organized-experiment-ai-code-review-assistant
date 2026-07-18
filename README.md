# AI-Powered Code Review Assistant

This project implements a maintainable Next.js 14 application that runs structured AI code review in streaming mode.

## Implemented capabilities

- Multi-input modes: unified diff, raw code file, uploaded files, and GitHub PR URL
- Streaming review generation from Anthropic tool-use structured calls
- Partial JSON accumulation for streamed tool arguments
- Inline anchoring by file/line in diff viewer
- Optional project-context snippets for RAG-style prompt enrichment
- Severity buckets: `critical`, `warning`, `suggestion`, `praise`
- Project-level rule configuration and template support
- Chunked review strategy for large diffs
- Review persistence in PostgreSQL via Drizzle ORM
- Share links (public/private with password)
- Markdown and PDF export
- Dashboard with review trend summaries and file heatmaps
- GitHub API integration utilities for posting review comments

## Setup

1. Copy environment variables:

```bash
cp .env.example .env.local
```

2. Install dependencies:

```bash
npm install
```

3. Run codegen/migrations (create DB first):

```bash
npm run db:push
```

4. Start dev server:

```bash
npm run dev
```

## Next steps (stretch goals)

- Team review aggregation and de-duplication across reviewers
- Cross-commit review trend comparison in timeline by module
- One-click "explain the fix" snippets generated per finding
```
