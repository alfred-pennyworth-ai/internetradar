import test from 'node:test';
import assert from 'node:assert/strict';
import { showDataset } from '../assets/presentation.mjs';
test('presentation uses actual counts and verified dates, preserving unavailable sources', () => {
  const saved = Object.getOwnPropertyDescriptor(globalThis, 'document');
  const nodes = new Map(['ds-ix', 'ds-cables', 'ds-freshness'].map(id => [id, {textContent: ''}]));
  globalThis.document = {getElementById: id => nodes.get(id)};
  try {
    showDataset('ix', {items: [], fetchedAt: '2026-12-01T00:00:00Z'});
    showDataset('cables', {features: [{}], fetchedAt: 'invalid'});
    assert.equal(nodes.get('ds-ix').textContent, '0');
    assert.equal(nodes.get('ds-cables').textContent, '1');
    assert.match(nodes.get('ds-freshness').textContent, /ix: 2026-12-01(?: ·|$)/);
    assert.match(nodes.get('ds-freshness').textContent, /cables: Unavailable/);
    for (const invalid of [null, {}, {fetchedAt: '2026-12-03T00:00:00Z'}, {items: 'invalid', fetchedAt: '2026-12-03T00:00:00Z'}, {items: [], fetchedAt: 'invalid'}, {items: []}]) {
      showDataset('ix', {items: [], fetchedAt: '2026-12-02T12:34:56Z'});
      assert.match(nodes.get('ds-freshness').textContent, /ix: 2026-12-02(?: ·|$)/);
      showDataset('ix', invalid);
      assert.match(nodes.get('ds-freshness').textContent, /ix: Unavailable/);
    }
    assert.equal(nodes.get('ds-ix').textContent, '0');
    showDataset('ix', null);
    assert.equal(nodes.get('ds-ix').textContent, 'Unavailable');
    showDataset('cables', null);
    assert.equal(nodes.get('ds-cables').textContent, 'Unavailable');
  } finally {
    if (saved) Object.defineProperty(globalThis, 'document', saved);
    else delete globalThis.document;
  }
});
