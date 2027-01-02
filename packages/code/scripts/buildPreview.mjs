// Packs the live preview for component stages into one script served by the website. Run: pnpm build:preview
import { build } from 'esbuild'
import { resolve } from 'node:path'

await build({
  entryPoints: [resolve('scripts/preview-entry.js')], bundle: true, format: 'iife', platform: 'browser', minify: true, target: 'es2020',
  define: { 'process.env.NODE_ENV': '"production"' }, outfile: resolve('../../apps/web/public/preview/runtime.js'), nodePaths: [resolve('node_modules')], legalComments: 'none',
})
console.log('built apps/web/public/preview/runtime.js')
