import { mkdir } from 'node:fs/promises';
import { build } from 'esbuild';

await mkdir(new URL('./.build/', import.meta.url), { recursive: true });
await build({
  entryPoints: [new URL('./client.js', import.meta.url).pathname],
  outfile: new URL('./.build/client.bundle.js', import.meta.url).pathname,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: ['es2022'],
  sourcemap: false,
  minify: true,
});
console.log('Built isolated WebAuthn browser client.');
