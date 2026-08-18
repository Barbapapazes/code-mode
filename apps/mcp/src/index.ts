import { createMcpHonoApp } from '@modelcontextprotocol/hono'
import { createMcpHandler } from '@modelcontextprotocol/server'
import type { Context } from 'hono'
import { createServer } from './server.js'

const handler = createMcpHandler(() => createServer())
const app = createMcpHonoApp({ host: '0.0.0.0' })

app.all('/mcp', (c: Context) =>
  handler.fetch(c.req.raw, { parsedBody: c.get('parsedBody') })
)

export { GlobalOutbound } from './tools/execute.js'

export default {
  fetch(request: Request, env: Env, context: ExecutionContext): Response | Promise<Response> {
    return app.fetch(request, env, context)
  }
}
