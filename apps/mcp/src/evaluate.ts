import { strict as assert } from 'node:assert'
import { rm } from 'node:fs/promises'
import { readFile } from 'node:fs/promises'
import { evaluateCode } from './tools/code.js'

const article = await readFile(new URL('../fixtures/article.md', import.meta.url), 'utf8')
const generatedCode = `async () => {
  const content = await drive.readFile('article.md')
  const headings = content
    .split('\\n')
    .filter((line) => /^#{1,6}\\s/.test(line))
    .map((line) => line.replace(/^#+\\s*/, ''))
  await drive.writeFile('titles.md', headings.join('\\n'))
  return { headingCount: headings.length }
}`

try {
  const result = await evaluateCode(generatedCode)
  assert.deepEqual(result, { headingCount: 3 })

  const titles = await readFile(new URL('../fixtures/titles.md', import.meta.url), 'utf8')
  assert.equal(titles, 'A Small Article\nWhy the baseline matters\nThe useful result')

  const responseText = JSON.stringify(result)
  assert.ok(!responseText.includes(article))
  console.log({ responseText, sourceBytes: new TextEncoder().encode(article).byteLength })
} finally {
  await rm(new URL('../fixtures/titles.md', import.meta.url), { force: true })
}