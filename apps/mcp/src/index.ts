import { serve } from '@hono/node-server'
import { createMcpHonoApp } from '@modelcontextprotocol/hono'
import { createMcpHandler } from '@modelcontextprotocol/server'
import type { Context } from 'hono'
import { createServer } from './server.js'

const HOST = '127.0.0.1'
const DEFAULT_PORT = 8787

const handler = createMcpHandler(() => createServer())
const app = createMcpHonoApp({ host: HOST })

app.all('/mcp', (c: Context) =>
  handler.fetch(c.req.raw, { parsedBody: c.get('parsedBody') })
)

serve(
  {
    fetch: app.fetch,
    hostname: HOST,
    port: DEFAULT_PORT
  },
  (info) => {
    console.error(`MarketHub MCP server listening at http://${info.address}:${info.port}/mcp`)
  }
)
