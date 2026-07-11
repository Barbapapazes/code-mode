import { strict as assert } from 'node:assert'
import { rm } from 'node:fs/promises'
import { readDriveFile, writeDriveFile } from './tools/direct.js'

const byteLength = (value: string): number => new TextEncoder().encode(value).byteLength

const article = await readDriveFile('article.md')
const headings = article
  .split('\n')
  .filter((line) => /^#{1,6}\s/.test(line))
  .map((line) => line.replace(/^#+\s*/, ''))

await writeDriveFile('titles.generated.md', headings.join('\n'))

try {
  assert.equal(await readDriveFile('titles.generated.md'), headings.join('\n'))

  const directResult = JSON.stringify({ content: article })
  const codeModeResult = JSON.stringify({ success: true, headingCount: headings.length })
  const directBytes = byteLength(directResult)
  const codeModeBytes = byteLength(codeModeResult)

  assert.ok(directBytes > codeModeBytes)
  console.log({ directBytes, codeModeBytes, headingCount: headings.length })
} finally {
  await rm(new URL('../fixtures/titles.generated.md', import.meta.url), { force: true })
}