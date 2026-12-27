import {EMBED_MARK, IMPORT_PATH, SHELL_PARAM, SHELL_QUESTION} from '../../src/modules/scratch-import/protocol';

const PLAYER_FEATURES = 'autoplay; clipboard-write; fullscreen; gamepad';

export const needsShell = request => {
    const url = new URL(request.url);
    if (url.searchParams.has(SHELL_PARAM)) return false;
    const destination = request.headers.get('Sec-Fetch-Dest');
    if (!['document', 'iframe', 'frame', 'embed', 'object'].includes(destination)) return false;
    return destination === 'document' || request.headers.get('Sec-Fetch-Site') !== 'same-origin';
};

const page = (relay, sandbox) => `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Embedded Project - MistWarp</title>
<style>html, body, iframe { width: 100%; height: 100%; margin: 0; border: 0; display: block; overflow: hidden; }</style>
</head>
<body>
<script>
(function () {
    'use strict';
    var player = document.createElement('iframe');
    var address = function () {
        var url = new URL(location.href);
        url.searchParams.set('${SHELL_PARAM}', '1');
        return url.href;
    };
    var scratchProject = /^#(\\d+)/.exec(location.hash);
    var lookup = null;
    var lookUp = function () {
        if (!scratchProject) return Promise.resolve({ok: false, text: 'target'});
        if (!lookup) {
            lookup = fetch('${relay}${IMPORT_PATH}' + scratchProject[1] + '?${EMBED_MARK.join('=')}')
                .then(function (response) {
                    return response.text().then(function (text) {
                        return {ok: response.ok, text: text};
                    });
                })
                .catch(function () {
                    return {ok: false, text: ''};
                })
                .finally(function () {
                    lookup = null;
                });
        }
        return lookup;
    };
    player.title = 'MistWarp project';
    player.allow = '${PLAYER_FEATURES}';
    player.setAttribute('sandbox', '${sandbox}');
    player.src = address();
    window.addEventListener('message', function (event) {
        if (event.source === player.contentWindow) {
            if (event.data && event.data.type === '${SHELL_QUESTION}') {
                var reply = event.ports[0];
                if (reply) lookUp().then(reply.postMessage.bind(reply));
                return;
            }
            if (window.parent !== window) window.parent.postMessage(event.data, '*', event.ports);
        } else if (event.source === window.parent) {
            player.contentWindow.postMessage(event.data, '*', event.ports);
        }
    });
    window.addEventListener('hashchange', function () {
        player.src = address();
    });
    window.addEventListener('focus', function () {
        player.focus();
    });
    player.addEventListener('load', function () {
        if (document.hasFocus()) player.focus();
    });
    document.body.append(player);
}());
</script>
</body>
</html>`;

export const shellResponse = (origin, relay, sandbox) => new Response(page(relay, sandbox), {
    headers: {
        'Cache-Control': 'no-store',
        'Content-Security-Policy': `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; ` +
            `connect-src ${relay}${IMPORT_PATH}; img-src ${origin}/favicon.ico; frame-src ${origin}/embed; ` +
            `form-action 'none'; base-uri 'none'`,
        'Content-Type': 'text/html; charset=utf-8',
        'Referrer-Policy': 'strict-origin-when-cross-origin',
        'X-Content-Type-Options': 'nosniff'
    }
});
