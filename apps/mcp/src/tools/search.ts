import type { McpServer } from '@modelcontextprotocol/server'
import { env } from 'cloudflare:workers'
import * as z from 'zod/v4'
import marketplaceDocument from '../../../../openapi/marketplace.json' with { type: 'json' }

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete'] as const
const MAX_CODE_LENGTH = 20_000
export const MAX_RESULT_LENGTH = 12_000

type HttpMethod = (typeof HTTP_METHODS)[number]
type JsonObject = Record<string, unknown>

interface SearchExecutorEntrypoint {
  evaluate(): Promise<{ result: unknown; err?: string }>
}

interface OpenApiParameter extends JsonObject {
  name?: string
  in?: string
}

interface OpenApiOperation extends JsonObject {
  operationId?: string
  summary?: string
  description?: string
  tags?: string[]
  parameters?: OpenApiParameter[]
  requestBody?: unknown
  responses?: Record<string, unknown>
}

interface OpenApiPathItem extends JsonObject {
  parameters?: OpenApiParameter[]
  get?: OpenApiOperation
  post?: OpenApiOperation
  put?: OpenApiOperation
  patch?: OpenApiOperation
  delete?: OpenApiOperation
}

interface OpenApiDocument extends JsonObject {
  paths?: Record<string, OpenApiPathItem>
}

export interface SearchOperation {
  operationId?: string
  summary?: string
  description?: string
  tags?: string[]
  parameters?: OpenApiParameter[]
  requestBody?: unknown
  responses?: Record<string, unknown>
}

export interface SearchSpec {
  paths: Record<string, Partial<Record<HttpMethod, SearchOperation>>>
}

const sourceDocument = marketplaceDocument as OpenApiDocument

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function decodeJsonPointerSegment(segment: string): string {
  return segment.replace(/~1/g, '/').replace(/~0/g, '~')
}

function resolveJsonPointer(document: JsonObject, reference: string): unknown {
  if (!reference.startsWith('#/')) {
    throw new Error(`Only local OpenAPI references are supported: ${reference}`)
  }

  let current: unknown = document
  for (const segment of reference.slice(2).split('/').map(decodeJsonPointerSegment)) {
    if (!isObject(current) || !(segment in current)) {
      throw new Error(`OpenAPI reference does not exist: ${reference}`)
    }
    current = current[segment]
  }

  return current
}

function resolveReferences(
  value: unknown,
  document: JsonObject,
  resolving = new Set<string>()
): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => resolveReferences(item, document, resolving))
  }

  if (!isObject(value)) {
    return value
  }

  const reference = value.$ref
  if (typeof reference === 'string') {
    if (resolving.has(reference)) {
      throw new Error(`Circular OpenAPI reference detected: ${reference}`)
    }

    const nextResolving = new Set(resolving)
    nextResolving.add(reference)
    const resolved = resolveReferences(
      resolveJsonPointer(document, reference),
      document,
      nextResolving
    )
    const siblings = Object.fromEntries(
      Object.entries(value).filter(([key]) => key !== '$ref')
    )

    if (isObject(resolved) && Object.keys(siblings).length > 0) {
      return {
        ...resolved,
        ...(resolveReferences(siblings, document, resolving) as JsonObject)
      }
    }

    return resolved
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, nestedValue]) => [
      key,
      resolveReferences(nestedValue, document, resolving)
    ])
  )
}

function parameterKey(parameter: OpenApiParameter): string | undefined {
  if (typeof parameter.name !== 'string' || typeof parameter.in !== 'string') {
    return undefined
  }
  return `${parameter.in}:${parameter.name}`
}

function mergeParameters(
  pathParameters: OpenApiParameter[] | undefined,
  operationParameters: OpenApiParameter[] | undefined
): OpenApiParameter[] | undefined {
  const merged = new Map<string, OpenApiParameter>()
  const unkeyed: OpenApiParameter[] = []

  for (const parameter of [...(pathParameters ?? []), ...(operationParameters ?? [])]) {
    const key = parameterKey(parameter)
    if (key === undefined) {
      unkeyed.push(parameter)
    } else {
      merged.set(key, parameter)
    }
  }

  const parameters = [...merged.values(), ...unkeyed]
  return parameters.length > 0 ? parameters : undefined
}

function compactOperation(
  operation: OpenApiOperation,
  pathParameters: OpenApiParameter[] | undefined
): SearchOperation {
  const parameters = mergeParameters(pathParameters, operation.parameters)
  const compact: SearchOperation = {}

  if (typeof operation.operationId === 'string') compact.operationId = operation.operationId
  if (typeof operation.summary === 'string') compact.summary = operation.summary
  if (typeof operation.description === 'string') compact.description = operation.description
  if (Array.isArray(operation.tags)) compact.tags = operation.tags
  if (parameters !== undefined) compact.parameters = parameters
  if (operation.requestBody !== undefined) compact.requestBody = operation.requestBody
  if (operation.responses !== undefined) compact.responses = operation.responses

  return compact
}

export function createSearchSpec(document: OpenApiDocument): SearchSpec {
  const resolvedPaths = resolveReferences(document.paths ?? {}, document)
  if (!isObject(resolvedPaths)) {
    throw new Error('The OpenAPI document must contain an object at paths')
  }

  const paths: SearchSpec['paths'] = {}

  for (const [path, rawPathItem] of Object.entries(resolvedPaths)) {
    if (!isObject(rawPathItem)) continue

    const pathItem = rawPathItem as OpenApiPathItem
    const pathParameters = Array.isArray(pathItem.parameters)
      ? pathItem.parameters
      : undefined
    const operations: Partial<Record<HttpMethod, SearchOperation>> = {}

    for (const method of HTTP_METHODS) {
      const rawOperation = pathItem[method]
      if (!isObject(rawOperation)) continue

      const operation = rawOperation as OpenApiOperation
      operations[method] = compactOperation(operation, pathParameters)
    }

    if (Object.keys(operations).length > 0) {
      paths[path] = operations
    }
  }

  return { paths }
}

export const searchSpec = createSearchSpec(sourceDocument)

export const SPEC_TYPES = `
interface OperationInfo {
  operationId?: string;
  summary?: string;
  description?: string;
  tags?: string[];
  parameters?: Array<{
    name?: string;
    in?: string;
    required?: boolean;
    description?: string;
    schema?: unknown;
  }>;
  requestBody?: unknown;
  responses?: Record<string, unknown>;
}

declare const spec: {
  paths: Record<string, {
    get?: OperationInfo;
    post?: OperationInfo;
    put?: OperationInfo;
    patch?: OperationInfo;
    delete?: OperationInfo;
  }>;
};
`

function searchToolDescription(): string {
  const tags = new Set<string>()
  for (const operations of Object.values(searchSpec.paths)) {
    for (const operation of Object.values(operations)) {
      for (const tag of operation?.tags ?? []) tags.add(tag)
    }
  }

  return `Search the MarketHub OpenAPI specification with JavaScript.

The specification stays inside the server. Your code must be an async arrow function and should return only the small result needed for the next decision. All local $refs are resolved before the code runs.

Available tags: ${[...tags].sort().join(', ')}

${SPEC_TYPES}

Examples:

// Find operations by tag
async () => {
  const results = [];
  for (const [path, methods] of Object.entries(spec.paths)) {
    for (const [method, operation] of Object.entries(methods)) {
      if (operation?.tags?.some(tag => tag.toLowerCase() === 'products')) {
        results.push({ method: method.toUpperCase(), path, summary: operation.summary });
      }
    }
  }
  return results;
}

// Inspect one operation's request body
async () => spec.paths['/products']?.post?.requestBody

// Inspect endpoint parameters
async () => spec.paths['/products']?.get?.parameters`
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

async function runSearch(code: string): Promise<unknown> {
  const worker = env.LOADER.get(`markethub-search-${crypto.randomUUID()}`, () => ({
    compatibilityDate: '2026-07-11',
    globalOutbound: null,
    mainModule: 'worker.js',
    modules: {
      'worker.js': `
import { WorkerEntrypoint } from "cloudflare:workers";

const spec = ${JSON.stringify(searchSpec)};

export default class SearchExecutor extends WorkerEntrypoint {
  async evaluate() {
    try {
      const result = await (${code})();
      return { result, err: undefined };
    } catch (error) {
      return {
        result: undefined,
        err: error instanceof Error ? error.message : String(error)
      };
    }
  }
}
      `
    }
  }))

  const entrypoint = worker.getEntrypoint() as unknown as SearchExecutorEntrypoint
  const response = await entrypoint.evaluate()

  if (response.err) throw new Error(response.err)
  return response.result
}

export function formatSearchResult(result: unknown): string {
  let text: string

  if (typeof result === 'string') {
    text = result
  } else if (result === undefined) {
    text = 'undefined'
  } else {
    try {
      text = JSON.stringify(result, null, 2) ?? 'undefined'
    } catch (error) {
      throw new Error(`Search result could not be serialized: ${errorMessage(error)}`)
    }
  }

  if (text.length <= MAX_RESULT_LENGTH) return text
  const marker = '… [result truncated]'
  return `${text.slice(0, MAX_RESULT_LENGTH - marker.length - 1)}\n${marker}`
}

export function registerSearchTool(server: McpServer): void {
  server.registerTool(
    'search',
    {
      title: 'MarketHub OpenAPI Spec Search',
      description: searchToolDescription(),
      inputSchema: z.object({
        code: z
          .string()
          .max(MAX_CODE_LENGTH)
          .describe('An async arrow function that searches the OpenAPI spec')
      }),
      annotations: {
        title: 'MarketHub OpenAPI Spec Search',
        readOnlyHint: true
      }
    },
    async ({ code }) => {
      try {
        const result = await runSearch(code)
        return { content: [{ type: 'text', text: formatSearchResult(result) }] }
      } catch (error) {
        return {
          content: [{ type: 'text', text: `Search failed: ${errorMessage(error)}` }],
          isError: true
        }
      }
    }
  )
}
