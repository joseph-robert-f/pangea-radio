import { test } from 'node:test';
import assert from 'node:assert/strict';
import { act, createElement, StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { cities } from '../src/weather.js';
import { useWeather } from '../src/useWeather.js';
import { useCitySearch } from '../src/useCitySearch.js';
import { usePins } from '../src/usePins.js';
import { placeKey, stations, useDiscovery } from '../src/discovery.js';

// The probes have no UI. Use React's actual Strict Mode setup and teardown
// with just the host hooks needed for a component that returns null.
function host(t) {
  const storage = () => {
    const map = new Map();
    return {
      getItem: key => map.get(key) ?? null,
      setItem: (key, value) => map.set(key, value),
      removeItem: key => map.delete(key)
    };
  };
  const win = Object.assign(new EventTarget(), {
    HTMLIFrameElement: class {}, HTMLInputElement: class {}, HTMLElement: class {}
  });
  win.document = Object.assign(new EventTarget(), { nodeType: 9, defaultView: win, hidden: false });
  const bindings = {
    IS_REACT_ACT_ENVIRONMENT: true, window: win, document: win.document,
    localStorage: storage(), sessionStorage: storage()
  };
  for (const [name, value] of Object.entries(bindings)) {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { configurable: true, value });
    t.after(() => {
      if (previous) Object.defineProperty(globalThis, name, previous);
      else delete globalThis[name];
    });
  }
  return Object.assign(new EventTarget(), {
    nodeType: 1, nodeName: 'DIV', tagName: 'DIV', ownerDocument: win.document,
    namespaceURI: 'http://www.w3.org/1999/xhtml'
  });
}

function probe(t, useData) {
  const root = createRoot(host(t));
  let value;
  function Listener({ input }) {
    value = useData(input);
    return null;
  }
  return {
    render: input => act(async () => root.render(createElement(StrictMode, null, createElement(Listener, { input })))),
    read: () => value,
    close: () => act(async () => root.unmount())
  };
}

const ipCity = {
  city: 'Example', country: 'United Kingdom', latitude: '51.442728', longitude: '-7.8119',
  timezone: 'Europe/London', ip: '192.0.2.1'
};

test('city search retries the failed query on reconnect or request, then stops', async t => {
  const search = probe(t, term => useCitySearch(term, 0));
  const calls = [];
  let online = false;
  t.mock.method(globalThis, 'fetch', async url => {
    calls.push(new URL(url).searchParams.get('name'));
    if (!online) throw new Error('offline');
    return Response.json({results:[{name:'Oslo', country:'Norway', latitude:59.91,
      longitude:10.75, timezone:'Europe/Oslo'}]});
  });
  const settle = () => act(async () => { await new Promise(resolve => setTimeout(resolve, 5)); });
  const reconnect = () => act(async () => { window.dispatchEvent(new Event('online')); });
  try {
    await search.render(' Oslo ');
    await settle();
    assert.equal(search.read().failed, true);
    await act(async () => search.read().retry());
    await settle();
    assert.equal(search.read().failed, true);
    online = true;
    await reconnect();
    await settle();
    assert.equal(search.read().found[0].name, 'Oslo');
    await reconnect();
    await settle();
    assert.deepEqual(calls, ['Oslo', 'Oslo', 'Oslo']);
    online = false;
    await search.render('Lisbon');
    await settle();
    assert.equal(search.read().failed, true);
    await search.render('');
    await reconnect();
    await settle();
    assert.deepEqual(calls, ['Oslo', 'Oslo', 'Oslo', 'Lisbon']);
    assert.equal(search.read().pending, false);
  } finally { await search.close(); }
});

test('home honors saved overrides, isolates stale readings, and retries automatic city lookup', async t => {
  const app = probe(t, useWeather);
  const [ny, nextCity] = cities;
  localStorage.setItem('pangea.manualCity', JSON.stringify(ny));
  sessionStorage.setItem('pangea.lastConditions', JSON.stringify({
    place: ny, weather: {
      time: Date.now() - 3600000, interval: 900, temp: 7, day: 1, rain: 0,
      precip: 0, snow: 0, humidity: 40, code: 0, wind: 5, cloud: 7
    }
  }));
  let geoCount = 0, blocked = true;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('geojs.io')) {
      geoCount++;
      if (!blocked) return Response.json(ipCity);
    }
    throw new Error('offline');
  });
  try {
    await app.render();
    assert.equal(geoCount, 0);
    assert.equal(app.read().locationSource, 'manual');
    assert.equal(app.read().status, 'stale');
    assert.equal(app.read().weather.temp, 7);
    await act(async () => app.read().choosePlace(nextCity));
    assert.equal(geoCount, 0);
    assert.equal(app.read().weather, null);
    assert.equal(app.read().status, 'offline');
    await act(async () => app.read().autoLocate());
    assert.equal(localStorage.getItem('pangea.manualCity'), null);
    assert.equal(app.read().locationSource, 'fallback');
    assert.match(app.read().error, /New York/);
    blocked = false;
    await act(async () => window.dispatchEvent(new Event('online')));
    assert.equal(geoCount, 2);
    assert.equal(app.read().locationSource, 'auto');
    assert.equal(app.read().place.lat, 51.4);
    const cached = sessionStorage.getItem('pangea.approximateCity');
    assert.ok(cached && !cached.includes(ipCity.ip) && !cached.includes(ipCity.latitude));
  } finally { await app.close(); }
});

test('a late location response cannot overwrite a newer manual city', async t => {
  const app = probe(t, useWeather);
  let complete;
  t.mock.method(globalThis, 'fetch', async url => {
    if (url.includes('geojs.io')) return new Promise(resolve => { complete = resolve; });
    throw new Error('offline');
  });
  try {
    await app.render();
    assert.equal(fetch.mock.callCount(), 1);
    await act(async () => app.read().choosePlace(cities[2]));
    await act(async () => complete(Response.json(ipCity)));
    assert.equal(app.read().locationSource, 'manual');
    assert.deepEqual(app.read().place, cities[2]);
    assert.equal(sessionStorage.getItem('pangea.approximateCity'), null);
  } finally { await app.close(); }
});

test('discovery deduplicates Strict Mode effects and unstable lists of pins', async t => {
  const app = probe(t, useDiscovery);
  t.mock.method(globalThis, 'fetch', async () => { throw new Error('offline'); });
  try {
    await app.render([]);
    assert.equal(fetch.mock.callCount(), 4);
    assert.equal(app.read().records[placeKey(stations[0])].status, 'offline');
    const extra = cities[2]; // Kyoto is outside the default station list.
    await app.render([extra, stations[0]]);
    await app.render([{ ...stations[0] }, { ...extra }]);
    assert.equal(fetch.mock.callCount(), 5);
    const requested = new URL(fetch.mock.calls[4].arguments[0]);
    assert.equal(requested.searchParams.get('latitude'), String(extra.lat));
    await act(async () => app.read().refresh());
    assert.equal(fetch.mock.callCount(), 9);
    assert.equal(app.read().busy, false);
  } finally { await app.close(); }
});

const pinKey = 'pangea.pins.v1';
const tokyo = stations.find(p => p.name === 'Tokyo');
const paris = stations.find(p => p.name === 'Paris');
const london = stations.find(p => p.name === 'London');
const savedPins = () => JSON.parse(localStorage.getItem(pinKey));
const notify = (key = pinKey, storageArea = localStorage, newValue = null) =>
  act(async () => window.dispatchEvent(Object.assign(new Event('storage'), {key, storageArea, newValue})));

test('two tabs apply the displayed pin or unpin action before queued storage events arrive', async t => {
  const app = probe(t, () => [usePins(), usePins()]);
  const click = (tab, place) => act(async () => app.read()[tab].togglePin(place));
  try {
    await app.render();
    await click(0, tokyo);
    assert.deepEqual(app.read()[1].pins, []);
    await click(1, paris);
    assert.deepEqual(savedPins(), [tokyo, paris]);
    await notify(pinKey, localStorage, JSON.stringify([tokyo]));
    for (const tab of app.read()) assert.deepEqual(tab.pins, [tokyo, paris]);
    await click(0, tokyo);
    await click(1, tokyo);
    assert.deepEqual(savedPins(), [paris]);
    await click(1, london);
    await click(0, {...london, lat: london.lat + .001});
    assert.deepEqual(savedPins(), [paris, london]);
    await click(0, paris);
    await notify();
    assert.deepEqual(app.read()[1].pins, [london]);
  } finally { await app.close(); }
});

test('a queued pin reflects remote changes made while waiting for the lock and on page restore', async t => {
  const app = probe(t, usePins);
  let flush;
  window.navigator = {locks:{request:async (key, fn) => {
    assert.equal(key, pinKey);
    flush = fn;
  }}};
  try {
    await app.render();
    await act(async () => app.read().togglePin(tokyo));
    assert.deepEqual(app.read().pins,[tokyo]);
    assert.equal(localStorage.getItem(pinKey),null);
    localStorage.setItem(pinKey, JSON.stringify([paris]));
    await act(async () => flush());
    assert.deepEqual(savedPins(),[paris,tokyo]);
    localStorage.setItem(pinKey, JSON.stringify([london]));
    await act(async () => window.dispatchEvent(new Event('pageshow')));
    assert.deepEqual(app.read().pins,[london]);
  } finally { await app.close(); }
});

test('pins sync only from local preferences and respect removals and clear', async t => {
  const app = probe(t, usePins);
  try {
    await app.render();
    localStorage.setItem(pinKey, JSON.stringify([{...tokyo, ip: '192.0.2.1'}, null, tokyo]));
    await notify('pangea.units');
    await notify(pinKey, sessionStorage);
    assert.deepEqual(app.read().pins, []);
    await notify();
    assert.deepEqual(app.read().pins, [tokyo]);
    await act(async () => app.read().togglePin({...cities[2], ip: '192.0.2.2'}));
    assert.deepEqual(savedPins(), [tokyo, cities[2]]);
    for (const key of [pinKey, null]) {
      localStorage.removeItem(pinKey);
      await notify(key);
      assert.deepEqual(app.read().pins, []);
      assert.equal(localStorage.getItem(pinKey), null);
      await act(async () => app.read().togglePin(paris));
    }
  } finally { await app.close(); }
});

test('unsaved pin edits survive blocked storage and merge with remote changes on recovery', async t => {
  const app = probe(t, usePins);
  const click = place => act(async () => app.read().togglePin(place));
  localStorage.setItem(pinKey, JSON.stringify([tokyo]));
  try {
    await app.render();
    const write = t.mock.method(localStorage, 'setItem', () => { throw Error('quota'); });
    await click(paris);
    await click(tokyo);
    assert.equal(app.read().canSave, false);
    assert.deepEqual(app.read().pins, [paris]);
    write.mock.restore();
    localStorage.setItem(pinKey, JSON.stringify([tokyo, london]));
    await notify();
    assert.deepEqual(app.read().pins, [london, paris]);
    const read = t.mock.method(localStorage, 'getItem', () => { throw Error('blocked'); });
    await click(cities[2]);
    await notify();
    assert.deepEqual(app.read().pins, [london, paris, cities[2]]);
    read.mock.restore();
    assert.deepEqual(savedPins(), [tokyo, london]);
    await click(paris);
    assert.equal(app.read().canSave, true);
    assert.deepEqual(savedPins(), [london, cities[2]]);
  } finally { await app.close(); }
});

import {createLibrary} from '../src/profiles.js';
import {useArrangement} from '../src/useArrangement.js';

test('an out-of-order weather import, a retry and a return to live weather never select the wrong song', async t=>{
  const requests={};
  const library=createLibrary(key=>new Promise((resolve,reject)=>{
    requests[key]={ok:()=>resolve({day:{id:key+'-day'},night:{id:key+'-night'}}),reject};
  }));
  const app=probe(t,id=>useArrangement(id,library.load,library.peek));
  try{
    await app.render('wind-day');
    await act(async()=>requests.wind.ok());
    assert.equal(app.read().data.id,'wind-day');
    await app.render('rain-night');
    await app.render('clear-day');
    assert.equal(app.read().data,undefined);
    await act(async()=>requests.clear.ok());
    await act(async()=>requests.rain.ok());
    assert.equal(app.read().data.id,'clear-day');
    await app.render('snow-night');
    await act(async()=>requests.snow.reject(Error('offline')));
    assert.equal(app.read().failed,true);
    await act(async()=>app.read().retry());
    await act(async()=>requests.snow.ok());
    assert.equal(app.read().data.id,'snow-night');
    await app.render('breeze-day');
    await app.render('wind-day');
    await act(async()=>requests.breeze.ok());
    assert.equal(app.read().data.id,'wind-day');
  }finally{await app.close();}
});
