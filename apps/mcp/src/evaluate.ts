import { strict as assert } from 'node:assert'
import { spawn, type ChildProcess } from 'node:child_process'

type JsonRpcResponse = {
  result?: unknown
  error?: { code: number; message: string }
}

type ToolResult = {
  content: Array<{ type: string; text?: string }>
  isError?: boolean
}

const repositoryRoot = new URL('../../../', import.meta.url)
const mcpUrl = 'http://127.0.0.1:8787/mcp'
const processes: ChildProcess[] = [
  spawn('pnpm', ['server'], { cwd: repositoryRoot, stdio: 'ignore' }),
  spawn('pnpm', ['mcp'], { cwd: repositoryRoot, stdio: 'ignore' })
]

let requestId = 0
let sessionId: string | null = null

async function waitFor(url: string): Promise<void> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    try {
      await fetch(url)
      return
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 100))
    }
  }

  throw new Error(`Timed out waiting for ${url}`)
}

function parseEventStream(text: string): JsonRpcResponse {
  const data = text
    .split('\n')
    .find((line) => line.startsWith('data:'))
    ?.slice('data:'.length)
    .trim()

  if (!data) throw new Error(`MCP returned an empty event stream: ${text}`)
  return JSON.parse(data) as JsonRpcResponse
}

async function send(method: string, params?: unknown, notification = false): Promise<unknown> {
  const headers: Record<string, string> = {
    Accept: 'application/json, text/event-stream',
    'Content-Type': 'application/json'
  }
  if (sessionId) headers['mcp-session-id'] = sessionId

  const response = await fetch(mcpUrl, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      jsonrpc: '2.0',
      ...(notification ? {} : { id: ++requestId }),
      method,
      ...(params === undefined ? {} : { params })
    })
  })

  sessionId = response.headers.get('mcp-session-id') ?? sessionId
  const text = await response.text()

  if (!response.ok) {
    throw new Error(`MCP request failed (${response.status}): ${text}`)
  }
  if (notification) return undefined

  const message = response.headers.get('content-type')?.includes('text/event-stream')
    ? parseEventStream(text)
    : JSON.parse(text) as JsonRpcResponse

  if (message.error) {
    throw new Error(`MCP error ${message.error.code}: ${message.error.message}`)
  }
  return message.result
}

async function callTool(name: 'search' | 'execute', code: string): Promise<ToolResult> {
  return await send('tools/call', {
    name,
    arguments: { code }
  }) as ToolResult
}

function textContent(result: ToolResult): string {
  const text = result.content.find((content) => content.type === 'text')?.text
  assert.ok(text !== undefined)
  return text
}

try {
  await Promise.all([
    waitFor('http://127.0.0.1:3000/products'),
    waitFor('http://127.0.0.1:8787/not-found')
  ])

  await send('initialize', {
    protocolVersion: '2025-06-18',
    capabilities: {},
    clientInfo: { name: 'markethub-evaluator', version: '0.1.0' }
  })
  await send('notifications/initialized', undefined, true)

  const search = await callTool('search', `async () => ({
    method: 'GET',
    path: '/products',
    operationId: spec.paths['/products']?.get?.operationId
  })`)
  assert.equal(search.isError, undefined)
  const selectedOperation = JSON.parse(textContent(search)) as unknown
  assert.deepEqual(selectedOperation, {
    method: 'GET',
    path: '/products',
    operationId: 'listProducts'
  })

  const blockedSearchFetch = await callTool(
    'search',
    'async () => (await fetch("https://example.com")).status'
  )
  assert.equal(blockedSearchFetch.isError, true)

  const execute = await callTool('execute', `async () => {
    const response = await api.request({
      method: 'GET',
      path: '/products',
      query: { 'status:eq': 'active', _per_page: 2 }
    })
    return response.result.map((product) => ({ id: product.id, name: product.name }))
  }`)
  assert.equal(execute.isError, undefined)
  const products = JSON.parse(textContent(execute)) as Array<Record<string, unknown>>
  assert.ok(products.length > 0)
  assert.ok(products.every((product) => typeof product.id === 'string' && typeof product.name === 'string'))

  const blockedExecuteFetch = await callTool(
    'execute',
    'async () => (await fetch("https://example.com")).status'
  )
  assert.equal(blockedExecuteFetch.isError, undefined)
  assert.equal(textContent(blockedExecuteFetch), '403')

  const invalidMethod = await callTool(
    'execute',
    'async () => api.request({ method: "TRACE", path: "/products" })'
  )
  assert.equal(invalidMethod.isError, true)
  assert.match(textContent(invalidMethod), /api\.request method must be one of/)

  const oversized = await callTool(
    'search',
    'async () => Array.from({ length: 10_000 }, (_, index) => ({ index }))'
  )
  const bounded = textContent(oversized)
  assert.ok(bounded.length <= 12_000)
  assert.ok(bounded.endsWith('… [result truncated]'))

  console.log({ selectedOperation, productCount: products.length, blockedExecuteStatus: 403 })
} finally {
  for (const childProcess of processes.reverse()) childProcess.kill('SIGTERM')
}