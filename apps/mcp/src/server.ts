import { McpServer } from '@modelcontextprotocol/server'
import { registerCodeTool } from './tools/code.js'

export function createServer(): McpServer {
  const server = new McpServer({
    name: 'drive-code-mode',
    version: '0.1.0'
  })

  registerCodeTool(server)
  return server
}
