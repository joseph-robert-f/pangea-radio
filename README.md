# Pangea Radio

[Pangea Radio](https://pangearadio.app) makes music in your browser using the weather in the city you pick.

## Run locally

Use Node.js 22. Run `npm ci` to install dependencies, then `npm run dev` to start Vite.

## Test and preview

The packaging test checks files created by the private listening build. On a fresh checkout, run these commands in order after installing dependencies.

```sh
npm run build
npm test
npm run build:cloudflare
npm run preview -- --outDir dist/cloudflare --port 5187
```

Open [the local preview](http://127.0.0.1:5187) to try the public radio.

Only `dist/cloudflare/` goes to the production Worker `pangea-radio`. The Cloudflare build checks that the listening room stays out of the public files. Keep recordings, answer keys and reports out of Git.

## Deploy

Push to `staging` and check [staging.pangearadio.app](https://staging.pangearadio.app). When it's ready, merge `staging` into `main` to update [pangearadio.app](https://pangearadio.app). A direct push to `main` also goes live.

Each Worker uses Cloudflare Workers Builds with this repo's root directory, `npm run build:ci` and preview builds disabled. The deploy step runs only after the builds, tests and public file checks pass.

| Branch | Worker | Deploy command |
| --- | --- | --- |
| `staging` | `pangea-radio-staging` | `npm run deploy -- staging` |
| `main` | `pangea-radio` | `npm run deploy -- production` |

Cloudflare manages both domains. Staging adds `scripts/staging-headers` to discourage indexing and caching. Anyone with the staging URL can open it, so keep private listening material out of both deployments.

See [third-party credits](THIRD-PARTY.md) for the libraries, fonts and map data.
