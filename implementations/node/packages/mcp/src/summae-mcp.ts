import { parseArgs } from 'node:util';
import { Workspace } from '@superheld/summae-cli';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { buildServer } from './server.js';

// stdout belongs to the protocol from the first byte on; whatever has to be said to a person goes to stderr.
try {
  const { values } = parseArgs({ options: { dir: { type: 'string', default: '.' } } });
  const directory = values.dir;
  if (!Workspace.in(directory).exists()) throw new Error(`no summae.json in ${directory}`);
  serveStdio(() => buildServer(directory), { onerror: (error) => console.error(`summae-mcp: ${error.message}`) });
} catch (error) {
  console.error(`summae-mcp: ${error instanceof Error ? error.message : String(error)}\nusage: summae-mcp --dir <directory with summae.json>`);
  process.exitCode = 1;
}
