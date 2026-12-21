import { cp } from 'node:fs/promises';
const target=process.argv[2]==='cloudflare' ? 'dist/cloudflare/' : 'dist/client/';
for (const item of ['THIRD-PARTY.md','licenses']) {
  await cp(item, target + item, {recursive: true});
}
