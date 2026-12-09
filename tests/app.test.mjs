import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

test('app initializes and recovers from unreachable services', async () => {
  const html = await readFile('index.html','utf8');
  const element = () => ({value:'',textContent:'',style:{},children:[],checked:true,
    append(...nodes) {this.children.push(...nodes);},
    replaceChildren(...nodes) {this.children=nodes;},
    setAttribute(name,value) {this[name]=value;},
  });
  const nodes = new Map([...html.matchAll(/id="([^"]+)"/g)].map(([,id]) => [id,element()]));
  const saved = new Map(['document','location','history','fetch'].map(key => [key,Object.getOwnPropertyDescriptor(globalThis,key)]));
  try {
    Object.assign(globalThis, {
      document:{getElementById:id=>nodes.get(id),createElement:element,createElementNS:element},
      location:{search:''},history:{replaceState(){}},
      fetch:async()=>{throw Error('Network unreachable');},
    });
    await import('../assets/app.mjs');
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(nodes.get('probe-status').textContent,/unavailable/);
    assert.equal(nodes.get('data-status').children.length,3);
    assert.ok(nodes.get('data-status').children.every(p=>p.textContent.includes('unavailable')));
    nodes.get('trace').onsubmit({preventDefault(){}});
    await new Promise(resolve=>setImmediate(resolve));
    assert.match(nodes.get('status').textContent,/Globalping is unavailable/);
    assert.equal(nodes.get('run').disabled,false);
  } finally {
    for (const [key,descriptor] of saved) {
      if (descriptor) Object.defineProperty(globalThis,key,descriptor);
      else delete globalThis[key];
    }
  }
});
test('analytics queues configured events when its external script is blocked', async () => {
  const inserted = [];
  const window = {};
  const context = {window,document:{createElement:()=>({}),getElementsByTagName:()=>[{parentNode:{insertBefore:node=>inserted.push(node)}}]}};
  // Browser window properties are globals.
  Object.defineProperty(context,'posthog',{get:()=>window.posthog});
  runInNewContext(await readFile('assets/analytics.js','utf8'), context);
  assert.equal(inserted[0].src,'https://us-assets.i.posthog.com/static/array.js');
  assert.equal(window.posthog._i[0][1].capture_pageview,true);
  assert.equal(window.posthog._i[0][1].person_profiles,'identified_only');
  assert.equal(window.posthog[0][0],'register');
  assert.equal(window.posthog[0][1].site,'internetradar');
});
