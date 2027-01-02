import { cpSync } from 'node:fs'
import { defineConfig } from 'tsup'

export default defineConfig({
  // The code runner's worker is its own file, because the server starts it as a separate thread.
  entry: { server: 'src/server.ts', codeWorker: '../../packages/code/src/worker.ts' },
  format: ['esm'],
  target: 'node22',
  noExternal: ['@jobprep/shared', '@jobprep/sim', '@jobprep/code'],
  // These two load WebAssembly files from their own folders, so they stay as installed packages.
  external: ['sql.js', 'quickjs-emscripten'],
  clean: true,
  // Frontend stages load React from two files next to the code. The bundler does not copy them, so the server would fail with "no such file" without this.
  onSuccess: async () => { cpSync('../../packages/code/src/component', 'dist/component', { recursive: true }) },
})
