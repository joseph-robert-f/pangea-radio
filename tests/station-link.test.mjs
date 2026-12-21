import test from 'node:test';
import assert from 'node:assert/strict';
import {initialTuning,stationURL} from '../src/stations.js';
import {stations} from '../src/discovery.js';
import {presetList} from '../src/tuner.js';

const root = 'https://example.com/';
const read = href => initialTuning(new URL(href).search, 'ambient');

test('all directory stations and presets round-trip with the selected style', () => {
  for (const away of stations) for (const [i] of presetList.entries()) {
    const tuning = {away,style:'minimal',preset:i+1};
    assert.deepEqual(read(stationURL(root,tuning)), tuning);
  }
});

test('leaving a preset updates the same link and keeps the current view and unrelated parameters', () => {
  const start = root+'?city=london&style=lofi&preset=rain-day&from=friend#performance';
  const live = {...read(start),preset:0,style:'ambient'};
  assert.equal(stationURL(start,live),root+'?city=london&style=ambient&from=friend#performance');
  assert.deepEqual(read(stationURL(start,live)),live);
});

test('search results with the same name as a directory city keep their own city center', () => {
  const away = {name:'London',region:'Ontario',country:'Canada',lat:42.98,lon:-81.25,tz:'America/Toronto'};
  const tuning = {away,style:'lofi',preset:0};
  const url = stationURL(root,tuning);
  assert.deepEqual(read(url),tuning);
  assert.equal(stationURL(url,{...tuning,away:stations[0]}),root+'?city=tokyo&style=lofi');
  assert.equal(stationURL(url,{...tuning,away:null}),root+'?style=lofi');
  for (const center of ['42.98,','a,b','91,30','51,200','1,2,3']) {
    const malformed = new URL(url);
    malformed.searchParams.set('center',center);
    assert.equal(read(malformed).away,null);
  }
});

test('a home visit keeps the address private until an explicit station or style selection', () => {
  const home = {away:null,style:'minimal',preset:0};
  assert.equal(stationURL(root,home),root);
  assert.equal(stationURL(root,home,true),root+'?style=minimal');
  assert.equal(new URL(stationURL(root,{...home,preset:1})).searchParams.has('city'),false);
});
