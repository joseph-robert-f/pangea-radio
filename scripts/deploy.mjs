import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync} from 'node:fs';

const [environment, ...options] = process.argv.slice(2);
const targets = new Map([
  ['staging', {branch: 'staging', worker: 'pangea-radio-staging'}],
  ['production', {branch: 'main', worker: 'pangea-radio'}],
]);
const target = targets.get(environment);
assert.ok(target, 'Choose staging or production.');
assert.ok(!options.length || (options.length === 1 && options[0] === '--dry-run'),
  'Only --dry-run is supported.');

const {WORKERS_CI_BRANCH, WRANGLER_CI_OVERRIDE_NAME} = process.env;
assert.equal(WORKERS_CI_BRANCH, target.branch, 'Unexpected deployment branch');
if (WRANGLER_CI_OVERRIDE_NAME !== undefined) {
  assert.equal(WRANGLER_CI_OVERRIDE_NAME, target.worker, 'Unexpected Cloudflare Worker');
}

// Validate the exact directory we upload, then add the staging-only response headers.
await import('./check-public.mjs');
if (environment === 'staging') {
  copyFileSync('scripts/staging-headers', 'dist/cloudflare/_headers');
}
execFileSync('wrangler', ['deploy', '--env', environment, '--name', target.worker, ...options],
  {stdio: 'inherit'});
