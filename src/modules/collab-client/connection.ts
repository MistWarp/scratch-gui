import {createFrameDecoder, encodeFrames, NO_MESSAGE, type ClientMessage, type ServerMessage} from '../collab-protocol';

const HEARTBEAT_MS = 10 * 1000;
const PONG_TIMEOUT_MS = 10 * 1000;
const SLOWEST_BYTES_PER_MS = 30;
const OPEN_TIMEOUT_MS = 15 * 1000;
const RETRY_BASE_MS = 500;
const RETRY_MAX_MS = 10 * 1000;

export interface ConnectionHandlers {
    onOpen: () => void;
    onMessage: (message: ServerMessage) => void;
    onDown: (info: {attempt: number; delayMs: number}) => void;
}

export class Connection {
    private socket: WebSocket | null = null;
    private outgoing: Promise<void> = Promise.resolve();
    private retryTimer: ReturnType<typeof setTimeout> | null = null;
    private heartbeat: ReturnType<typeof setInterval> | null = null;
    private openTimer: ReturnType<typeof setTimeout> | null = null;
    private pingSentAt: number | null = null;
    private attempt = 0;
    private unanswered = 0;
    private closed = false;
    private readonly wake = (): void => {
        if (this.retryTimer === null) this.beat();
        else this.open();
    };

    constructor (private readonly url: string, private readonly handlers: ConnectionHandlers) {}

    start (): void {
        window.addEventListener('online', this.wake);
        document.addEventListener('visibilitychange', this.wake);
        this.open();
    }

    get isOpen (): boolean {
        return this.socket?.readyState === WebSocket.OPEN;
    }

    settled (): void {
        this.attempt = 0;
    }

    send (message: ClientMessage): Promise<void> {
        const {socket} = this;
        if (!socket) return Promise.resolve();
        this.outgoing = this.outgoing.then(async () => {
            const frames = await encodeFrames(message);
            if (this.socket !== socket || socket.readyState !== WebSocket.OPEN) return;
            for (const frame of frames) {
                this.unanswered += typeof frame === 'string' ? frame.length : frame.byteLength;
                socket.send(frame);
            }
        }).catch(() => {
            this.drop(socket);
        });
        return this.outgoing;
    }

    retry (): void {
        if (this.socket) this.drop(this.socket);
    }

    close (): void {
        this.closed = true;
        window.removeEventListener('online', this.wake);
        document.removeEventListener('visibilitychange', this.wake);
        this.clearTimers();
        const {socket} = this;
        this.socket = null;
        socket?.close(1000);
    }

    async closeAfterSending (message: ClientMessage): Promise<void> {
        await Promise.race([this.send(message), new Promise(resolve => {
            setTimeout(resolve, this.patience());
        })]);
        this.close();
    }

    private clearTimers (): void {
        if (this.retryTimer !== null) clearTimeout(this.retryTimer);
        if (this.heartbeat !== null) clearInterval(this.heartbeat);
        if (this.openTimer !== null) clearTimeout(this.openTimer);
        this.retryTimer = null;
        this.heartbeat = null;
        this.openTimer = null;
        this.pingSentAt = null;
        this.unanswered = 0;
    }

    private patience (): number {
        return PONG_TIMEOUT_MS + (this.unanswered / SLOWEST_BYTES_PER_MS);
    }

    private open (): void {
        this.clearTimers();
        if (this.closed) return;
        const socket = new WebSocket(this.url);
        socket.binaryType = 'arraybuffer';
        this.socket = socket;
        this.outgoing = Promise.resolve();
        const decoder = createFrameDecoder();
        let incoming: Promise<void> = Promise.resolve();
        this.openTimer = setTimeout(() => {
            this.drop(socket);
        }, OPEN_TIMEOUT_MS);
        socket.onopen = () => {
            if (this.socket !== socket) return;
            if (this.openTimer !== null) clearTimeout(this.openTimer);
            this.openTimer = null;
            this.heartbeat = setInterval(() => {
                this.beat();
            }, HEARTBEAT_MS);
            this.handlers.onOpen();
        };
        socket.onmessage = event => {
            if (this.socket !== socket) return;
            this.pingSentAt = null;
            if (event.data === 'pong') {
                this.unanswered = 0;
                return;
            }
            const frame = event.data as ArrayBuffer | string;
            incoming = incoming.then(async () => {
                const message = await decoder.push(frame);
                if (message !== NO_MESSAGE && this.socket === socket) {
                    this.handlers.onMessage(message as ServerMessage);
                }
            }).catch((error: unknown) => {
                console.error('A live session message could not be handled', error);
                this.drop(socket);
            });
        };
        socket.onclose = () => {
            void incoming.then(() => {
                this.drop(socket);
            });
        };
        socket.onerror = () => {
            this.drop(socket);
        };
    }

    private beat (): void {
        const {socket} = this;
        if (socket?.readyState !== WebSocket.OPEN) return;
        const now = Date.now();
        if (this.pingSentAt === null) {
            this.pingSentAt = now;
            socket.send('ping');
        } else if (now - this.pingSentAt >= this.patience()) {
            this.drop(socket);
        }
    }

    private drop (socket: WebSocket): void {
        if (this.closed || this.socket !== socket) return;
        this.clearTimers();
        this.socket = null;
        socket.onclose = null;
        socket.close();
        const attempt = ++this.attempt;
        const delayMs = Math.min(RETRY_MAX_MS, RETRY_BASE_MS * (2 ** (attempt - 1))) * (0.7 + (Math.random() * 0.6));
        this.retryTimer = setTimeout(() => {
            this.open();
        }, delayMs);
        this.handlers.onDown({attempt, delayMs});
    }
}
