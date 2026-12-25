declare module 'cloudflare:workers' {
    interface SqlCursor<Row> extends Iterable<Row> {
        toArray(): Row[];
    }

    interface SqlStorage {
        exec<Row>(query: string, ...bindings: (ArrayBuffer | number | string | null)[]): SqlCursor<Row>;
    }

    interface DurableObjectStorage {
        readonly sql: SqlStorage;
        transactionSync<Result>(work: () => Result): Result;
        setAlarm(at: number): Promise<void>;
        deleteAlarm(): Promise<void>;
    }

    export interface RoomSocket extends WebSocket {
        serializeAttachment(value: unknown): void;
        deserializeAttachment(): unknown;
    }

    export interface DurableObjectState {
        readonly storage: DurableObjectStorage;
        acceptWebSocket(socket: RoomSocket): void;
        getWebSockets(): RoomSocket[];
        setWebSocketAutoResponse(pair: WebSocketRequestResponsePair): void;
        waitUntil(work: Promise<unknown>): void;
    }

    export interface WebSocketRequestResponsePair {
        readonly request: string;
        readonly response: string;
    }

    export abstract class DurableObject<Env> {
        protected readonly ctx: DurableObjectState;
        protected readonly env: Env;
        constructor (ctx: DurableObjectState, env: Env);
    }
}
