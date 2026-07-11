import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod/v4'
import { drive } from '../drive.js'
import { localExecutor } from '../runtime.js'

export const MAX_CODE_LENGTH = 20_000
export const MAX_RESULT_LENGTH = 12_000

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

export async function evaluateCode(code: string): Promise<unknown> {
  return localExecutor.run(code, { drive })
}

export function formatCodeResult(result: unknown): string {
  if (typeof result === 'string') return result
  if (result === undefined) return 'undefined'

  try {
    return JSON.stringify(result, null, 2) ?? 'undefined'
  } catch (error) {
    throw new Error(`Code result could not be serialized: ${errorMessage(error)}`)
  }
}

function codeToolDescription(): string {
  return `Run one small JavaScript program against the local Drive capability.

The generated code is an async arrow function. It receives only the named capabilities below and should return the compact result needed by the next decision.

interface Drive {
  readFile: (path: string) => Promise<string>;
  writeFile: (path: string, content: string) => Promise<void>;
}

declare const drive: Drive;

Example:
async () => {
  const content = await drive.readFile('article.md');
  const headings = content
    .split('\\n')
    .filter((line) => /^#{1,6}\\s/.test(line))
    .map((line) => line.replace(/^#+\\s*/, ''));

  await drive.writeFile('titles.md', headings.join('\\n'));
  return { headingCount: headings.length };
}

The local executor is a trusted development shortcut, not a sandbox. Generated code must not be accepted from untrusted callers because it can access the surrounding process, filesystem, and network through the evaluator.`
}

export function registerCodeTool(server: McpServer): void {
  server.registerTool(
    'code',
    {
      title: 'Drive Code Mode',
      description: codeToolDescription(),
      inputSchema: z.object({
        code: z
          .string()
          .max(MAX_CODE_LENGTH)
          .describe('An async arrow function that uses the typed Drive capability')
      }),
      annotations: {
        title: 'Drive Code Mode'
      }
    },
    async ({ code }) => {
      try {
        const result = await evaluateCode(code)
        const text = formatCodeResult(result)
        const bounded = text.length <= MAX_RESULT_LENGTH
          ? text
          : `${text.slice(0, MAX_RESULT_LENGTH - 22)}\n… [result truncated]`
        return { content: [{ type: 'text', text: bounded }] }
      } catch (error) {
        return {
          content: [{ type: 'text', text: `Code execution failed: ${errorMessage(error)}` }],
          isError: true
        }
      }
    }
  )
}