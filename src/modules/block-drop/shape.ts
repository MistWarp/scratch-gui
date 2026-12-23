import type {BlockShape} from './insertion';

interface ShapedBlock {
    outputConnection: unknown;
    previousConnection: unknown;
}

const shapeOf = (block: ShapedBlock): BlockShape => {
    if (block.outputConnection) return 'reporter';
    return block.previousConnection ? 'statement' : 'hat';
};

export {shapeOf, type ShapedBlock};
