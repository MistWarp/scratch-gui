import {PASS_PATH, REFUSAL_HEADER} from './protocol';

type Trouble = 'busy' | 'spent' | 'unavailable';

interface IssuedPass {
    pass: string;
    expires: number;
    trouble: 'busy' | 'spent' | null;
}

interface PassSource {
    current: () => string | null;
    ready: () => Promise<string>;
    isStarted: () => boolean;
    check: () => void;
    report: (refusal: string | null) => void;
}

interface PassOptions {
    relay: string;
    project: string;
    fetch: typeof fetch;
    now: () => number;
    onFirstPass: (pass: string) => void;
    onTrouble: (trouble: Trouble) => void;
}

const RENEW_BEFORE_MS = 10 * 60 * 1000;
const RETRY_AFTER_MS = 5000;
const CHECK_EVERY_MS = 60 * 1000;

const troubleFor = (refusal: string | null): Trouble | null => {
    if (refusal === 'spent' || refusal === 'busy') return refusal;
    return refusal === 'off' ? 'unavailable' : null;
};

const createPassSource = ({relay, project, fetch: request, now, onFirstPass, onTrouble}: PassOptions): PassSource => {
    let held: IssuedPass | null = null;
    let pending: Promise<string> | null = null;
    let failedAt = -Infinity;
    let checkedAt = -Infinity;
    let started = false;

    const report = (refusal: string | null) => {
        const trouble = troubleFor(refusal);
        if (trouble) onTrouble(trouble);
        if (refusal === 'pass') held = null;
    };

    const ask = async (extra = ''): Promise<IssuedPass> => {
        const query = `project=${encodeURIComponent(project)}${held ? `&pass=${held.pass}` : ''}${extra}`;
        const response = await request(`${relay}${PASS_PATH}?${query}`, {
            credentials: 'omit',
            referrerPolicy: 'no-referrer'
        }).catch((error: unknown) => {
            onTrouble('unavailable');
            throw error;
        });
        if (!response.ok) {
            report(response.headers.get(REFUSAL_HEADER));
            throw new TypeError('This project cannot reach the internet right now.');
        }
        return response.json() as Promise<IssuedPass>;
    };

    const keep = (issued: IssuedPass): string => {
        held = issued;
        if (!started) onFirstPass(issued.pass);
        started = true;
        return issued.pass;
    };

    const renew = (): Promise<string> => {
        if (pending) return pending;
        if (now() - failedAt < RETRY_AFTER_MS) {
            return Promise.reject(new TypeError('This project cannot reach the internet right now.'));
        }
        pending = ask()
            .then(keep)
            .catch((error: unknown) => {
                failedAt = now();
                throw error;
            })
            .finally(() => {
                pending = null;
            });
        return pending;
    };

    const isUsable = () => held !== null && held.expires > now();

    const current = () => {
        if (!held || !isUsable()) {
            if (started) renew().catch(() => null);
            return null;
        }
        if (held.expires - now() < RENEW_BEFORE_MS) renew().catch(() => null);
        return held.pass;
    };

    return {
        current,
        isStarted: () => started,
        ready: () => {
            const pass = current();
            return pass ? Promise.resolve(pass) : renew();
        },
        check: () => {
            if (!isUsable()) {
                renew().catch(() => null);
                return;
            }
            if (now() - checkedAt < CHECK_EVERY_MS) return;
            checkedAt = now();
            ask('&check').then(({trouble}) => {
                if (trouble) onTrouble(trouble);
            }, () => null);
        },
        report
    };
};

export {createPassSource};
export type {PassSource, Trouble};
