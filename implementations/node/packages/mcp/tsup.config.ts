import { defineConfig } from 'tsup';

// index = library API, summae-mcp = executable bin (shebang).
export default defineConfig({
  entry: ['src/index.ts', 'src/summae-mcp.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  banner: { js: '#!/usr/bin/env node' },
  external: ['@superheld/summae-core', '@superheld/summae-cli', '@modelcontextprotocol/server'],
});
