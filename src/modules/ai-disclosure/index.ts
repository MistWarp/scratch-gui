import {local} from '../storage';

export const AI_LEVELS = ['none', 'assisted', 'generated'] as const;
export type AiLevel = typeof AI_LEVELS[number];

export const AI_USES = ['code', 'art', 'audio', 'writing'] as const;
export type AiUse = typeof AI_USES[number];

export const AI_FILTERS = ['', 'hide-generated', 'hide-ai', 'declared-none'] as const;
export type AiFilter = typeof AI_FILTERS[number];

export interface AiDisclosure {
    level: AiLevel | '';
    uses: AiUse[];
}

export interface DisclosedProject {
    aiDisclosure?: {level?: string; uses?: string[]; setBy?: string} | null;
    aiLevel?: string;
    contributionOnly?: boolean;
    labelsAiAsModerator?: boolean;
    sharedAt?: number;
}

const FILTER_KEY = 'mw:ai-filter';

const isLevel = (value: unknown): value is AiLevel => AI_LEVELS.some(level => level === value);

export const aiLevelOf = (project: DisclosedProject): AiLevel | '' => {
    const level = project.aiDisclosure?.level ?? project.aiLevel;
    return isLevel(level) ? level : '';
};

export const aiUsesOf = (project: DisclosedProject): AiUse[] =>
    AI_USES.filter(use => project.aiDisclosure?.uses?.includes(use));

export const isAiLabelled = (project: DisclosedProject): boolean =>
    ['assisted', 'generated'].includes(aiLevelOf(project));

const setByModerator = (project: DisclosedProject): boolean => project.aiDisclosure?.setBy === 'moderator';

export const canReportAi = (project: DisclosedProject): boolean => !isAiLabelled(project) && !setByModerator(project);

export const aiLabelLocked = (project: DisclosedProject): boolean =>
    setByModerator(project) && !project.labelsAiAsModerator;

export const toggleAiUse = (uses: readonly AiUse[], use: AiUse): AiUse[] =>
    AI_USES.filter(item => (item === use ? !uses.includes(item) : uses.includes(item)));

export const asksBeforeSharing = (project: DisclosedProject): boolean =>
    !project.sharedAt && !project.contributionOnly && !project.labelsAiAsModerator && !aiLevelOf(project);

export const readAiFilter = (): AiFilter => {
    const stored = local.readString(FILTER_KEY);
    return AI_FILTERS.find(filter => filter === stored) ?? '';
};

export const writeAiFilter = (filter: AiFilter): void => {
    if (filter) local.writeString(FILTER_KEY, filter);
    else local.remove(FILTER_KEY);
};

export const passesAiFilter = (project: DisclosedProject, filter: AiFilter): boolean => {
    const level = aiLevelOf(project);
    if (filter === 'hide-generated') return level !== 'generated';
    if (filter === 'hide-ai') return level !== 'generated' && level !== 'assisted';
    if (filter === 'declared-none') return level === 'none';
    return true;
};
