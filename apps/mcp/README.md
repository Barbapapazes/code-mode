# Part 5: Isolate generated code with Dynamic Workers

This checkpoint keeps the same two Code Mode tools while replacing `new Function` with a fresh [Cloudflare Dynamic Worker](https://developers.cloudflare.com/dynamic-workers/) for every call.

- `search({ code })` embeds the pre-resolved OpenAPI spec in an isolated Worker with no network access.
- `execute({ code })` embeds `api.request()` in an isolated Worker whose requests pass through an origin-restricted `GlobalOutbound` entrypoint.

The submitted code is part of the generated Worker module because Dynamic Workers do not allow `eval` inside a warm isolate.

Local URLs:

- MarketHub API: `http://127.0.0.1:3000`
- MCP endpoint: `http://127.0.0.1:8787/mcp`

## Run it

From the repository root, start `pnpm server` and `pnpm mcp` in separate terminals. A Streamable HTTP MCP client can connect through `.vscode/mcp.json`.

Run `pnpm evaluate` to start both processes temporarily and exercise the real local Worker Loader through MCP.

The evaluation verifies that:

- search selects the `/products` collection operation inside a Dynamic Worker;
- search code cannot access the network;
- execute performs a filtered request and returns a compact projection;
- execute code cannot fetch outside the configured MarketHub origin;
- invalid request options produce a readable error;
- an oversized projection is bounded with a truncation marker.

This remains deliberately educational. It uses the unauthenticated local fixture, an origin-only outbound check, and no operation allowlist, mutation approval, custom resource limits, or production deployment setup. A deployed Worker cannot reach `127.0.0.1:3000`; deployment would require changing `MARKETHUB_API_BASE` to a reachable API.
