import {local} from '../storage';

const STORAGE_KEY = 'mw:spotlight-recents';
const MAX_RECENTS = 12;
const BOOST_STEP = 30;

export interface RecentChoice {
    readonly kind: string;
    readonly key: string;
}

const isRecentChoice = (value: unknown): value is RecentChoice => (
    typeof value === 'object' && value !== null &&
    'kind' in value && typeof value.kind === 'string' && value.kind !== '' &&
    'key' in value && typeof value.key === 'string' && value.key !== ''
);

export const readRecents = (): RecentChoice[] => {
    const stored: unknown = local.readJSON(STORAGE_KEY, null);
    return Array.isArray(stored) ? stored.filter(isRecentChoice) : [];
};

export const rememberRecent = (choice: RecentChoice): void => {
    const others = readRecents().filter(({kind, key}) => kind !== choice.kind || key !== choice.key);
    local.writeJSON(STORAGE_KEY, [choice, ...others].slice(0, MAX_RECENTS));
};

export const recentBoost = (recents: readonly RecentChoice[], choice: RecentChoice): number => {
    const rank = recents.findIndex(({kind, key}) => kind === choice.kind && key === choice.key);
    return rank === -1 ? 0 : (MAX_RECENTS - rank) * BOOST_STEP;
};
