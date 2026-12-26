import {installElements} from './elements';
import {installImports} from './imports';
import {type PageWindow, installNetwork} from './network';
import {type PassSource, type Trouble, createPassSource} from './pass';
import {readConfig} from './policy';

const CONFIG_ATTRIBUTE = 'data-player-relay';
const KEEP_FRESH_MS = 5 * 60 * 1000;

let source: PassSource | null = null;
const reported = new Set<Trouble>();
const listeners = new Set<(trouble: Trouble) => void>();

const reportTrouble = (trouble: Trouble): void => {
    if (reported.has(trouble)) return;
    reported.add(trouble);
    listeners.forEach(listener => {
        listener(trouble);
    });
};

const onRelayTrouble = (listener: (trouble: Trouble) => void): (() => void) => {
    listeners.add(listener);
    reported.forEach(listener);
    return () => {
        listeners.delete(listener);
    };
};

const installPlayerRelay = (page: PageWindow, project: string): boolean => {
    const config = readConfig(page.document.documentElement.getAttribute(CONFIG_ATTRIBUTE));
    if (!config || source) return false;
    const pass = createPassSource({
        relay: config.url,
        project: /^[A-Za-z0-9]{1,64}$/.test(project) ? project : 'none',
        fetch: page.fetch.bind(page),
        now: () => Date.now(),
        onFirstPass: issued => {
            installImports(page.document, config.url, issued);
        },
        onTrouble: reportTrouble
    });
    source = pass;
    installNetwork({page, config, pass});
    installElements({page, config, pass});
    const keepFresh = () => {
        if (page.document.visibilityState === 'visible' && pass.isStarted()) pass.ready().catch(() => null);
    };
    page.setInterval(keepFresh, KEEP_FRESH_MS);
    page.document.addEventListener('visibilitychange', keepFresh);
    return true;
};

const whenRelayReady = async (): Promise<void> => {
    if (source) await source.ready().catch(() => null);
};

const isRelayed = (): boolean => source !== null;

export {CONFIG_ATTRIBUTE, installPlayerRelay, isRelayed, onRelayTrouble, whenRelayReady};
export type {Trouble};
