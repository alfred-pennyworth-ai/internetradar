import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile, readdir, mkdtemp, rm} from 'node:fs/promises';

import {tmpdir} from 'node:os';
import {join} from 'node:path';

async function files(dir) {
  const entries = await readdir(dir, {withFileTypes:true});
  return (await Promise.all(entries.map(e => e.isDirectory() ? files(`${dir}/${e.name}`) : [`${dir}/${e.name}`]))).flat();
}
test('public builds support Pages and custom roots with portable local links', async (t) => {
  const outputDir = await mkdtemp(join(tmpdir(), 'internetradar-build-'));
  t.after(() => rm(outputDir, {recursive: true, force: true}));
  for (const site of [undefined, 'https://example.org/']) {
    const env = {...process.env};
    delete env.SITE_URL;
    delete env.DEPLOY_ENV;
    delete env.FEEDBACK;
    env.PROD_URL = site || 'https://production.example/';
    if (site) env.SITE_URL = site;
    execFileSync(process.execPath, ['scripts/build.mjs', outputDir], {env});
    const html = await readFile(join(outputDir, 'index.html'), 'utf8');
    const url = /property="og:url"\s+content="([^"]+)"/.exec(html)[1];
    if (site) assert.equal(url, site);
    else assert.equal(new URL(url).pathname, '/internetradar/');
    const builtFiles = await files(outputDir);
    for (const file of builtFiles) {
      if (!/\.(html|m?js|css|json|xml)$/.test(file)) continue;
      const source = await readFile(file, 'utf8');
      if (site) assert.ok(!source.includes('alfred-pennyworth-ai.github.io'), file);
      // Only configured absolute metadata/base URLs may contain the deployment host.
      const portable = source.replace(/<base href="[^"]+"\s*\/?>|<meta\s+property="og:(?:url|image)"\s+content="[^"]+"\s*\/?>|<link\s+rel="canonical"\s+href="[^"]+"\s*\/?>/g, 'CONFIGURED_METADATA');
      assert.ok(!portable.includes('alfred-pennyworth-ai.github.io'), file);
      assert.ok(!source.includes('%%SITE_URL%%'), file);
      assert.ok(!/(?:href|src)\s*=\s*["']\//i.test(source), file);
      assert.ok(!/fetch\(\s*['"`]\//.test(source), file);
      if (file.endsWith('.html')) {
        assert.ok(source.includes('src="assets/analytics.js"'), file);
        for (const [,link] of source.matchAll(/(?:href|src)="([^"]+)"/g)) {
          if (/^(https?:|#|data\/)/.test(link)) continue;
          assert.ok(builtFiles.includes(join(outputDir, link.split(/[?#]/)[0])), `${file}: ${link}`);
        }
      }
    }
    const missing = await readFile(join(outputDir, '404.html'), 'utf8');
    assert.equal(/<head>\s*<base href="([^"]+)"/.exec(missing)?.[1], url);
    assert.ok(missing.indexOf('<base') < missing.indexOf('assets/analytics.js'));
  }
});
