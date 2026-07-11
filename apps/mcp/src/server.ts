import { McpServer } from '@modelcontextprotocol/server'
import { registerSearchTool } from './tools/search.js'

export function createServer(): McpServer {
  const server = new McpServer({
    name: 'markethub-search',
    version: '0.1.0'
  })

  registerSearchTool(server)
  return server
}
