# Player relay

A Cloudflare Worker that makes requests for projects running in the locked player, so websites see its address instead of the player's. The player side lives in `src/modules/player-relay`, and the page rule in `functions/_share/player-policy.js`.

The player only uses the relay when the Pages variable `PLAYER_RELAY_URL` is set to its address, `https://relay.mistwarp.org`. Without it the player sends requests itself, as it did before the relay, but embeds cannot open Scratch projects.

| Path | Purpose |
| --- | --- |
| `GET /v1/pass?project=<id>` | Issues a pass that lasts 24 hours. |
| `/v1/r/<pass>/https/<host>/<path>` | Makes one request. |
| `/v1/r/<pass>/wss/<host>/<path>` | Opens a WebSocket. |
| `GET /v1/scratch/<id>` | Gets the title, author, instructions, credits and download token of a shared Scratch project, so MistWarp can play or import it. |

## Limits

The limits are in `wrangler.jsonc`. `DAILY_REQUESTS` is the shared daily cap, and `DAILY_EXTENSION_REQUESTS` is a reserve that keeps gallery extensions loading after it is reached.

Each project starts the day with `DAILY_PER_PROJECT` requests and gets `DAILY_PER_PLAY` more for every play. One address adds at most `PLAYS_PER_ADDRESS` plays to a project. Loading gallery extensions does not use up a project's requests.

Set `ENABLED` to `false` to stop all requests.

A Durable Object keeps the daily total and the key that signs passes. It counts plays and requests per project and per address in memory only. Requests are taken from the daily total in small batches to keep calls to it down. The Worker writes no logs.

Links inside a stylesheet are rewritten as it passes through, so its fonts, images and imports also use the relay. The browser asks for them only when the page needs them, and each one counts as a request. A stylesheet requested with `crossorigin` is passed on unchanged, because an `integrity` value would no longer match. So is one over 2 MB, or one with more than 20,000 links or whose links would add more than 4 MB.

Links in a stylesheet and module imports from a CDN keep the pass from when they were loaded, so they stop working after 24 hours.

## Scratch projects

Playing or importing a Scratch project starts with a lookup. It takes a numeric project ID from the editor, the player or the packager and asks only `api.scratch.mit.edu`. The project, its images and its sounds still come straight from Scratch.

A download token starts with the time it expires, about five minutes after Scratch makes it. An answer is kept until 30 seconds before that, and never longer than 270 seconds. That a project is missing is kept for a minute. Each Cloudflare location keeps its own copy, and the Durable Object keeps one in memory for all of them, so a busy project costs about one lookup every few minutes. Nothing about a project is written to storage. A project that stops being shared can still be opened for up to five minutes.

Lookups have their own limits and never use the player's daily total. `IMPORTS_PER_SECOND` applies to everyone together, `DAILY_IMPORTS` is the shared daily cap, and `DAILY_IMPORTS_PER_ADDRESS` is for one address. Lookups that arrive together wait up to five seconds for their turn, and people who open the same project share one. One address can have five waiting at once, and the player keeps trying for about half a minute, so a class can open different projects together.

An embedded player runs without an address of its own, so the MistWarp page around it (`functions/_share/player-shell.js`) does the lookup, for the project in its own address only, and adds `?for=embed`. Any other MistWarp page inside a frame adds it too. `IMPORT_ORIGINS` must never contain `null`, because any website can make a request with that origin. Embeds can use at most `DAILY_EMBED_IMPORTS` of the daily cap, wait half as long, and are counted apart from the same person's other lookups, so a popular embed cannot stop people opening projects on MistWarp. Set `DAILY_EMBED_IMPORTS` to `0` to stop only embeds.

If Scratch refuses a request, all lookups stop for at least ten minutes. Do not work around a block.

Set `SCRATCH_IMPORTS` to `false` to stop lookups and keep the rest of the relay. To do it without a deploy, change the variable in the Cloudflare dashboard, then change it here as well, because the next deploy puts back the value in `wrangler.jsonc`.

## What it does not hide

New tabs, websites a player chooses to show, and cloud variables connect directly. Code written to defeat the relay may still find a way in some browsers.

## Working on it

```sh
npx wrangler dev --config workers/player-relay/wrangler.jsonc
npx jest test/unit/player-relay-worker.test.js test/unit/scratch-import-worker.test.js
```
