type Answer = () => unknown;

interface Prompt {
    key?: string;
    type: string;
    data: unknown;
    needsReading?: boolean;
    onDeny?: Answer;
    onBlock: Answer;
    [answer: `on${string}`]: Answer | undefined;
}

interface PromptQueue {
    open: (prompt: Prompt) => void;
    clear: () => void;
}

const LIMIT = 20;
const SETTLE_TIME = 600;

const createPromptQueue = (
    show: (prompt: Prompt | null) => void, now: () => number = () => Date.now()
): PromptQueue => {
    let waiting: Prompt[][] = [];
    let readableAt = 0;

    const present = () => {
        const group = waiting[0];
        const head = group?.[0];
        if (!group || !head) {
            show(null);
            return;
        }
        if (head.needsReading) readableAt = now() + SETTLE_TIME;
        const names = Object.keys(head).filter((name): name is `on${string}` => name.startsWith('on'));
        const answers = names.map(name => [name, () => {
            if (waiting[0] !== group || now() < readableAt) return;
            const answered = name === 'onBlock' ? waiting.flat() : group;
            waiting = name === 'onBlock' ? [] : waiting.slice(1);
            readableAt = now() + SETTLE_TIME;
            present();
            for (const prompt of answered) prompt[name]?.();
        }]);
        show({...head, ...Object.fromEntries(answers)} as Prompt);
    };

    return {
        open: prompt => {
            const same = prompt.key && waiting.find(group => group[0]?.key === prompt.key);
            if (same) {
                same.push(prompt);
                return;
            }
            if (waiting.length >= LIMIT) {
                prompt.onDeny?.();
                return;
            }
            waiting.push([prompt]);
            if (waiting.length === 1) {
                readableAt = Math.min(readableAt, now());
                present();
            }
        },
        clear: () => {
            waiting = [];
            show(null);
        }
    };
};

export {SETTLE_TIME, createPromptQueue};
export type {Prompt, PromptQueue};
