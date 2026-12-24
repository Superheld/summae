import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'tsup';

// index = library API, summae = executable bin (shebang). core/knex/commander
// + better-sqlite3 stay external.
export default defineConfig({
  entry: ['src/index.ts', 'src/summae.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  clean: true,
  sourcemap: true,
  // `import.meta.url` is undefined in the CommonJS half of the bundle without this; the package could
  // be imported but never required (IMPL-063).
  shims: true,
  banner: { js: '#!/usr/bin/env node' },
  // The shipped packs travel with the binary that offers them (`init --pack de`). Copied here rather
  // than kept as a second copy in the tree: they are authored in one place, at the repository root.
  onSuccess: async () => {
    cpSync(
      fileURLToPath(new URL('../../../../pack-library', import.meta.url)),
      fileURLToPath(new URL('./dist/pack-library', import.meta.url)),
      { recursive: true, filter: (source) => !source.endsWith('CLAUDE.md') },
    );
    // What `summae list` and `summae describe` print.
    cpSync(
      fileURLToPath(new URL('../../../../testing/testsuite/schema/api-descriptions.json', import.meta.url)),
      fileURLToPath(new URL('./dist/api-descriptions.json', import.meta.url)),
    );
  },
  external: ['@superheld/summae-core', '@superheld/summae-knex', 'commander', 'better-sqlite3', 'knex'],
});
