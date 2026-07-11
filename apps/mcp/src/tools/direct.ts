import { readFile as fsReadFile, writeFile as fsWriteFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { McpServer } from '@modelcontextprotocol/server'
import * as z from 'zod/v4'

const FIXTURE_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), '../../fixtures')

const fileInput = z.object({
  path: z.string().min(1)
})

const writeFileInput = fileInput.extend({
  content: z.string()
})

function fixturePath(path: string): string {
  const candidate = resolve(FIXTURE_DIRECTORY, path)
  const pathFromFixture = relative(FIXTURE_DIRECTORY, candidate)
  if (isAbsolute(pathFromFixture) || pathFromFixture.startsWith('..')) {
    throw new Error('Drive paths must stay inside the fixture directory')
  }
  return candidate
}

export async function readDriveFile(path: string): Promise<string> {
  return fsReadFile(fixturePath(path), 'utf8')
}

export async function writeDriveFile(path: string, content: string): Promise<void> {
  await fsWriteFile(fixturePath(path), content, 'utf8')
}

export function registerDirectTools(server: McpServer): void {
  server.registerTool(
    'readFile',
    {
      title: 'Drive Read File',
      description: 'Read a Markdown file from the local Drive fixture.',
      inputSchema: fileInput,
      annotations: {
        title: 'Drive Read File',
        readOnlyHint: true
      }
    },
    async ({ path }) => {
      try {
        const content = await readDriveFile(path)
        return { content: [{ type: 'text', text: content }] }
      } catch (error) {
        return {
          content: [{ type: 'text', text: `readFile failed: ${error instanceof Error ? error.message : String(error)}` }],
          isError: true
        }
      }
    }
  )

  server.registerTool(
    'writeFile',
    {
      title: 'Drive Write File',
      description: 'Write a Markdown file to the local Drive fixture.',
      inputSchema: writeFileInput,
      annotations: {
        title: 'Drive Write File',
        destructiveHint: true
      }
    },
    async ({ path, content }) => {
      try {
        await writeDriveFile(path, content)
        return { content: [{ type: 'text', text: JSON.stringify({ success: true }) }] }
      } catch (error) {
        return {
          content: [{ type: 'text', text: `writeFile failed: ${error instanceof Error ? error.message : String(error)}` }],
          isError: true
        }
      }
    }
  )
}