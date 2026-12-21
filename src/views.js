export const views=['radio','about','performance'];
export function viewFor(hash) {
  const name=hash.slice(1);
  return views.includes(name) ? name : 'radio';
}
export const stationStatus = {loading:'Checking weather…',offline:'Weather unavailable',live:'Live weather',stale:'Last reading',preset:'Weather preset'};

export const voices = {2:'City melody',3:'Weather instrument'};

export function exampleGuide({weather,bank,place,radio,example}) {
  const waiting = !place || weather.status==='loading' ||
    (weather.status!=='offline' && !weather.arrangement && !bank.failed);
  if (waiting) return {waiting, status:'Loading clips…'};
  const muted=radio.muted;
  let status;
  if (example.error) status=example.error;
  else if (muted) status='Unmute to hear the clips.';
  else if (example.layer!=null) {
    status=(example.loading?'Preparing ':'Playing ')+voices[example.layer].toLowerCase()+'.';
  } else if (radio.playing||radio.loading) status='Clips pause the radio.';
  else status='';
  return {waiting, status};
}

