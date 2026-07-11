import { McpServer } from '@modelcontextprotocol/server'
import { registerDirectTools } from './tools/direct.js'

export function createServer(): McpServer {
  const server = new McpServer({
    name: 'drive-direct-tools',
    version: '0.1.0'
  })

  registerDirectTools(server)
  return server
}
