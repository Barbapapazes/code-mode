import { strict as assert } from 'node:assert'
import { readFile } from 'node:fs/promises'
import { evaluateSearchCode, formatSearchResult, searchSpec } from './tools/search.js'

const sourceDocument = await readFile(new URL('../../../openapi/marketplace.json', import.meta.url), 'utf8')
const result = await evaluateSearchCode(`async () => {
  const results = []
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (operation?.tags?.includes('Inventory')) {
        results.push({
          method: method.toUpperCase(),
          path,
          operationId: operation.operationId,
          summary: operation.summary,
          parameters: operation.parameters?.map(({ name, in: location, required }) => ({
            name,
            in: location,
            required
          }))
        })
      }
    }
  }
  return results
}`)

assert.ok(Array.isArray(result))
const inventoryCollection = result.find(
  (operation): operation is { method: string; path: string; operationId: string; parameters: Array<{ name?: string }> } =>
    typeof operation === 'object' && operation !== null && 'operationId' in operation && operation.operationId === 'listInventoryRecords'
)
assert.ok(inventoryCollection)
assert.equal(inventoryCollection.method, 'GET')
assert.equal(inventoryCollection.path, '/inventoryRecords')
assert.ok(inventoryCollection.parameters.some(({ name }) => name === 'sellerId'))
assert.ok(inventoryCollection.parameters.some(({ name }) => name === 'onHandQuantity:lte'))

const serializedResult = formatSearchResult(result)
assert.ok(!serializedResult.includes('MarketHub Operator API'))
assert.ok(!serializedResult.includes('"components"'))
assert.ok(serializedResult.length < sourceDocument.length)
assert.ok(Object.keys(searchSpec.paths).length > 0)
console.log({ inventoryOperations: result.length, resultBytes: new TextEncoder().encode(serializedResult).byteLength, sourceBytes: new TextEncoder().encode(sourceDocument).byteLength })