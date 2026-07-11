import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod/v4'

export const API_BASE_URL = 'http://127.0.0.1:3000'
export const MAX_CODE_LENGTH = 20_000
export const MAX_RESULT_LENGTH = 12_000

const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

type HttpMethod = (typeof HTTP_METHODS)[number]
type QueryValue = string | number | boolean | undefined
type JsonObject = Record<string, unknown>

export interface ApiRequestOptions {
  method: HttpMethod
  path: string
  query?: Record<string, QueryValue>
  body?: unknown
  contentType?: string
  rawBody?: boolean
}

interface ApiError {
  code: string | number
  message: string
}

export interface ApiResponse<T = unknown> {
  success: boolean
  status: number
  result: T
  errors: ApiError[]
  messages: ApiError[]
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isHttpMethod(value: unknown): value is HttpMethod {
  return typeof value === 'string' && HTTP_METHODS.includes(value as HttpMethod)
}

export function validateRequestOptions(value: unknown): asserts value is ApiRequestOptions {
  if (!isObject(value)) {
    throw new Error('api.request options must be an object')
  }

  if (!isHttpMethod(value.method)) {
    throw new Error(`api.request method must be one of ${HTTP_METHODS.join(', ')}`)
  }

  if (
    typeof value.path !== 'string' ||
    value.path.length === 0 ||
    !value.path.startsWith('/') ||
    value.path.startsWith('//')
  ) {
    throw new Error('api.request path must be an absolute path beginning with /')
  }

  if (value.query !== undefined) {
    if (!isObject(value.query)) {
      throw new Error('api.request query must be an object')
    }

    for (const [key, queryValue] of Object.entries(value.query)) {
      if (
        queryValue !== undefined &&
        typeof queryValue !== 'string' &&
        typeof queryValue !== 'number' &&
        typeof queryValue !== 'boolean'
      ) {
        throw new Error(`api.request query value for ${key} must be a string, number, boolean, or undefined`)
      }
    }
  }

  if (value.contentType !== undefined && typeof value.contentType !== 'string') {
    throw new Error('api.request contentType must be a string')
  }

  if (value.rawBody !== undefined && typeof value.rawBody !== 'boolean') {
    throw new Error('api.request rawBody must be a boolean')
  }
}

function formatResponseBody(body: unknown): string {
  if (typeof body === 'string') return body
  if (body === undefined) return ''

  try {
    return JSON.stringify(body) ?? String(body)
  } catch {
    return String(body)
  }
}

async function parseResponse(response: Response): Promise<unknown> {
  const text = await response.text()
  if (text.length === 0) return undefined

  const contentType = response.headers.get('content-type') ?? ''
  if (!contentType.includes('json')) return text

  try {
    return JSON.parse(text)
  } catch (error) {
    throw new Error(`MarketHub API returned invalid JSON: ${errorMessage(error)}`)
  }
}

export async function requestApi<T>(options: ApiRequestOptions): Promise<ApiResponse<T>> {
  validateRequestOptions(options)

  const url = new URL(options.path, API_BASE_URL)
  for (const [key, value] of Object.entries(options.query ?? {})) {
    if (value !== undefined) url.searchParams.set(key, String(value))
  }

  const headers = new Headers()
  if (options.contentType) {
    headers.set('Content-Type', options.contentType)
  } else if (options.body !== undefined && !options.rawBody) {
    headers.set('Content-Type', 'application/json')
  }

  let requestBody: BodyInit | undefined
  if (options.body !== undefined) {
    if (options.rawBody) {
      if (
        typeof options.body !== 'string' &&
        !(options.body instanceof ArrayBuffer) &&
        !ArrayBuffer.isView(options.body)
      ) {
        throw new Error('api.request rawBody must be a string, ArrayBuffer, or typed array')
      }
      requestBody = options.body as BodyInit
    } else {
      requestBody = JSON.stringify(options.body)
    }
  }

  const response = await fetch(url, {
    method: options.method,
    headers,
    body: requestBody
  })
  const result = await parseResponse(response)

  if (!response.ok) {
    const details = formatResponseBody(result)
    throw new Error(
      `MarketHub API error: ${response.status}${details ? ` ${details}` : ''}`
    )
  }

  return {
    success: true,
    status: response.status,
    result: result as T,
    errors: [],
    messages: []
  }
}

function executeToolDescription(): string {
  return `Execute JavaScript code against the local MarketHub API.
First use the 'search' tool to find the right endpoint, method, parameters, and request body, then write code using api.request().

The api.request() helper accepts:

interface ApiRequestOptions {
  method: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  path: string;
  query?: Record<string, string | number | boolean | undefined>;
  body?: unknown;
  contentType?: string;
  rawBody?: boolean;
}

interface ApiResponse<T = unknown> {
  success: boolean;
  status: number;
  result: T;
  errors: Array<{ code: string | number; message: string }>;
  messages: Array<{ code: string | number; message: string }>;
}

declare const api: {
  request<T = unknown>(options: ApiRequestOptions): Promise<ApiResponse<T>>;
};

Your code must be an async arrow function that returns only the compact result needed for the next decision.

Example:
async () => {
  const response = await api.request({
    method: "GET",
    path: "/products",
    query: { "status:eq": "active", _per_page: 5 }
  });

  return response.result.map((product) => ({
    id: product.id,
    name: product.name,
    status: product.status
  }));
}

Writes are supported by the same helper. Confirm the request body with 'search' before creating or updating records.`
}

export function evaluateExecuteCode(code: string): Promise<unknown> {
  const trimmedCode = code.trim()
  if (!trimmedCode.startsWith('async') || !trimmedCode.includes('=>')) {
    throw new Error('Execute code must be an async arrow function, for example: async () => []')
  }

  let executeFunction: unknown
  try {
    executeFunction = new Function(
      'api',
      `"use strict"; return (${trimmedCode});`
    )({ request: requestApi })
  } catch (error) {
    throw new Error(`Could not compile execute code: ${errorMessage(error)}`)
  }

  if (typeof executeFunction !== 'function') {
    throw new Error('Execute code must evaluate to a function')
  }

  return Promise.resolve((executeFunction as () => unknown)())
}

export function formatExecuteResult(result: unknown): string {
  let text: string

  if (typeof result === 'string') {
    text = result
  } else if (result === undefined) {
    text = 'undefined'
  } else {
    try {
      text = JSON.stringify(result, null, 2) ?? 'undefined'
    } catch (error) {
      throw new Error(`Execute result could not be serialized: ${errorMessage(error)}`)
    }
  }

  if (text.length <= MAX_RESULT_LENGTH) return text
  const marker = '… [result truncated]'
  return `${text.slice(0, MAX_RESULT_LENGTH - marker.length - 1)}\n${marker}`
}

/**
 * Register the local Code Mode execute tool.
 *
 * The request helper owns the API base URL and request construction so a
 * future isolated executor can replace only evaluateExecuteCode without
 * changing the MCP tool contract. The current evaluator is trusted-only and
 * is not a production security boundary.
 */
export function registerExecuteTool(server: McpServer): void {
  server.registerTool(
    'execute',
    {
      title: 'MarketHub API Code Executor',
      description: executeToolDescription(),
      inputSchema: z.object({
        code: z
          .string()
          .max(MAX_CODE_LENGTH)
          .describe('An async arrow function that executes a MarketHub API request')
      }),
      annotations: {
        title: 'MarketHub API Code Executor'
      }
    },
    async ({ code }) => {
      try {
        const result = await evaluateExecuteCode(code)
        return { content: [{ type: 'text', text: formatExecuteResult(result) }] }
      } catch (error) {
        return {
          content: [{ type: 'text', text: `Execute failed: ${errorMessage(error)}` }],
          isError: true
        }
      }
    }
  )
}
