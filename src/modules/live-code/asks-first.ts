const HARD_TO_UNDO = new Set(['manyBlocks', 'cloud', 'values']);

const asksFirst = (reasons: readonly string[]): boolean => reasons.some(reason => HARD_TO_UNDO.has(reason));

export {asksFirst};
