# Code Mode MCP

- The MCP server lives in `apps/mcp` and uses the official TypeScript SDK v2 beta packages.
- MCP protocol handling uses `@modelcontextprotocol/server`; Hono integration uses `@modelcontextprotocol/hono`.
- The server is exposed over Streamable HTTP at `/mcp`.
- SDK documentation: https://ts.sdk.modelcontextprotocol.io/v2/
- TypeScript SDK repository: https://github.com/modelcontextprotocol/typescript-sdk
- The local search evaluator is a trusted development shortcut, not a production security boundary.
