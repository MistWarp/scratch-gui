export type Handlers = Record<string, (value: unknown) => unknown>;

export interface Peer {
    send: (type: string, value?: unknown, transfer?: Transferable[]) => void;
    request: (type: string, value?: unknown, transfer?: Transferable[]) => Promise<unknown>;
}

export interface FrameHost extends Peer {
    dispose: () => void;
}

export interface FrameHostOptions {
    frame: () => Window | null | undefined;
    handlers: Handlers;
    name: string;
    onConnect?: () => void;
    onDisconnect?: () => void;
    page?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
}

export interface FrameGuestOptions {
    handlers?: Handlers;
    name: string;
    page?: {parent: Pick<Window, 'postMessage'>};
}

interface Message {
    answer?: boolean;
    error?: {message: unknown; name: unknown};
    id?: number;
    type?: string;
    value?: unknown;
}

interface Waiting {
    reject: (error: DOMException) => void;
    resolve: (value: unknown) => void;
}

const MOST_REQUESTS = 32;
const CONNECT_TIMEOUT = 5000;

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

const describe = (error: unknown): {message: string; name: string} => (
    error instanceof Error || error instanceof DOMException ? {name: error.name, message: error.message} :
        {name: 'Error', message: String(error)}
);

const createPeer = (port: MessagePort, handlers: Handlers) => {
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
        if (error) request?.reject(new DOMException(String(error.message), String(error.name)));
        else request?.resolve(value);
    };

    const run = async ({id, type, value}: Message) => {
        const handler = type && Object.hasOwn(handlers, type) ? handlers[type] : null;
        if (typeof id === 'undefined') {
            handler?.(value);
            return;
        }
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
    frame, handlers, name, onConnect, onDisconnect, page = window
}: FrameHostOptions): FrameHost => {
    let peer: ReturnType<typeof createPeer> | null = null;

    const disconnect = () => {
        if (!peer) return;
        peer.close();
        peer = null;
        onDisconnect?.();
    };

    const onMessage = (event: MessageEvent<{type?: unknown} | null>) => {
        const [port] = event.ports;
        if (!port || event.data?.type !== name || !event.source || event.source !== frame()) return;
        disconnect();
        peer = createPeer(port, handlers);
        peer.send('ready');
        onConnect?.();
    };
    page.addEventListener('message', onMessage as EventListener);

    return {
        send: (type, value, transfer) => {
            peer?.send(type, value, transfer);
        },
        request: (type, value, transfer) => (
            peer ? peer.request(type, value, transfer) : Promise.reject(closed())
        ),
        dispose: () => {
            page.removeEventListener('message', onMessage as EventListener);
            disconnect();
        }
    };
};

export const createFrameGuest = ({handlers = {}, name, page = window}: FrameGuestOptions): Peer => {
    let connection: Promise<ReturnType<typeof createPeer>> | null = null;

    const connect = () => {
        connection ??= new Promise((resolve, reject) => {
            const {port1, port2} = new MessageChannel();
            const peer = createPeer(port1, {
                ...handlers,
                ready: () => {
                    clearTimeout(timer);
                    resolve(peer);
                }
            });
            const timer = setTimeout(() => {
                connection = null;
                peer.close();
                reject(new DOMException('The page outside did not answer.', 'NotAllowedError'));
            }, CONNECT_TIMEOUT);
            page.parent.postMessage({type: name}, '*', [port2]);
        });
        return connection;
    };

    return {
        send: (type, value, transfer) => {
            connect().then(peer => {
                peer.send(type, value, transfer);
            }, () => undefined);
        },
        request: async (type, value, transfer) => {
            const peer = await connect();
            return peer.request(type, value, transfer);
        }
    };
};
