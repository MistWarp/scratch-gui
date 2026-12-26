const NEEDS_ISOLATION = 'mw:needs-isolation';

const LOCKED_SANDBOX = 'allow-scripts allow-forms allow-modals allow-pointer-lock allow-downloads ' +
    'allow-popups allow-popups-to-escape-sandbox';

interface FrameOrigins {
    account: string;
    player: string;
    current: string;
}

const playerPath = ({account, player, current}: FrameOrigins, isolated: boolean): string => (
    !isolated && player !== account && current === account ? `${player}/embed` : '/embed.html'
);

const playerSandbox = (src: string, player: string): string => (
    src.startsWith(`${player}/`) ? `${LOCKED_SANDBOX} allow-same-origin` : LOCKED_SANDBOX
);

const isIsolationRequest = (
    event: MessageEvent<{type?: unknown} | null>, frame: HTMLIFrameElement | null
): boolean => frame !== null && event.source === frame.contentWindow && event.data?.type === NEEDS_ISOLATION;

interface ExtensionGate {
    canLoadExtensionFromProject: (url: string) => Promise<boolean>;
    getSandboxMode: (url: string) => Promise<string>;
}

const extensionFreeGate = (requestIsolation: () => void): ExtensionGate => {
    let requested = false;
    const request = () => {
        if (requested) return;
        requested = true;
        requestIsolation();
    };
    return {
        canLoadExtensionFromProject: () => {
            request();
            return Promise.resolve(false);
        },
        getSandboxMode: () => {
            request();
            return Promise.reject(new Error('Extensions need the isolated player.'));
        }
    };
};

export {NEEDS_ISOLATION, extensionFreeGate, isIsolationRequest, playerPath, playerSandbox};
export type {ExtensionGate, FrameOrigins};
export {decodeSeed, encodeSeed, seedSize} from './seed';
