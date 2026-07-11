# Part 3: Search an OpenAPI specification

This checkpoint introduces the MarketHub API. The `search` tool accepts generated JavaScript, keeps the pre-resolved OpenAPI document inside the server, and returns only the endpoint metadata needed for the next decision.

The local API fixture is available at `http://127.0.0.1:3000`; the search-only MCP endpoint is `http://127.0.0.1:8787/mcp`.

## Run it

From the repository root:

- `pnpm install`
- `pnpm server` to start the fixture when experimenting with API-shaped examples
- `pnpm mcp` to start the search-only MCP server
- `pnpm evaluate` to search the `Inventory` tag

The evaluator verifies that `$ref` values are resolved, path-level parameters are merged into operations, the inventory collection operation is discoverable, and the serialized result does not contain the full document.

Part 2 used one generic `code` tool with a typed `Drive` facade. OpenAPI Code Mode deliberately uses separate `search` and `execute` tools because discovery and authenticated or state-changing requests have different capability surfaces. Part 4 adds `execute`; this branch is intentionally search-only.

The complete OpenAPI document and resolver stay in `openapi/marketplace.json` and `apps/mcp/src/tools/search.ts`. The fixture is small enough to inspect, but it is not presented as a massive specification or a token benchmark. The local evaluator remains a trusted development shortcut, not a sandbox.
