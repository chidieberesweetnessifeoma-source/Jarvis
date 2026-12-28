import { execFileSync } from 'node:child_process';
import { expect, test } from 'vitest';

// The test runner rewrites imports and can hide errors, so load the server with plain Node, as Vercel does.
test('the deployed server entry loads in plain Node', () => {
  expect(() => execFileSync(process.execPath, ['-e', "import('./api/index.js').catch((e) => { console.error(e); process.exit(1); })"], { stdio: 'pipe' })).not.toThrow();
});
