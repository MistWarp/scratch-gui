import type {Store} from '../storage';

export interface SignedIn {
    readonly username: string;
    readonly token: string;
    readonly owner: string;
}

export interface PendingSignIn {
    readonly userCode: string;
    readonly verificationUri: string;
    readonly finished: Promise<SignedIn>;
    readonly cancel: () => void;
}

export interface DeviceSignInOptions {
    readonly host: string;
    readonly clientId: string;
    readonly storageKey: string;
    readonly store: Store;
    readonly fetch?: (url: string, init?: RequestInit) => Promise<Response>;
    readonly wait?: (milliseconds: number) => Promise<void>;
}

export interface DeviceSignIn {
    readonly current: () => SignedIn | null;
    readonly start: (request: {deviceName: string; owner: string}) => Promise<PendingSignIn>;
    readonly keepFor: (owner: string) => Promise<void>;
    readonly forget: () => void;
    readonly signOut: () => Promise<void>;
    readonly subscribe: (listener: () => void) => () => void;
}

export type DeviceSignInFailure = 'cancelled' | 'denied' | 'expired' | 'unavailable' | 'unsaved';

export class DeviceSignInError extends Error {
    readonly code: DeviceSignInFailure;

    constructor (code: DeviceSignInFailure, message: string) {
        super(message);
        this.name = 'DeviceSignInError';
        this.code = code;
    }
}

const GRANT_TYPE = 'urn:ietf:params:oauth:grant-type:device_code';
const SLOWER_BY_SECONDS = 5;

const isRecord = (value: unknown): value is Record<string, unknown> =>
    typeof value === 'object' && value !== null;

const isSignedIn = (value: unknown): value is SignedIn | null =>
    isRecord(value) &&
    typeof value.username === 'string' && value.username !== '' &&
    typeof value.token === 'string' && value.token !== '' &&
    typeof value.owner === 'string';

const unavailable = () =>
    new DeviceSignInError('unavailable', 'Rotur Git could not be reached. Try again in a moment.');

const cancelled = () => new DeviceSignInError('cancelled', 'The sign-in was cancelled.');

const answerOf = async (response: Response): Promise<Record<string, unknown>> => {
    const answer: unknown = await response.json().catch(() => null);
    return isRecord(answer) ? answer : {};
};

const form = (fields: Record<string, string>): RequestInit => ({
    method: 'POST',
    body: new URLSearchParams(fields),
    credentials: 'omit'
});

export const createDeviceSignIn = ({
    host,
    clientId,
    storageKey,
    store,
    fetch = (url, init) => globalThis.fetch(url, init),
    wait = milliseconds => new Promise(resolve => {
        setTimeout(resolve, milliseconds);
    })
}: DeviceSignInOptions): DeviceSignIn => {
    const listeners = new Set<() => void>();
    let pending: {controller: AbortController; owner: string} | null = null;
    const changed = () => {
        for (const listener of listeners) listener();
    };

    const current = () => store.readJSON<SignedIn | null>(storageKey, null, isSignedIn);

    const forget = () => {
        store.remove(storageKey);
        changed();
    };

    const endToken = async (token: string) => {
        await fetch(`${host}/api/v1/token`, {
            method: 'DELETE',
            headers: {Authorization: `token ${token}`},
            credentials: 'omit'
        }).catch(() => null);
    };

    const cancelPending = () => {
        pending?.controller.abort();
        pending = null;
    };

    const signOut = async () => {
        cancelPending();
        const signedIn = current();
        forget();
        if (signedIn) await endToken(signedIn.token);
    };

    const save = (signedIn: SignedIn) => {
        const saved = store.writeJSON(storageKey, signedIn);
        if (saved) changed();
        return saved;
    };

    const keepFor = async (owner: string) => {
        if (pending?.owner === '') pending.owner = owner;
        if (pending && pending.owner !== owner) cancelPending();
        const signedIn = current();
        if (!signedIn || signedIn.owner === owner) return;
        if (signedIn.owner === '' && signedIn.username.toLowerCase() === owner) {
            save({...signedIn, owner});
            return;
        }
        forget();
        await endToken(signedIn.token);
    };

    const usernameOf = async (token: string) => {
        const response = await fetch(`${host}/api/v1/user`, {
            headers: {Authorization: `token ${token}`},
            credentials: 'omit'
        }).catch(() => null);
        const username = response?.ok ? (await answerOf(response)).login : null;
        if (typeof username === 'string' && username !== '') return username;
        await endToken(token);
        throw unavailable();
    };

    const start = async (
        {deviceName, owner}: {deviceName: string; owner: string}
    ): Promise<PendingSignIn> => {
        cancelPending();
        const controller = new AbortController();
        const request = {controller, owner};
        pending = request;
        const stopped = () => controller.signal.aborted;
        const response = await fetch(
            `${host}/login/device/code`,
            form({client_id: clientId, device_name: deviceName})
        ).catch(() => null);
        if (stopped()) throw cancelled();
        const codes = response?.ok ? await answerOf(response) : {};
        const {
            device_code: deviceCode,
            user_code: userCode,
            verification_uri: verificationUri,
            expires_in: lifetime,
            interval
        } = codes;
        if (typeof deviceCode !== 'string' || typeof userCode !== 'string' || typeof verificationUri !== 'string' ||
            !verificationUri.startsWith(`${host}/`)) throw unavailable();

        const finish = async (): Promise<SignedIn> => {
            let seconds = typeof interval === 'number' ? interval : SLOWER_BY_SECONDS;
            let left = typeof lifetime === 'number' ? lifetime : 600;
            while (left > 0) {
                await wait(seconds * 1000);
                left -= seconds;
                if (stopped()) throw cancelled();
                const polled = await fetch(
                    `${host}/login/oauth/access_token`,
                    form({client_id: clientId, device_code: deviceCode, grant_type: GRANT_TYPE})
                ).catch(() => null);
                if (polled) {
                    const answer = await answerOf(polled);
                    if (polled.ok && typeof answer.access_token === 'string') {
                        const token = answer.access_token;
                        const username = await usernameOf(token);
                        if (stopped()) {
                            await endToken(token);
                            throw cancelled();
                        }
                        const replaced = current();
                        const signedIn = {username, token, owner: request.owner};
                        if (!save(signedIn)) {
                            await endToken(token);
                            throw new DeviceSignInError(
                                'unsaved',
                                'This browser could not save the connection. Free up some storage and try again.'
                            );
                        }
                        if (replaced) await endToken(replaced.token);
                        return signedIn;
                    }
                    if (answer.error === 'access_denied') {
                        throw new DeviceSignInError('denied', 'You turned the sign-in down on git.rotur.dev.');
                    }
                    if (answer.error === 'expired_token') break;
                    if (answer.error === 'slow_down') seconds += SLOWER_BY_SECONDS;
                }
            }
            throw new DeviceSignInError('expired', 'The code expired. Get a new one and try again.');
        };
        const finished = finish().finally(() => {
            if (pending?.controller === controller) pending = null;
        });
        finished.catch(() => null);
        return {
            userCode,
            verificationUri,
            finished,
            cancel: () => {
                controller.abort();
            }
        };
    };

    globalThis.addEventListener('storage', event => {
        if (event.key === storageKey) changed();
    });

    return {
        current,
        start,
        keepFor,
        forget,
        signOut,
        subscribe: listener => {
            listeners.add(listener);
            return () => {
                listeners.delete(listener);
            };
        }
    };
};
