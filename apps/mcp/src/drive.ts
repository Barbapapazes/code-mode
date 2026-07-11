import { readFile as fsReadFile, writeFile as fsWriteFile } from 'node:fs/promises'
import { dirname, isAbsolute, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const FIXTURE_DIRECTORY = resolve(dirname(fileURLToPath(import.meta.url)), '../fixtures')

function fixturePath(path: string): string {
  const candidate = resolve(FIXTURE_DIRECTORY, path)
  const pathFromFixture = relative(FIXTURE_DIRECTORY, candidate)
  if (isAbsolute(pathFromFixture) || pathFromFixture.startsWith('..')) {
    throw new Error('Drive paths must stay inside the fixture directory')
  }
  return candidate
}

export interface Drive {
  readFile: (path: string) => Promise<string>
  writeFile: (path: string, content: string) => Promise<void>
}

export const drive: Drive = {
  readFile: (path) => fsReadFile(fixturePath(path), 'utf8'),
  writeFile: (path, content) => fsWriteFile(fixturePath(path), content, 'utf8')
}