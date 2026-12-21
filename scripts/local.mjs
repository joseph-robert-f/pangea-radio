// Serve only the prebuilt client, never the project directory or a LAN interface.
import {createServer} from 'node:http';
import {readFile, readdir, stat} from 'node:fs/promises';
import {extname} from 'node:path';

const root = new URL('../dist/client/', import.meta.url);
const files = new Set(await readdir(root, {recursive:true}));
const types = {
  '.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8', '.woff':'font/woff', '.woff2':'font/woff2',
  '.txt':'text/plain; charset=utf-8', '.md':'text/plain; charset=utf-8', '.png':'image/png'
};
// Snapshot the small release once. Synced folders can evict a file or
// change its contents during a rebuild while a listener is tuning.
const assets = new Map();
for (const path of files) {
  if (!types[extname(path)]) continue;
  const file = new URL(path,root);
  const info = await stat(file);
  if (!info.isFile()) continue;
  const data = await readFile(file);
  if (!data.length || data.length !== info.size) throw Error('Incomplete local asset: ' + path);
  assets.set(path, data);
}
const server = createServer(async (req,res) => {
  try {
    if (!['HEAD','GET'].includes(req.method)) return res.writeHead(405).end();
    const path = new URL(req.url, 'http://127.0.0.1').pathname.slice(1) || 'index.html';
    if (!assets.has(path)) return res.writeHead(404).end();
    const data = assets.get(path);
    res.writeHead(200, {'Content-Type':types[extname(path)], 'Cache-Control':'no-cache',
      'Referrer-Policy':'no-referrer', 'X-Content-Type-Options':'nosniff'});
    res.end(req.method === 'HEAD' ? undefined : data);
  } catch { res.writeHead(404).end(); }
});
server.on('error', error => {
  if (error.code === 'EADDRINUSE') server.listen(0,'127.0.0.1');
  else throw error;
});
server.on('listening', () => console.log('Pangea Radio  http://127.0.0.1:' + server.address().port + '/'));
server.listen(5185,'127.0.0.1');
