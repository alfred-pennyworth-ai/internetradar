import test from 'node:test';
import assert from 'node:assert/strict';
import { readdir, readFile } from 'node:fs/promises';
test('shared design assets are local, licensed and linked on every page', async () => {
  const root = new URL('../', import.meta.url);
  const pages = (await readdir(root, { recursive: true })).filter(name => name.endsWith('.html') && !name.startsWith('_site/') && !name.startsWith('node_modules/') && !name.startsWith('.'));
  assert.ok(pages.length > 0);
  for (const name of pages) {
    const html = await readFile(new URL(name, root), 'utf8');
    assert.match(html, /href\s*=\s*["']assets\/ds\.css["']/);
    assert.match(html, /<script\s+src=["']assets\/ds\.js["']\s+defer><\/script>/);
    assert.ok(html.indexOf('assets/ds.css') < html.indexOf('assets/style.css'), `${name}: shared styles load first`);
    assert.match(html, /<link\s+rel="preload"\s+href="assets\/fonts\/manrope-latin-wght-normal\.woff2"\s+as="font"\s+type="font\/woff2"\s+crossorigin/);
    assert.match(html, /assets\/analytics\.js/);
    assert.match(html, /class="ds-skip"/);
  }
  assert.ok((await readFile(new URL('assets/fonts/manrope-latin-wght-normal.woff2', root))).length > 1000);
  assert.match(await readFile(new URL('assets/fonts/OFL-Manrope.txt', root), 'utf8'), /SIL OPEN FONT LICENSE/);
  const css = await readFile(new URL('assets/ds.css', root), 'utf8');
  assert.match(css, /prefers-reduced-motion\s*:\s*reduce/);
  assert.match(css, /@font-face\s*\{[^}]*src\s*:\s*url\(\s*['"]?fonts\/manrope-latin-wght-normal\.woff2['"]?\s*\)/s);
  assert.ok(Buffer.byteLength(css) < 14000);
  assert.ok((await readFile(new URL('assets/ds.js', root))).length < 3000);
  async function inspect(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || ['node_modules', '_site'].includes(entry.name)) continue;
      const file = new URL(entry.name + (entry.isDirectory() ? '/' : ''), dir);
      if (entry.isDirectory()) { await inspect(file); continue; }
      if (!/\.(html|css|js|mjs|json|md|txt)$/.test(entry.name)) continue;
      const source = await readFile(file, 'utf8');
      for (const forbidden of ['ap' + 'yx', 'gp' + 'usd']) assert.ok(!source.toLowerCase().includes(forbidden), `${file}: reference branding`);

    }
  }
  await inspect(root);
});


test('site CSS and app reference only defined shared tokens', async () => {
  const css = await readFile('assets/ds.css', 'utf8');
  const defined = new Set([...css.matchAll(/(--ds-[\w-]+)\s*:/g)].map(match => match[1]));
  for (const file of ['assets/style.css', 'assets/app.mjs']) {
    const source = await readFile(file, 'utf8');
    for (const [, token] of source.matchAll(/var\(\s*(--ds-[\w-]+)/g)) {
      assert.ok(defined.has(token), `${file}: undefined token ${token}`);
    }
  }
});

test('dark panel latency colours meet text contrast requirements', async () => {
  const css = await readFile('assets/style.css', 'utf8');
  const panel = /\.map-panel\s*\{([^}]+)\}/.exec(css)[1];
  const background = /background:\s*(#[0-9a-f]{6})/i.exec(panel)[1];
  function luminance(hex) {
    const rgb = hex.slice(1).match(/../g).map(c => parseInt(c, 16) / 255)
      .map(c => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
    return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
  }
  for (const tier of [2, 5, 4]) {
    const foreground = new RegExp(`--ds-chart-${tier}:\\s*(#[0-9a-f]{6})`, 'i').exec(panel)?.[1];
    assert.ok(foreground, `Panel overrides tier ${tier}`);
    const contrast = (luminance(foreground) + .05) / (luminance(background) + .05);
    assert.ok(contrast >= 4.5, `Tier ${tier}: ${contrast.toFixed(2)}:1`);
  }
});
