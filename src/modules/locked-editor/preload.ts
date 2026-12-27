import {LOCKED_SANDBOX} from '../player-frame';
import {local} from '../storage';
import {READY} from './protocol';
import {lockedEditorAddress, nameWithSettings, readSharedSettings} from './seed';

export const FRAME_FEATURES = 'autoplay; clipboard-write; fullscreen; gamepad';
export const isolateProjects = (): boolean => true;

const preload = Symbol.for('mw:editor-preload');

let cached: Blob | null = null;
let language = '';
let preparing: Promise<void> | null = null;

export const prepareEditorCache = (locale = 'en'): void => {
    if (locale === language || window.parent !== window || window.origin === 'null' ||
        typeof HTMLScriptElement.supports !== 'function' || !HTMLScriptElement.supports('importmap') ||
        typeof Worker === 'undefined') return;
    const path = document.head.querySelector<HTMLMetaElement>('meta[name="mw-editor-cache"]')?.content;
    if (!path) return;
    const url = new URL(path, location.href);
    if (url.origin !== location.origin || !/\/assets\/editor-cache-[a-f0-9]{20}\.js$/.test(url.pathname)) return;
    language = locale;
    preparing = new Promise<void>(resolve => {
        const worker = new Worker(url);
        const timeout = window.setTimeout(() => {
            finish();
        }, 30000);
        const finish = (file?: unknown) => {
            clearTimeout(timeout);
            if (locale === language && file instanceof Blob && file.type === 'text/html') cached = file;
            worker.terminate();
            resolve();
        };
        worker.onmessage = (event: MessageEvent<unknown>) => {
            finish(event.data);
        };
        worker.onerror = () => {
            finish();
        };
        worker.postMessage(locale.toLowerCase());
    }).catch(() => undefined);
};

export const editorSource = (address: string): string => {
    if (!cached) return address;
    const url = new URL(address, location.href);
    const query = lockedEditorAddress({pathname: '', search: url.search});
    return URL.createObjectURL(cached) + (query ? `#${query}` : '');
};

export const forgetEditorSource = (url: string): void => {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url.replace(/#.*$/, ''));
};

interface Preload {
    frame: HTMLIFrameElement;
    address: string;
    source: string;
    ready: boolean;
    loaded: boolean;
    stop: () => void;
    available: Promise<boolean>;
}

type Page = Window & {[preload]?: Preload};

export const preloadOnStartup = (page: Page = window): void => {
    if (!isolateProjects() || page !== page.parent || 'EditorPreload' in page ||
        new URLSearchParams(page.location.search).get('classroom') === 'student' ||
        local.readString('mw:classroom-student') === '1') return;
    preloadEditor(page);
};

export const preloadEditor = (page: Page = window): (() => void) | undefined => {
    const parent = page.document.querySelector('body') ?? page.document.documentElement;
    if (page.parent !== page || page.origin === 'null' || page[preload] ||
        !/^https?:$/.test(page.location.protocol) || typeof parent.moveBefore !== 'function') return;
    const address = new URL(lockedEditorAddress(page.location), page.location.href);
    if (address.origin !== page.location.origin) return;
    const frame = page.document.createElement('iframe');
    frame.hidden = true;
    frame.inert = true;
    frame.setAttribute('sandbox', LOCKED_SANDBOX);
    frame.referrerPolicy = 'no-referrer';
    frame.allow = FRAME_FEATURES;
    frame.name = nameWithSettings(readSharedSettings(local));
    const source = editorSource(address.href);
    frame.src = source;

    let complete: (ready: boolean) => void = () => undefined;
    const available = new Promise<boolean>(resolve => {
        complete = resolve;
    });
    const discard = () => {
        if (page[preload] !== entry) return;
        entry.stop();
        forgetEditorSource(source);
        frame.remove();
    };
    const onReady = (event: MessageEvent<{type?: unknown} | null>) => {
        if (!frame.contentWindow || event.source !== frame.contentWindow || event.data?.type !== READY) return;
        if (entry.ready) {
            discard();
            return;
        }
        entry.ready = true;
        complete(true);
    };
    const onLoad = () => {
        if (entry.loaded) {
            discard();
            return;
        }
        entry.loaded = true;
        if (!entry.ready) {
            page.setTimeout(() => {
                complete(false);
            }, 3000);
        }
        forgetEditorSource(source);
    };
    const entry: Preload = {
        frame,
        address: address.href,
        source,
        available,
        ready: false,
        loaded: false,
        stop: () => {
            complete(false);
            page.removeEventListener('message', onReady);
            frame.removeEventListener('load', onLoad);
            page[preload] = undefined;
        }
    };
    page[preload] = entry;
    page.addEventListener('message', onReady);
    frame.addEventListener('load', onLoad);
    parent.appendChild(frame);
    return discard;
};

export const takePreload = (name: string, page: Page = window): Preload | null => {
    const entry = page[preload];
    if (!entry) return null;
    const {frame} = entry;
    if (name && frame.isConnected && frame.name === name &&
        frame.src === entry.source &&
        entry.address === new URL(lockedEditorAddress(page.location), page.location.href).href &&
        frame.getAttribute('sandbox') === LOCKED_SANDBOX && frame.referrerPolicy === 'no-referrer' &&
        frame.allow === FRAME_FEATURES) return entry;
    entry.stop();
    forgetEditorSource(entry.source);
    frame.remove();
    return null;
};

export const prepareNextEditor = async (page: Page = window): Promise<boolean> => {
    const name = nameWithSettings(readSharedSettings(local));
    let entry = takePreload(name, page);
    if (!page.navigator.onLine && !entry?.ready) {
        if (!cached && preparing) await preparing;
        if (!cached) return false;
        if (entry && !entry.source.startsWith('blob:')) {
            takePreload('', page);
            entry = null;
        }
    }
    if (!entry) {
        preloadEditor(page);
        entry = takePreload(name, page);
    }
    if (!entry) return true;
    let timer = 0;
    const expired = new Promise<boolean>(resolve => {
        timer = page.setTimeout(() => {
            resolve(false);
        }, 30000);
    });
    const ready = await Promise.race([entry.available, expired]);
    page.clearTimeout(timer);
    if (entry !== page[preload]) return false;
    if (!ready) takePreload('', page);
    return ready;
};
