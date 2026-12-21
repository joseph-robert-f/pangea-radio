// Keep the previous app usable for direct comparisons on the original origin.
// A one-time marker prevents a later "Detect city by IP" from restoring an old override.
export function migrate(store, keys) {
  if (store.getItem('pangea.upgraded.v1')) return;
  for (const key of keys) {
    const old = store.getItem('pelagia.' + key);
    if (old !== null && store.getItem('pangea.' + key) === null)
      store.setItem('pangea.' + key,old);
  }
  store.setItem('pangea.upgraded.v1','1');
}

export function upgrade() {
  try { migrate(localStorage,['units','radio.mix.v1','manualCity']); } catch {}
  try { migrate(sessionStorage,['approximateCity','lastConditions']); } catch {}
}

export function getPref(key, unavailable = null) {
  try {return localStorage.getItem('pangea.' + key);} catch {return unavailable;}
}
export function putPref(key, value) {
  try {
    localStorage.setItem('pangea.'+key,value);
    return true;
  } catch {return false;}
}
