export type Json = boolean | number | string | null | Json[] | {[key: string]: Json};
export type JsonRecord = Record<string, Json>;

export const RECORD_KINDS = ['blocks', 'variables', 'comments', 'frames', 'costumes', 'sounds'] as const;
export type RecordKind = typeof RECORD_KINDS[number];

export interface TargetSnapshot {
    isStage: boolean;
    props: JsonRecord;
    blocks: Record<string, JsonRecord>;
    variables: Record<string, JsonRecord>;
    comments: Record<string, JsonRecord>;
    frames: Record<string, JsonRecord>;
    costumes: Record<string, JsonRecord>;
    sounds: Record<string, JsonRecord>;
}

export interface ProjectSnapshot {
    targets: Record<string, TargetSnapshot>;
    extensions: Record<string, JsonRecord>;
    layout: JsonRecord;
}

export interface TargetEdit {
    k: 'target';
    t: string;
    v: TargetSnapshot | null;
}

export interface PropsEdit {
    k: 'props';
    t: string;
    p: JsonRecord;
}

export interface PutEdit {
    k: RecordKind;
    t: string;
    i: string;
    v: JsonRecord | null;
}

export interface PatchEdit {
    k: RecordKind;
    t: string;
    i: string;
    p?: JsonRecord;
    d?: string[];
    inputs?: JsonRecord;
    fields?: JsonRecord;
}

export interface ExtensionEdit {
    k: 'extension';
    i: string;
    v: JsonRecord | null;
}

export interface LayoutEdit {
    k: 'layout';
    p: JsonRecord;
}

export type Edit = ExtensionEdit | LayoutEdit | PatchEdit | PropsEdit | PutEdit | TargetEdit;

export type TargetState = Record<RecordKind, Map<string, JsonRecord>> & {
    isStage: boolean;
    props: JsonRecord;
};

export interface ProjectState {
    targets: Map<string, TargetState>;
    extensions: Map<string, JsonRecord>;
    layout: JsonRecord;
    hash: [number, number];
}

export type TouchedTarget = Record<RecordKind, Set<string>> & {
    whole: boolean;
    props: Set<string>;
};

export interface Touched {
    targets: Map<string, TouchedTarget>;
    extensions: Set<string>;
    layout: boolean;
}

export interface Change {
    undo: (() => void)[];
    touched: Touched;
}
