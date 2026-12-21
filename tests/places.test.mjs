import {test} from 'node:test';
import assert from 'node:assert/strict';
import {findPlaces} from '../src/weather.js';
import {visiblePlaces, searchTarget} from '../src/stations.js';

const maine = {name:'Portland',region:'Maine',country:'United States',lat:43.66,lon:-70.25,tz:'America/New_York'};
const oregon = {...maine,region:'Oregon',lat:45.52,lon:-122.68,tz:'America/Los_Angeles'};
const paris = {name:'Paris',region:'Île-de-France',country:'France',lat:48.86,lon:2.35,tz:'Europe/Paris'};
const rio = {name:'Rio de Janeiro',region:'Rio de Janeiro',country:'Brazil',lat:-22.91,lon:-43.17,tz:'America/Sao_Paulo'};

function stub(t, byQuery) {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, {signal}) => {
    const name = new URL(url).searchParams.get('name');
    calls.push(name);
    signal?.throwIfAborted();
    const matches = byQuery[name];
    if (!matches) return Response.json({generationtime_ms:0.1});
    const results = matches.map(p => ({
      name:p.name, admin1:p.region, country:p.country, latitude:p.lat, longitude:p.lon, timezone:p.tz
    }));
    return Response.json({results});
  });
  return calls;
}

test('home and pinned searches accept city and region or country with or without commas', async t => {
  const places = [oregon, maine, paris, rio];
  stub(t, {Portland:[oregon,{...maine,name:'South Portland'},maine], Paris:[paris], 'Rio de Janeiro':[rio]});
  for (const [query, expected] of [
    ['Portland Maine',maine], ['Portland, Maine',maine], ['Portland,  Oregon',oregon],
    ['Paris France',paris], ['Paris,France',paris], ['Paris, Ile-de-France',paris],
    ['Rio de Janeiro Brazil',rio], ['Rio de Janeiro, Brazil',rio]
  ]) {
    assert.deepEqual(await findPlaces(query), [expected], query);
    for (const filter of ['all','pins']) {
      const shown = visiblePlaces({places,records:{},query,filter,pins:places});
      assert.deepEqual(shown, [expected], query);
    }
  }
});

test('multiword names get the first request and a good result needs no fallback', async t => {
  const calls = stub(t, {'Rio de Janeiro':[rio], 'Portland, Maine':[maine]});
  assert.deepEqual(await findPlaces('Rio de Janeiro'), [rio]);
  assert.deepEqual(await findPlaces('Portland, Maine'), [maine]);
  assert.deepEqual(calls, ['Rio de Janeiro','Portland, Maine']);
});

test('a two-word region can follow a two-word city with or without a comma', async t => {
  const santaFe = {name:'Santa Fe', region:'New Mexico', country:'United States',
    lat:35.69, lon:-105.94, tz:'America/Denver'};
  const calls = stub(t, {'Santa Fe':[santaFe]});
  for (const query of ['Santa Fe New Mexico','Santa Fe, New Mexico']) {
    assert.deepEqual(await findPlaces(query), [santaFe]);
  }
  assert.deepEqual(calls, ['Santa Fe New Mexico','Santa Fe New','Santa Fe','Santa Fe, New Mexico','Santa Fe']);
});

test('a failed qualifier cannot select a namesake, and ambiguous results require a choice', async t => {
  const calls = stub(t, {Portland:[oregon,maine]});
  assert.deepEqual(await findPlaces('Portland, England'), []);
  assert.deepEqual(calls, ['Portland, England','Portland']);
  const query = 'Portland, United States';
  const shown = await findPlaces(query);
  assert.deepEqual(shown, [oregon,maine]);
  assert.equal(searchTarget({query,shown}), null);
});

test('network failure and cancellation never trigger a second geocoding request', async t => {
  const request = t.mock.method(globalThis, 'fetch', async (_, {signal}) => {
    signal?.throwIfAborted();
    return Response.json({}, {status:503});
  });
  await assert.rejects(findPlaces('Portland Maine'), {status:503});
  await assert.rejects(findPlaces('Portland Maine', AbortSignal.abort()), {name:'AbortError'});
  assert.equal(request.mock.callCount(), 2);
});
