import type {DeviceKind} from './protocol';

export type AskForDevice = (kind: DeviceKind) => Promise<boolean>;

export interface Asker {
    ask: AskForDevice;
    forget: () => void;
    isAllowed: (kind: DeviceKind) => boolean;
    reset: () => void;
}

export interface AskerOptions {
    isUserActive?: () => boolean;
    now?: () => number;
}

const QUIET_AFTER_REFUSAL = 10000;
const MOST_REFUSALS = 2;

const isSomeoneActive = () => (navigator as Partial<Navigator>).userActivation?.isActive ?? true;

export const createAsker = (
    question: AskForDevice, {isUserActive = isSomeoneActive, now = () => Date.now()}: AskerOptions = {}
): Asker => {
    let allowed = new Set<DeviceKind>();
    let asking = new Map<DeviceKind, Promise<boolean>>();
    const refusals = new Map<DeviceKind, {count: number; at: number}>();

    const mayAsk = (kind: DeviceKind) => {
        const refusal = refusals.get(kind);
        if (!refusal) return true;
        return refusal.count < MOST_REFUSALS && now() - refusal.at >= QUIET_AFTER_REFUSAL && isUserActive();
    };

    const open = async (kind: DeviceKind) => {
        const answersFor = allowed;
        const isAllowed = await question(kind).catch(() => false);
        if (!isAllowed) refusals.set(kind, {count: (refusals.get(kind)?.count ?? 0) + 1, at: now()});
        if (allowed !== answersFor) return false;
        if (isAllowed) allowed.add(kind);
        return isAllowed;
    };

    const forget = () => {
        allowed = new Set();
        asking = new Map();
    };

    return {
        ask: kind => {
            if (allowed.has(kind)) return Promise.resolve(true);
            const current = asking.get(kind);
            if (current) return current;
            if (!mayAsk(kind)) return Promise.resolve(false);
            const waiting = asking;
            const answer = open(kind).finally(() => waiting.delete(kind));
            asking.set(kind, answer);
            return answer;
        },
        forget,
        isAllowed: kind => allowed.has(kind),
        reset: () => {
            forget();
            refusals.clear();
        }
    };
};
