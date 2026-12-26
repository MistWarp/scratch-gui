# Player relay

A Cloudflare Worker that makes requests for projects running in the locked player, so websites see its address instead of the player's. The player side lives in `src/modules/player-relay`, and the page rule in `functions/_share/player-policy.js`.

The player only uses the relay when the Pages variable `PLAYER_RELAY_URL` is set to its address, `https://relay.mistwarp.org`. Without it the player works as it did before.

| Path | Purpose |
| --- | --- |
| `GET /v1/pass?project=<id>` | Issues a pass that lasts 30 minutes. |
| `/v1/r/<pass>/https/<host>/<path>` | Makes one request. |
| `/v1/r/<pass>/wss/<host>/<path>` | Opens a WebSocket. |

## Limits

The limits are in `wrangler.jsonc`. `DAILY_REQUESTS` is the shared daily cap, and `DAILY_EXTENSION_REQUESTS` is a reserve that keeps gallery extensions loading after it is reached.

Each project starts the day with `DAILY_PER_PROJECT` requests and gets `DAILY_PER_PLAY` more for every play. One address adds at most `PLAYS_PER_ADDRESS` plays to a project. Loading gallery extensions does not use up a project's requests.

Set `ENABLED` to `false` to stop all requests.

A Durable Object keeps the daily total and the key that signs passes. It counts plays and requests per project and per address in memory only. Requests are taken from the daily total in small batches to keep calls to it down. The Worker writes no logs.

A module import from a CDN uses the pass from when the project loaded, so it stops working after 30 minutes.

## What it does not hide

New tabs, websites a player chooses to show, and cloud variables connect directly. Code written to defeat the relay may still find a way in some browsers.

## Working on it

```sh
npx wrangler dev --config workers/player-relay/wrangler.jsonc
npx jest test/unit/player-relay-worker.test.js
```
