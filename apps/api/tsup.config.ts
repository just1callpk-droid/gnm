import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/server.ts'],
  format: ['esm'],
  outDir: 'dist',
  clean: true,
  target: 'node24',
  // Workspace packages export TypeScript source; bundle them so production runs plain JS.
  noExternal: [/^@gnm\//],
  // Bundled CommonJS dependencies call require(); give the ESM bundle one.
  banner: { js: "import { createRequire as __gnmCreateRequire } from 'node:module'; const require = __gnmCreateRequire(import.meta.url);" },
});
