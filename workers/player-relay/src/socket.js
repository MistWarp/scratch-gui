import {Refused, USER_AGENT, checkedTarget, send} from './forward.js';

const TOO_LARGE = 1009;
const GOING_AWAY = 1001;
const ENCODER = new TextEncoder();

const sizeOf = data => (typeof data === 'string' ? ENCODER.encode(data).byteLength : data.byteLength);

const canSendCode = code => code === 1000 || (code >= 3000 && code <= 4999);

export const joinSockets = (player, site, {maxBytes, maxMinutes}) => {
    let left = maxBytes;
    let open = true;
    let timer = null;
    const end = (code, reason) => {
        if (!open) return;
        open = false;
        clearTimeout(timer);
        for (const socket of [player, site]) {
            try {
                socket.close(code, reason);
            } catch (e) {
                continue;
            }
        }
    };
    const pass = (from, to) => {
        from.addEventListener('message', ({data}) => {
            if (!open) return;
            left -= sizeOf(data);
            if (left < 0) {
                end(TOO_LARGE, 'This connection has reached its size limit');
                return;
            }
            try {
                to.send(data);
            } catch (e) {
                end(GOING_AWAY, '');
            }
        });
        from.addEventListener('close', ({code, reason}) => end(canSendCode(code) ? code : 1000, reason));
        from.addEventListener('error', () => end(GOING_AWAY, ''));
    };
    pass(player, site);
    pass(site, player);
    timer = setTimeout(() => end(GOING_AWAY, 'This connection has reached its time limit'), maxMinutes * 60 * 1000);
};

export const forwardSocket = async (request, target, {ownHost, now, maxSocketBytes, maxSocketMinutes}) => {
    const url = await checkedTarget(target, ownHost, now);
    const headers = new Headers({'origin': 'null', 'upgrade': 'websocket', 'user-agent': USER_AGENT});
    const protocols = request.headers.get('sec-websocket-protocol');
    if (protocols) headers.set('sec-websocket-protocol', protocols);
    const response = await send(url, {headers});
    const site = response.webSocket;
    if (response.status !== 101 || !site) throw new Refused('unreachable');
    const [client, player] = Object.values(new WebSocketPair());
    site.binaryType = 'arraybuffer';
    player.binaryType = 'arraybuffer';
    joinSockets(player, site, {maxBytes: maxSocketBytes, maxMinutes: maxSocketMinutes});
    player.accept();
    site.accept();
    const chosen = response.headers.get('sec-websocket-protocol');
    return new Response(null, {
        status: 101,
        webSocket: client,
        headers: chosen ? {'sec-websocket-protocol': chosen} : {}
    });
};
