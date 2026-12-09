// Node 22 resolves an explicit test directory through its index module.
import { readdir } from 'node:fs/promises';
for (const file of (await readdir(new URL('.', import.meta.url))).sort()) {
  if (/\.test\.(mjs|js)$/.test(file)) await import(new URL(file, import.meta.url));
}
