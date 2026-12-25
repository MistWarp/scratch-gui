export {
    createMatcher,
    foldText,
    scoreText,
    searchable,
    type MatchOptions,
    type SearchableText,
    type TextMatcher,
    type TextRange
} from './text-match';
export {createShapeReader, type BlockDefinitions, type BlockShape, type BlockShapeWords} from './block-shapes';
export {createBlockTextReader, type BlockTextReader, type ProjectBlock, type ProjectBlocks} from './block-text';
export {
    createProjectIndex,
    type BlockPlace,
    type ProjectEntry,
    type ProjectEntryKind,
    type ProjectHit,
    type ProjectHits,
    type ProjectIndex,
    type SearchTarget
} from './project-index';
export {calculate} from './calculator';
export {readRecents, recentBoost, rememberRecent, type RecentChoice} from './recents';
export {
    deleteBlocksDroppedOn,
    onFindBlockClick,
    onWorkspacePickClick,
    type ClickedBlock,
    type DropWorkspace,
    type PointerPosition,
    type SearchGestureLibrary
} from './workspace-gestures';
