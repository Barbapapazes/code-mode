import { McpServer } from '@modelcontextprotocol/server'
import { registerExecuteTool } from './tools/execute.js'
import { registerSearchTool } from './tools/search.js'

export function createServer(): McpServer {
  const server = new McpServer({
    name: 'markethub-code-mode',
    version: '0.1.0'
  })

  registerSearchTool(server)
  registerExecuteTool(server)
  return server
}
