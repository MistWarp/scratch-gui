import {SHELL_PARAM, SHELL_QUESTION} from './protocol';

interface FramedPage {
    location: Pick<Location, 'search'>;
    parent: Pick<Window, 'postMessage'>;
}

interface ShellAnswer {
    ok: boolean;
    text: string;
}

const isFramed = (page?: FramedPage): boolean => page !== undefined && !Object.is(page.parent, page);

const shellAround = (page: FramedPage): FramedPage['parent'] | null => (
    isFramed(page) && new URLSearchParams(page.location.search).has(SHELL_PARAM) ? page.parent : null
);

const fetchThroughShell = (shell: FramedPage['parent']): typeof fetch => (_address, init) => (
    new Promise((resolve, reject) => {
        const {port1: answers, port2: reply} = new MessageChannel();
        const stop = (): void => {
            answers.close();
            reject(new Error('The page around the player did not answer'));
        };
        answers.onmessage = ({data}: MessageEvent<ShellAnswer>) => {
            init?.signal?.removeEventListener('abort', stop);
            answers.close();
            resolve(new Response(data.text, {status: data.ok ? 200 : 502}));
        };
        init?.signal?.addEventListener('abort', stop);
        shell.postMessage({type: SHELL_QUESTION}, '*', [reply]);
    })
);

const fetchFor = (page?: FramedPage): typeof fetch => {
    const shell = page && shellAround(page);
    return shell ? fetchThroughShell(shell) : fetch;
};

export {fetchFor, isFramed};
export type {FramedPage};
