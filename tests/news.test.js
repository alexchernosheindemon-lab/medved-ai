import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const html=read('index.html');
test('release cards start with the current version, newest first',()=>{
  const releases=[...html.matchAll(/<details data-release="([\d.]+)"( open)?>/g)];
  const versions=releases.map(m=>m[1]);
  assert.equal(versions[0],JSON.parse(read('package.json')).version);
  assert.deepEqual(versions,[...new Set(versions)].sort((a,b)=>b.localeCompare(a,'en',{numeric:true})));
  assert.equal(releases.filter(m=>m[2]).length,1);
  assert.ok(releases[0][2]);
});
