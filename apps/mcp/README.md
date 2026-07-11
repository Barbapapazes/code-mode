# Part 1: Direct MCP tools

This checkpoint is the deliberately ordinary baseline for the series. A tiny local `Drive` capability exposes two direct MCP tools:

- `readFile({ path })` returns the complete Markdown file content.
- `writeFile({ path, content })` receives the generated titles and writes them back.

The server listens at `http://127.0.0.1:8787/mcp`.

## Run it

From the repository root:

- `pnpm install`
- `pnpm mcp`
- `pnpm evaluate`

The evaluation runs the direct workflow and prints the serialized byte size of the full file result beside the compact result shape that a later Code Mode checkpoint will return. The comparison is a context-flow baseline, not a model-quality benchmark.

The fixture is `apps/mcp/fixtures/article.md`. The full MCP bootstrap remains in the checkpoint so the article can focus on the two tool contracts.

## Context flow

```text
model → readFile("article.md")
server → complete article content
model → writeFile("titles.md", extracted titles)
server → success
```

This checkpoint intentionally sends the source content to the caller. It makes no privacy claim and uses no sandbox. The question for Part 2 is whether the model needs to see the content at all when it can describe the transformation as code.
