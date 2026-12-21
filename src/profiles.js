// Representative *simulations*. No coordinates, readings or sound files
// are downloaded by opening the catalog. Day and night share one import.
const families = [
  // key, icon, day name, night name, code, temperatures °C, cloud %, breeze km/h,
  // relative humidity %, liquid mm/15min, showers mm/15min, snow cm/15min
  ['clear','sun','Sunlit skies','Still night',0,26,12,4,7,38],
  ['hot','sun-solid','Hot sun','Hot night',0,38,31,7,8,49],
  ['cold','snowflake','Winter sun','Frosty night',0,1,-8,5,9,58],
  ['clouds','cloud-sun','Broken clouds','Moonlit clouds',2,20,14,48,10,60],
  ['overcast','cloud','Overcast','Overcast night',3,16,12,98,8,78],
  ['fog','cloud','Morning fog','Night fog',45,10,8,97,4,99],
  ['breeze','wind','Light breeze','Night breeze',1,24,15,26,19,55],
  ['wind','wind','High winds','Night wind',2,18,8,56,36,61],
  ['drizzle','drop','Drizzle','Night drizzle',53,15,13,90,10,94,.08],
  ['rain','drop','Cold rain','Night rain',63,5,13,100,16,94,1.25],
  ['showers','cloud-sun','Passing showers','Night showers',81,18,13,78,19,90,1.25,1.25],
  ['downpour','drop','Downpour','Night downpour',65,21,17,100,19,98,4.25],
  ['snow','snowflake','Snowfall','Night snow',73,-5,-9,92,5,90,0,0,.24],
  ['storm','zap','Thunderstorm','Night storm',95,23,19,100,40,94,3.1,1.8]
];

export const profiles=families.flatMap(([family,icon,light,dark,code,high,low,cloud,wind,humidity,rain=0,showers=0,snow=0]) =>
  [1,0].map(day=>({
    id:family+(day?'-day':'-night'), family, day, name:day?light:dark,
    icon:day ? icon : ['clouds','overcast','showers'].includes(family)?'cloud-moon':
      ['clear','hot','cold'].includes(family)?'moon-stars':icon,
    weather:{interval:900,day,code,temp:day?high:low,cloud,humidity:family==='clear'&&!day?72:humidity,
      wind:family==='clear'&&!day?1:wind,rain,snow,showers,precip:snow ? .16 : rain,
      hour:day?(family==='fog'?8:14):23}
  }))
);
const byId = new Map(profiles.map(item=>[item.id,item]));
export function profileById(id) { return byId.get(id); }

// Declarative imports let Vite emit an independent chunk per weather family.
// Both normal and simultaneous requests share the same promise. A failure
// releases the entry for a new attempt and never stops the transport.
export function createLibrary(fetchFamily=family=>import(`./banks/${family}.js`)) {
  const pending=new Map(), ready=new Map();
  function load(id) {
    const profile=byId.get(id);
    if(!profile) return Promise.reject(new Error('Unknown weather profile.'));
    const {family}=profile;
    if(!pending.has(family)) {
      // A stalled module request must release both day and night for Retry.
      let timer;
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('Weather arrangement timed out.')), 8000);
      });
      const request = Promise.resolve().then(()=>fetchFamily(family));
      pending.set(family,Promise.race([request,timeout]).finally(()=>clearTimeout(timer)).then(pair=>{
        if(pair.day?.id!==family+'-day'||pair.night?.id!==family+'-night') throw new Error('Incomplete weather arrangement.');
        ready.set(pair.day.id,pair.day);
        ready.set(pair.night.id,pair.night);
      }).catch(err=>{pending.delete(family); throw err;}));
    }
    return pending.get(family).then(()=>ready.get(id));
  }
  return {load,peek:id=>ready.get(id)};
}
const library=createLibrary();
export const loadArrangement=library.load;
export const peekArrangement=library.peek;
