interface LiveTarget {
    blocks: {getBlock: (id: string) => {opcode: string; topLevel?: boolean} | null | undefined};
    id: string;
    sprite?: unknown;
}

interface LiveThread {
    isKilled?: boolean;
    stackClick?: boolean;
    target: LiveTarget | null;
    topBlock: string;
    updateMonitor?: boolean;
}

interface LiveRuntime {
    _pushThread: (id: string, target: LiveTarget) => unknown;
    getIsHat: (opcode: string) => boolean;
    targets: LiveTarget[];
    threads: LiveThread[];
}

const runningScripts = (runtime: LiveRuntime, edited: readonly LiveTarget[]): LiveThread[] => {
    const sprites = new Set(edited.map(target => target.sprite));
    return runtime.threads.filter(thread => !thread.isKilled && !thread.stackClick && !thread.updateMonitor &&
        thread.target !== null && sprites.has(thread.target.sprite));
};

const restartStopped = (runtime: LiveRuntime, threads: readonly LiveThread[]): number => {
    let restarted = 0;
    for (const {isKilled, target, topBlock} of threads) {
        if (!isKilled || !target || !runtime.targets.includes(target)) continue;
        const hat = target.blocks.getBlock(topBlock);
        if (!hat?.topLevel || !runtime.getIsHat(hat.opcode)) continue;
        runtime._pushThread(topBlock, target);
        restarted++;
    }
    return restarted;
};

export {restartStopped, runningScripts, type LiveRuntime, type LiveTarget, type LiveThread};
