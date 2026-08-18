import type { McpServer } from '@modelcontextprotocol/server'
import { env, exports, WorkerEntrypoint } from 'cloudflare:workers'
import * as z from 'zod/v4'

export const MAX_CODE_LENGTH = 20_000
export const MAX_RESULT_LENGTH = 12_000

interface CodeExecutorEntrypoint {
  evaluate(): Promise<{ result: unknown; err?: string }>
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export class GlobalOutbound extends WorkerEntrypoint<Env> {
  async fetch(request: Request): Promise<Response> {
    const allowedOrigin = new URL(this.env.MARKETHUB_API_BASE).origin
    const requestedOrigin = new URL(request.url).origin

    if (requestedOrigin !== allowedOrigin) {
      return new Response('Forbidden: outbound destination is not allowed', {
        status: 403
      })
    }

    return fetch(request)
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

async function runExecute(code: string): Promise<unknown> {
  const apiBase = env.MARKETHUB_API_BASE
  const worker = env.LOADER.get(`markethub-execute-${crypto.randomUUID()}`, () => ({
    compatibilityDate: '2026-07-11',
    globalOutbound: exports.GlobalOutbound({}),
    mainModule: 'worker.js',
    modules: {
      'worker.js': `
import { WorkerEntrypoint } from "cloudflare:workers";

const apiBase = ${JSON.stringify(apiBase)};
const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"];

function validateRequestOptions(options) {
  if (!options || typeof options !== "object" || Array.isArray(options)) {
    throw new Error("api.request options must be an object");
  }
  if (!HTTP_METHODS.includes(options.method)) {
    throw new Error("api.request method must be one of " + HTTP_METHODS.join(", "));
  }
  if (typeof options.path !== "string" || !options.path.startsWith("/") || options.path.startsWith("//")) {
    throw new Error("api.request path must be an absolute path beginning with /");
  }
  if (options.query !== undefined && (!options.query || typeof options.query !== "object" || Array.isArray(options.query))) {
    throw new Error("api.request query must be an object");
  }
  for (const [key, value] of Object.entries(options.query || {})) {
    if (value !== undefined && !["string", "number", "boolean"].includes(typeof value)) {
      throw new Error("api.request query value for " + key + " must be a string, number, boolean, or undefined");
    }
  }
  if (options.contentType !== undefined && typeof options.contentType !== "string") {
    throw new Error("api.request contentType must be a string");
  }
  if (options.rawBody !== undefined && typeof options.rawBody !== "boolean") {
    throw new Error("api.request rawBody must be a boolean");
  }
}

async function parseResponse(response) {
  const text = await response.text();
  if (!text) return undefined;
  if (!(response.headers.get("content-type") || "").includes("json")) return text;
  try {
    return JSON.parse(text);
  } catch (error) {
    throw new Error("MarketHub API returned invalid JSON: " + (error instanceof Error ? error.message : String(error)));
  }
}

async function requestApi(options) {
  validateRequestOptions(options);

  const url = new URL(options.path, apiBase);
  for (const [key, value] of Object.entries(options.query || {})) {
    if (value !== undefined) url.searchParams.set(key, String(value));
  }

  const headers = new Headers();
  if (options.contentType) {
    headers.set("Content-Type", options.contentType);
  } else if (options.body !== undefined && !options.rawBody) {
    headers.set("Content-Type", "application/json");
  }

  let body;
  if (options.body !== undefined) {
    if (options.rawBody) {
      if (typeof options.body !== "string" && !(options.body instanceof ArrayBuffer) && !ArrayBuffer.isView(options.body)) {
        throw new Error("api.request rawBody must be a string, ArrayBuffer, or typed array");
      }
      body = options.body;
    } else {
      body = JSON.stringify(options.body);
    }
  }

  const response = await fetch(url, { method: options.method, headers, body });
  const result = await parseResponse(response);

  if (!response.ok) {
    const details = typeof result === "string" ? result : result === undefined ? "" : JSON.stringify(result);
    throw new Error("MarketHub API error: " + response.status + (details ? " " + details : ""));
  }

  return {
    success: true,
    status: response.status,
    result,
    errors: [],
    messages: []
  };
}

export default class ExecuteExecutor extends WorkerEntrypoint {
  async evaluate() {
    const api = { request: requestApi };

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

  const entrypoint = worker.getEntrypoint() as unknown as CodeExecutorEntrypoint
  const response = await entrypoint.evaluate()

  if (response.err) throw new Error(response.err)
  return response.result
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
        const result = await runExecute(code)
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
