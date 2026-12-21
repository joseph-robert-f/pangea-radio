// Public releases contain the radio and weather banks only. Fail closed if
// any private comparison code or unexpected assets enter this directory.
import {readFileSync, readdirSync, statSync} from 'node:fs';
import {join} from 'node:path';
import assert from 'node:assert/strict';
import {profiles} from '../src/profiles.js';

const root='dist/cloudflare';
const files=readdirSync(root,{recursive:true}).filter(f=>statSync(join(root,f)).isFile());
const banks=new Set(profiles.map(p=>p.family));
const chunks=new Set(['music','index',...banks]);
const exclude=/listening[ -]?room|\?room|room-(?:worker|audio|link|word)|pangea\.room\.|Blind test|Mystery X|Compare arrangements|legacy\.js|loudness\.js/i;
for(const name of files){
  const file=join(root,name);
  const data=readFileSync(file);
  assert.ok(data.length && data.length===statSync(file).size, 'Incomplete file '+file);
  assert.doesNotMatch(name,exclude);
  if(!/\.(?:woff2?|png)$/.test(name))assert.doesNotMatch(data.toString(),exclude, 'Private content in '+name);
  const js=name.match(/^assets\/(\w+)-[\w-]+\.js$/);
  if(js)assert.ok(chunks.delete(js[1]),'Unexpected script '+name);
  else assert.match(name,/^(index\.html|pangea\.png|THIRD-PARTY\.md|licenses\/[\w.-]+\.txt|assets\/(index-[\w-]+\.css|[\w-]+\.woff2?))$/);
}
assert.equal(chunks.size,0,'Missing scripts '+[...chunks]);
for(const f of ['index.html','pangea.png','THIRD-PARTY.md'])assert.ok(files.includes(f));
assert.equal(banks.size,14);
assert.equal(profiles.length,28);
console.log('Radio-only release verified.',files.length,'files including 14 weather modules and the synth.');
