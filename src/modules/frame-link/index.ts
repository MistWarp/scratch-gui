export type Handlers = Record<string, (value: unknown) => unknown>;

export interface Peer {
    send: (type: string, value?: unknown, transfer?: Transferable[]) => void;
    request: (type: string, value?: unknown, transfer?: Transferable[]) => Promise<unknown>;
}

export interface FrameHost extends Peer {
    isConnected: () => boolean;
    dispose: () => void;
}

export interface FrameGuest extends Peer {
    connect: () => void;
}

export type LinkedFrame = Pick<HTMLIFrameElement, 'addEventListener' | 'contentWindow' | 'removeEventListener'>;

export interface FrameHostOptions {
    events?: Handlers;
    frame: () => LinkedFrame | null | undefined;
    handlers?: Handlers;
    name: string;
    onConnect?: () => void;
    onDisconnect?: () => void;
    page?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

export interface FrameGuestOptions {
    events?: Handlers;
    handlers?: Handlers;
    name: string;
    onDisconnect?: () => void;
    page?: {addEventListener?: Window['addEventListener']; parent: Pick<Window, 'postMessage'>};
}

interface Message {
    answer?: boolean;
    error?: {constraint?: unknown; message: unknown; name: unknown};
    id?: number;
    type?: string;
    value?: unknown;
}

interface Waiting {
    reject: (error: DOMException) => void;
    resolve: (value: unknown) => void;
}

const ANSWER_TIMEOUT = 5000;
const FRAME_CHECK_GAP = 1000;
const MOST_REQUESTS = 32;
const CONNECT_TIMEOUT = 5000;

const ANSWER = 'still-there';
const LEAVING = 'leaving';

const TRANSFERS = new WeakMap<object, Transferable[]>();

export const withTransfer = <Value extends object>(value: Value, transfer: Transferable[]): Value => {
    TRANSFERS.set(value, transfer);
    return value;
};

const transferOf = (value: unknown): Transferable[] => (
    typeof value === 'object' && value !== null ? TRANSFERS.get(value) ?? [] : []
);

const readMessage = (data: unknown): Message | null => {
    if (typeof data !== 'object' || data === null) return null;
    const {answer, error, id, type, value} = data as Message;
    if (typeof id !== 'undefined' && !Number.isSafeInteger(id)) return null;
    if (answer === true) return {answer, error, id, value};
    return typeof type === 'string' ? {id, type, value} : null;
};

const closed = () => new DOMException('The project was closed.', 'AbortError');

const describe = (error: unknown): NonNullable<Message['error']> => {
    if (!(error instanceof Error) && !(error instanceof DOMException)) return {name: 'Error', message: String(error)};
    const {message, name} = error;
    const {constraint} = error as {constraint?: unknown};
    return typeof constraint === 'string' ? {name, message, constraint} : {name, message};
};

const restore = ({constraint, message, name}: NonNullable<Message['error']>): DOMException => {
    const error = new DOMException(String(message), String(name));
    return typeof constraint === 'string' ? Object.assign(error, {constraint}) : error;
};

const pick = (handlers: Handlers, type?: string) => (
    type && Object.hasOwn(handlers, type) ? handlers[type] : undefined
);

const createPeer = (
    port: MessagePort, handlers: Handlers, events: Handlers, onOtherSideGone: () => void
) => {
    const waiting = new Map<number, Waiting>();
    let isOpen = true;
    let lastId = 0;
    let running = 0;

    const post = (message: Message, transfer: Transferable[] = []) => {
        if (isOpen) port.postMessage(message, transfer);
    };

    const settle = ({error, id, value}: Message) => {
        const request = waiting.get(id ?? -1);
        waiting.delete(id ?? -1);
        if (error) request?.reject(restore(error));
        else request?.resolve(value);
    };

    const run = async ({id, type, value}: Message) => {
        if (typeof id === 'undefined') {
            pick(events, type)?.(value);
            return;
        }
        const handler = pick(handlers, type);
        if (running >= MOST_REQUESTS) {
            post({answer: true, id, error: {name: 'AbortError', message: 'Too many requests at once.'}});
            return;
        }
        running++;
        try {
            if (!handler) throw new DOMException('Not available', 'NotSupportedError');
            const result = await handler(value);
            post({answer: true, id, value: result}, transferOf(result));
        } catch (error) {
            post({answer: true, id, error: describe(error)});
        } finally {
            running--;
        }
    };

    port.onmessage = ({data}: MessageEvent<unknown>) => {
        const message = isOpen && readMessage(data);
        if (!message) return;
        if (message.answer) settle(message);
        else void run(message);
    };

    port.addEventListener('close', () => {
        if (isOpen) onOtherSideGone();
    });

    return {
        send: (type: string, value?: unknown, transfer?: Transferable[]) => {
            post({type, value}, transfer);
        },
        request: (type: string, value?: unknown, transfer?: Transferable[]) => new Promise<unknown>(
            (resolve, reject) => {
                if (!isOpen) {
                    reject(closed());
                    return;
                }
                const id = ++lastId;
                waiting.set(id, {resolve, reject});
                post({id, type, value}, transfer);
            }
        ),
        close: () => {
            isOpen = false;
            port.close();
            for (const {reject} of waiting.values()) reject(closed());
            waiting.clear();
        }
    };
};

export const createFrameHost = ({
    events = {}, frame, handlers = {}, name, onConnect, onDisconnect, page = window
}: FrameHostOptions): FrameHost => {
    let peer: ReturnType<typeof createPeer> | null = null;
    let linked: LinkedFrame | null = null;
    let source: MessageEventSource | null = null;
    let timer: ReturnType<typeof setInterval> | undefined;
    let isDisposed = false;

    const disconnect = () => {
        if (!peer) return;
        clearInterval(timer);
        linked?.removeEventListener('load', checkAnswer);
        linked = null;
        peer.send('closed');
        peer.close();
        peer = null;
        source = null;
        onDisconnect?.();
    };

    const isConnected = () => {
        if (peer && frame()?.contentWindow !== source) disconnect();
        return peer !== null;
    };

    const checkAnswer = () => {
        const asked = peer;
        if (!asked) return;
        const giveUp = setTimeout(() => {
            if (peer === asked) disconnect();
        }, ANSWER_TIMEOUT);
        asked.request(ANSWER).catch(() => undefined)
            .finally(() => {
                clearTimeout(giveUp);
            });
    };

    const onMessage = (event: MessageEvent<{type?: unknown} | null>) => {
        const [port] = event.ports;
        const current = frame();
        if (!port || event.data?.type !== name || !event.source || event.source !== current?.contentWindow) return;
        disconnect();
        if (isDisposed) return;
        linked = current;
        linked.addEventListener('load', checkAnswer);
        ({source} = event);
        peer = createPeer(port, handlers, {...events, [LEAVING]: disconnect}, disconnect);
        timer = setInterval(isConnected, FRAME_CHECK_GAP);
        peer.send('ready');
        onConnect?.();
    };
    page.addEventListener('message', onMessage as EventListener);

    return {
        isConnected,
        send: (type, value, transfer) => {
            peer?.send(type, value, transfer);
        },
        request: (type, value, transfer) => (
            peer ? peer.request(type, value, transfer) : Promise.reject(closed())
        ),
        dispose: () => {
            isDisposed = true;
            page.removeEventListener('message', onMessage as EventListener);
            disconnect();
        }
    };
};

export const createFrameGuest = (
    {events = {}, handlers = {}, name, onDisconnect, page = window}: FrameGuestOptions
): FrameGuest => {
    let connection: Promise<ReturnType<typeof createPeer>> | null = null;
    page.addEventListener?.('pagehide', () => {
        connection?.then(peer => {
            peer.send(LEAVING);
        }, () => undefined);
    });

    const open = () => {
        connection ??= new Promise((resolve, reject) => {
            const {port1, port2} = new MessageChannel();
            const giveUp = () => {
                clearTimeout(timer);
                connection = null;
                peer.close();
                reject(new DOMException('The page outside did not answer.', 'NotAllowedError'));
                onDisconnect?.();
            };
            const peer = createPeer(port1, {...handlers, [ANSWER]: () => true}, {
                ...events,
                closed: giveUp,
                ready: () => {
                    clearTimeout(timer);
                    resolve(peer);
                }
            }, giveUp);
            const timer = setTimeout(giveUp, CONNECT_TIMEOUT);
            page.parent.postMessage({type: name}, '*', [port2]);
        });
        return connection;
    };

    return {
        connect: () => {
            open().catch(() => undefined);
        },
        send: (type, value, transfer) => {
            open().then(peer => {
                peer.send(type, value, transfer);
            }, () => undefined);
        },
        request: async (type, value, transfer) => {
            const peer = await open();
            return peer.request(type, value, transfer);
        }
    };
};
