// Packs React and its test renderer into one script the sandbox can load. Run: pnpm build:react
import { build } from 'esbuild'
import { writeFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const dir = mkdtempSync(join(tmpdir(), 'react-bundle-'))
const entry = join(dir, 'entry.js')
writeFileSync(entry, "import * as React from 'react'\nimport * as TR from 'react-test-renderer'\nglobalThis.__R = { React, TR }\n")
await build({
  entryPoints: [entry], bundle: true, format: 'iife', platform: 'neutral', mainFields: ['main'], minify: true, target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' }, outfile: resolve('src/component/react.bundle.js'), nodePaths: [resolve('node_modules')], legalComments: 'none',
})
console.log('built src/component/react.bundle.js')
