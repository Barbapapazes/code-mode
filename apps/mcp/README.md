# Part 4: Execute the selected API call

This checkpoint adds the second OpenAPI Code Mode tool. `search({ code })` discovers an operation, then `execute({ code })` receives a host-owned `api.request()` capability and returns only the projection selected by generated code.

Local URLs:

- MarketHub API: `http://127.0.0.1:3000`
- MCP endpoint: `http://127.0.0.1:8787/mcp`

## Run it

From the repository root, start `pnpm server` and `pnpm mcp` in separate terminals. A Streamable HTTP MCP client can connect through `.vscode/mcp.json`. Run `pnpm evaluate` for the automated search-then-request evaluation.

The evaluation verifies that:

- search selects the `/products` collection operation;
- the host helper performs a filtered request and the generated code returns only `id`, `name`, and variant `sku`/`price`;
- invalid request options produce a readable error;
- an oversized projection is bounded with a truncation marker.

`api.request()` supports reads and writes, but this checkpoint demonstrates a read. The helper validates request shape and owns the base URL; it does not yet implement an OpenAPI allowlist, authentication policy, or a complete mutation-confirmation policy. The fixture has no credentials, so credential injection is a future Part 5 capability, not an existing protection.

The local evaluator is still trusted `new Function` code. Part 5 replaces only that executor seam with isolated Dynamic Workers while keeping the model-facing `search({ code })` and `execute({ code })` contracts.
