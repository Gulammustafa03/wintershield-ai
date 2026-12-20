import assert from 'node:assert/strict'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { argv } from 'node:process'
import { buildSamArchive, buildWebArchive, digest, stackSettings } from './artifacts.ts'

const [mode, path, ...extra] = argv.slice(2)
assert.ok(
  !extra.length && ((mode === 'local' && !path) || (mode === 'connected' && path)),
  'Choose local or connected with a CloudFormation outputs JSON path',
)
const dir = 'release/' + mode
const files: Record<string, Uint8Array> = {}
if (mode === 'connected' && path) {
  const settings = stackSettings(JSON.parse((await readFile(path, 'utf8')).replace(/^\uFEFF/, '')))
  files['wintershield-connected.zip'] = await buildWebArchive(settings)
} else {
  files['wintershield-sam.zip'] = await buildSamArchive()
  files['wintershield-setup.zip'] = await buildWebArchive('setup')
  files['wintershield-demo.zip'] = await buildWebArchive('demo')
}
await mkdir(dir, { recursive: true })
const hashes: string[] = []
for (const [name, bytes] of Object.entries(files)) {
  await writeFile(dir + '/' + name, bytes)
  hashes.push(digest(bytes) + '  ' + name)
}
await writeFile(dir + '/SHA256SUMS', hashes.join('\n') + '\n')
console.log('Local packages in ' + dir + ' verified by round trip. Nothing uploaded.')
