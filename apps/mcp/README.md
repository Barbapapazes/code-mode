# MarketHub Code Mode MCP

A local Streamable HTTP MCP server for searching and executing against the MarketHub API.

The server exposes two Code Mode tools:

- `search` accepts an async JavaScript arrow function and evaluates it against `spec.paths`, keeping the full OpenAPI document inside the server and returning only the result of the search.
- `execute` accepts an async JavaScript arrow function and evaluates it with an `api.request()` helper for the local MarketHub API.

This follows the search side of Cloudflare's Code Mode MCP pattern:

- `search` discovers operations in a large API surface.
- `execute` performs the narrow API call selected by the search step.
- The JSON contract is imported directly from `openapi/marketplace.json` with a standard ESM JSON import.

## Run it

From the repository root, start the server with the workspace's MCP script. It listens on:

- MCP endpoint: `http://127.0.0.1:8787/mcp`
- Default bind: `127.0.0.1`
- Fixed port: `8787`

The local fixture API remains separate at `http://127.0.0.1:3000`.

Add the server to an MCP client with the HTTP URL above. The repository also contains `.vscode/mcp.json` for VS Code clients that support remote HTTP MCP servers.

## Search examples

The `search` tool receives code like:

```js
async () => {
  const results = [];
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (operation?.tags?.some((tag) => tag === 'Inventory')) {
        results.push({
          method: method.toUpperCase(),
          path,
          operationId: operation.operationId,
          summary: operation.summary
        });
      }
    }
  }
  return results;
}
```

The preprocessed search object resolves local `$ref` values and merges path-level parameters into each operation. The tool description contains the available TypeScript shape and additional examples.

## Execute examples

After using `search` to identify an endpoint, call `execute` with code like:

```js
async () => {
  const response = await api.request({
    method: "GET",
    path: "/products",
    query: { "status:eq": "active", _per_page: 5 }
  });

  return response.result.map((product) => ({
    id: product.id,
    name: product.name,
    status: product.status
  }));
}
```

`api.request()` supports `GET`, `POST`, `PUT`, `PATCH`, and `DELETE`, with query parameters, JSON bodies, and raw request bodies. Its response is normalized to `{ success, status, result, errors, messages }`, so generated code can return a compact projection instead of sending a full API response back to the model.

The local fixture intentionally has no authentication. The API base URL and request construction stay in the host-side helper rather than being passed into generated code, leaving the MCP contract ready for a credential-injecting executor later.

## Important local limitation

The implementation uses a trusted local evaluator so the Code Mode workflow can be demonstrated without a deployment platform. This evaluator is **not a security boundary**. It does not provide production-grade isolation from filesystem, process, global runtime, or network access. Generated code should only be accepted from trusted callers.

The next hardening step is to replace the local evaluator with an isolated runtime, such as Cloudflare Dynamic Workers with restricted outbound access, credential injection, timeouts, and bounded logs and results. That replacement should preserve the `execute({ code })` and `api.request()` contract.
