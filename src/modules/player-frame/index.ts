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
    canFetch: (url: string) => Promise<boolean>;
}

const ADDRESS_ASSET = /"FORMAT"\s*:\s*\[\s*"url"/;

const OPENING_BRACE = 0x7b;

const projectText = (project: unknown): string => {
    if (typeof project === 'string') return project;
    if (ArrayBuffer.isView(project)) {
        const bytes = new Uint8Array(project.buffer, project.byteOffset, project.byteLength);
        return bytes[0] === OPENING_BRACE ? new TextDecoder().decode(bytes) : '';
    }
    if (project instanceof ArrayBuffer) return projectText(new Uint8Array(project));
    return typeof project === 'object' && project ? JSON.stringify(project) : '';
};

const loadsAssetsByAddress = (project: unknown): boolean => {
    const text = projectText(project);
    return text.includes('"assets_set"') && ADDRESS_ASSET.test(text);
};

const isRefusedOutsideRequest = (
    {blockedURI, effectiveDirective}: Pick<SecurityPolicyViolationEvent, 'blockedURI' | 'effectiveDirective'>,
    origin: string
): boolean => effectiveDirective === 'connect-src' && /^(?:https?|wss?):\/\//.test(blockedURI) &&
    new URL(blockedURI).origin !== origin;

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
        },
        canFetch: () => {
            request();
            return Promise.resolve(false);
        }
    };
};

export {
    LOCKED_SANDBOX, NEEDS_ISOLATION, extensionFreeGate, isIsolationRequest, isRefusedOutsideRequest,
    loadsAssetsByAddress, playerPath, playerSandbox
};
export type {ExtensionGate, FrameOrigins};
export {privateFileAddress, withoutViewKey} from './addresses';
export type {PlayedProject} from './addresses';
export {decodeSeed, encodeSeed, seedSize} from './seed';
