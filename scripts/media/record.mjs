// re-takes the README screenshots (docs/media/screens/NN-page-state.png) against a running dev server:
//   npx vite --port 5190 --strictPort &   then   npm run media        (MEDIA_BASE overrides http://localhost:5190)
// one fresh headless chrome (muted, temp profile, a simulated OP–1 field on web midi — see lib.mjs), page pixels only.
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { readdirSync, rmSync, statSync } from 'node:fs'
import { launch } from './lib.mjs'
import shots from './scenes/shots.mjs'

const DIR = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'docs', 'media', 'screens')
const base = process.env.MEDIA_BASE ?? 'http://localhost:5190'

// start clean: old numbering must not linger
rmSync(DIR, { recursive: true, force: true })
const b = await launch({ base, fakeMidi: true })
process.on('exit', () => b.proc.kill('SIGKILL'))
try {
  await shots(b, DIR)
  if (b.errors.length) console.warn('page errors:', b.errors.slice(0, 5))
} finally {
  await b.close()
}
const total = readdirSync(DIR).reduce((a, f) => a + statSync(join(DIR, f)).size, 0)
console.log(`${readdirSync(DIR).length} screenshots, ${(total / 1048576).toFixed(1)} MB`)
