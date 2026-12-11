// Runs every tests/*.test.ts file with tsx, one process per file, and stops at the first failure.
// Usage: npm test            (all files)
//        npm test -- tape    (only files whose name contains "tape")
import { readdirSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const dir = path.join(root, 'tests')
const filter = process.argv[2] ?? ''
const files = readdirSync(dir)
  .filter((f) => f.endsWith('.test.ts') && f.includes(filter))
  .sort()

if (files.length === 0) {
  console.error(`no test files match "${filter}"`)
  process.exit(1)
}

const started = Date.now()
for (const file of files) {
  const run = spawnSync(process.execPath, ['--import', 'tsx', path.join(dir, file)], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, NODE_NO_WARNINGS: '1' },
  })
  if (run.status !== 0) {
    console.error(`\n✗ ${file} failed`)
    process.exit(run.status ?? 1)
  }
}
console.log(`\n✓ ${files.length} test files passed in ${((Date.now() - started) / 1000).toFixed(1)} s`)
