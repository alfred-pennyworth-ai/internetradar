import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp, mkdir, writeFile, readFile, rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {get} from '../scripts/lib.mjs';

test('excessive numeric and date Retry-After values fail immediately', async () => {
  const original = globalThis.fetch;
  try {
    for (const retry of ['61', new Date(Date.now()+120000).toUTCString()]) {
      globalThis.fetch = async () => new Response('', {status:429, headers:{'Retry-After':retry}});
      await assert.rejects(get('https://example.org'), /exceeds 60 seconds/);
    }
  } finally { globalThis.fetch = original; }
});

async function runSource(name, mock) {
  const dir = await mkdtemp(join(tmpdir(), 'ir-source-'));
  try {
    await mkdir(join(dir,'data'));
    await writeFile(join(dir,`data/${name === 'fetch-cables' ? 'cables' : 'ix'}.json`), 'previous');
    const script = `globalThis.setTimeout = (fn) => { queueMicrotask(fn); return 0; };\nglobalThis.fetch = ${mock};\nawait import(${JSON.stringify(new URL(`../scripts/${name}.mjs`, import.meta.url).href)});`;
    const entry = join(dir, 'run.mjs');
    await writeFile(entry, script);
    const result = spawnSync(process.execPath, [entry], {cwd:dir, encoding:'utf8'});
    const data = await readFile(join(dir,`data/${name === 'fetch-cables' ? 'cables' : 'ix'}.json`),'utf8');
    return {result, data};
  } finally { await rm(dir,{recursive:true,force:true}); }
}
test('Overpass remarks preserve the previous dataset and signal failure', async () => {
  const {result, data} = await runSource('fetch-cables', `async () => new Response(JSON.stringify({remark:'runtime timeout',elements:[{id:1,geometry:[{lat:1,lon:1},{lat:2,lon:2}]}]}))`);
  assert.equal(result.status,1);
  assert.equal(data,'previous');
});
test('PeeringDB counts all linked facilities without manufacturing coordinates', async () => {
  const tables = {
    ix:[{id:1,name:'Fixture'},{id:2,name:'Missing'}],
    ixfac:[{ix_id:1,fac_id:10},{ix_id:1,fac_id:11},{ix_id:1,fac_id:12},{ix_id:1,fac_id:10},{ix_id:2,fac_id:11}],
    fac:[{id:10,latitude:'12.1234567',longitude:'34.7654321'},{id:11,latitude:'',longitude:null}],
    ixlan:[{id:5,ix_id:1},{id:6,ix_id:2}],
    ixpfx:[{ixlan_id:5,prefix:'1.2.3.0/24'},{ixlan_id:6,prefix:'2001:db8::/32'}],
  };
  const {result,data} = await runSource('fetch-peeringdb', `async url => new Response(JSON.stringify({data:${JSON.stringify(tables)}[new URL(url).pathname.split('/').at(-1)]}))`);
  assert.equal(result.status,0,result.stderr);
  const {items} = JSON.parse(data);
  assert.equal(items[0].facilityCount,3);
  assert.equal(items[0].lat,12.12346);
  assert.equal(items[0].lon,34.76543);
  assert.deepEqual(items[0].prefixes,['1.2.3.0/24']);
  assert.equal(items[1].lat,null);
  assert.equal(items[1].lon,null);
});

test('available generated datasets have usable structure and finite coordinates', async () => {
  for (const name of ['land','ix','cables']) {
    let source;
    try { source = await readFile(`data/${name}.json`, 'utf8'); }
    catch (e) { if (e.code === 'ENOENT') continue; throw e; }
    const data = JSON.parse(source);
    assert.ok(Number.isFinite(Date.parse(data.fetchedAt)), name);
    const coordinates = points => {
      if (typeof points[0] === 'number') {
        assert.equal(points.length, 2);
        assert.ok(points.every(Number.isFinite));
        assert.ok(Math.abs(points[0]) <= 180 && Math.abs(points[1]) <= 90);
      } else { assert.ok(points.length); points.forEach(coordinates); }
    };
    if (name === 'land') {
      assert.ok(data.features.length);
      for (const f of data.features) {
        coordinates(f.geometry.coordinates);
        const rings = f.geometry.type === 'Polygon' ? f.geometry.coordinates : f.geometry.coordinates.flat();
        for (const ring of rings) { assert.ok(ring.length >= 4); assert.deepEqual(ring[0], ring.at(-1)); }
      }
    } else {
      assert.ok(data.items.length);
      for (const item of data.items) {
        if (name === 'cables') { assert.ok(item.coordinates.length >= 2); coordinates(item.coordinates); }
        else {
          assert.ok(Array.isArray(item.prefixes));
          if (item.lat !== null || item.lon !== null) coordinates([item.lon,item.lat]);
          assert.ok(Number.isInteger(item.facilityCount) && item.facilityCount >= 0);
        }
      }
    }
  }
});
