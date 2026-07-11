import { strict as assert } from 'node:assert'
import { spawn, type ChildProcess } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { evaluateExecuteCode, formatExecuteResult, requestApi } from './tools/execute.js'
import { evaluateSearchCode } from './tools/search.js'

const repositoryRoot = new URL('../../../', import.meta.url)
const serverProcess: ChildProcess = spawn('pnpm', ['--filter', '@code-mode/server', 'start'], {
  cwd: repositoryRoot,
  stdio: 'ignore'
})

async function waitForFixture(): Promise<void> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    try {
      const response = await fetch('http://127.0.0.1:3000/products')
      if (response.ok) return
    } catch {
      // The fixture may need a moment to bind its port.
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
  }
  throw new Error('The MarketHub fixture did not start on port 3000')
}

try {
  await waitForFixture()

  const selectedOperation = await evaluateSearchCode(`async () => ({
    method: 'GET',
    path: '/products',
    operationId: spec.paths['/products']?.get?.operationId
  })`)
  assert.deepEqual(selectedOperation, {
    method: 'GET',
    path: '/products',
    operationId: 'listProducts'
  })

  const rawResponse = await fetch('http://127.0.0.1:3000/products?sellerId=seller-aurora&status:eq=active&_embed=variants&_per_page=5')
  const rawText = await rawResponse.text()
  assert.ok(rawText.includes('description'))

  const result = await evaluateExecuteCode(`async () => {
    const response = await api.request({
      method: 'GET',
      path: '/products',
      query: {
        sellerId: 'seller-aurora',
        'status:eq': 'active',
        _embed: 'variants',
        _per_page: 5
      }
    })
    return response.result.map((product) => ({
      id: product.id,
      name: product.name,
      variants: product.variants?.map((variant) => ({ sku: variant.sku, price: variant.price }))
    }))
  }`)

  assert.ok(Array.isArray(result))
  assert.ok(result.length > 0)
  assert.ok(result.every((product) => typeof product.id === 'string' && typeof product.name === 'string' && !('description' in product)))
  assert.ok(JSON.stringify(result).length < rawText.length)

  await assert.rejects(
    () => requestApi({ method: 'TRACE' as never, path: '/products' }),
    /api\.request method must be one of/
  )

  const bounded = formatExecuteResult(Array.from({ length: 10_000 }, (_, index) => ({ index })))
  assert.ok(bounded.length <= 12_000)
  assert.ok(bounded.endsWith('… [result truncated]'))
  console.log({ selectedOperation, productCount: result.length, rawBytes: new TextEncoder().encode(rawText).byteLength, projectionBytes: new TextEncoder().encode(JSON.stringify(result)).byteLength })
} finally {
  serverProcess.kill('SIGTERM')
}