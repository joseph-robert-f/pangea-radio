// Reduce Natural Earth polygons to runs of cells. The app ships the raster
// grid only, with no tiles, geographic runtime or third party map requests.
const fs = require('node:fs');
const topo = require('topojson-client');
const source = require('world-atlas/land-50m.json');
const feature = topo.feature(source, source.objects.land);
const land = feature.features.flatMap(({geometry:g}) => g.type === 'Polygon' ? [g.coordinates] : g.coordinates);
const cols = 184, rows = 76;
const cells = Array.from({length: rows}, () => new Uint8Array(cols));
for (const rings of land) {
  const points = rings.flat();
  const yValues = points.map(p=>p[1]);
  const top = Math.max(0,Math.floor((88 - Math.max(...yValues))/2));
  const bottom = Math.min(rows-1,Math.floor((88 - Math.min(...yValues))/2));
  for (let y=top; y<=bottom; y++) {
    const lat = 87-2*y;
    const cross = [];
    for (const ring of rings) for (let i=1; i<ring.length; i++) {
      const [x1,y1] = ring[i-1], [x2,y2] = ring[i];
      if ((y1 > lat) !== (y2 > lat)) cross.push(x1+(x2-x1)*(lat-y1)/(y2-y1));
    }
    cross.sort((a,b)=>a-b);
    for (let i=0;i<cross.length-1;i+=2) {
      const start = Math.ceil((cross[i]+183)/2);
      const end = Math.floor((cross[i+1]+183)/2);
      for (let x=start;x<=end;x++) cells[y][x] = 1;
    }
  }
}
const lines = cells.map(row => Array.from(row).join(''));
fs.writeFileSync('src/land.json',JSON.stringify(lines,null,1) + '\n');
