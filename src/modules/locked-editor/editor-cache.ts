import {local} from '../storage';
import {BOOT_FAILED, DOWNLOAD_TIMEOUT, EDITOR_FILES, type EditorFiles} from './protocol';
import {lockedEditorAddress} from './seed';

const cacheKey = Symbol.for('mw:editor-files');

interface EditorCache {
    html: Blob;
    language: string;
    port: MessagePort | null;
    files: Promise<EditorFiles | null>;
}

type Page = Window & {[cacheKey]?: EditorCache};

const languageOf = (page: Page): string => {
    const query = new URLSearchParams(page.location.search);
    const locale = query.get('locale') || query.get('lang') || local.readString('tw:language') ||
        page.navigator.language || 'en';
    return locale.toLowerCase();
};

const prepare = (page: Page, language: string): EditorCache | undefined => {
    const previous = page[cacheKey];
    if (previous && (previous.language === language || previous.language.startsWith(`${language}-`))) {
        return previous;
    }
    if (page.parent !== page || page.origin === 'null' ||
        typeof HTMLScriptElement.supports !== 'function' || !HTMLScriptElement.supports('importmap') ||
        typeof Worker === 'undefined' || typeof MessageChannel === 'undefined' ||
        typeof Request === 'undefined' || !('integrity' in Request.prototype)) return;
    const tag = page.document.head.querySelector<HTMLMetaElement>('meta[name="mw-editor-cache"]');
    const boot = tag?.dataset.boot;
    if (!tag?.content || !boot) return;
    const url = new URL(tag.content, page.location.href);
    if (url.origin !== page.location.origin || !/\/assets\/editor-cache-[a-f0-9]{20}\.js$/.test(url.pathname)) return;
    const channel = new MessageChannel();
    const files = new Promise<EditorFiles | null>(resolve => {
        const worker = new Worker(url);
        const finish = (result: EditorFiles | null) => {
            page.clearTimeout(timeout);
            worker.terminate();
            resolve(result);
        };
        const timeout = page.setTimeout(() => {
            finish(null);
        }, DOWNLOAD_TIMEOUT);
        worker.onmessage = (event: MessageEvent<EditorFiles | null>) => {
            finish(event.data);
        };
        worker.onmessageerror = worker.onerror = () => {
            finish(null);
        };
        worker.postMessage(language, [channel.port1]);
    }).catch(() => null);
    const html = new Blob([Uint8Array.from(atob(boot), char => char.charCodeAt(0))], {type: 'text/html'});
    const cache: EditorCache = {files, language, port: channel.port2, html};
    page[cacheKey] = cache;
    void files.then(result => {
        cache.port?.close();
        cache.port = null;
        if (!result && page[cacheKey] === cache) page[cacheKey] = previous;
    });
    return cache;
};

export const prepareEditorCache = (locale = 'en'): void => {
    prepare(window, locale.toLowerCase());
};

export const hasEditorFiles = async (page: Page): Promise<boolean> => Boolean(await page[cacheKey]?.files);

export const editorSource = (address: string, frame: HTMLIFrameElement, page: Page = window): string => {
    const cache = page[cacheKey] ?? prepare(page, languageOf(page));
    if (!cache) return address;
    const url = new URL(address, page.location.href);
    const query = lockedEditorAddress({pathname: '', search: url.search});
    const source = URL.createObjectURL(cache.html) + (query ? `#${query}` : '');
    frame.addEventListener('load', () => {
        const guest = frame.contentWindow;
        if (!guest || frame.src !== source) return;
        const port = cache.port;
        if (port) {
            cache.port = null;
            guest.postMessage({type: EDITOR_FILES}, '*', [port]);
        }
        void cache.files.then(files => {
            if (frame.contentWindow !== guest || frame.src !== source) return;
            if (!files) guest.postMessage({type: BOOT_FAILED}, '*');
            else if (!port) guest.postMessage({type: EDITOR_FILES, files}, '*');
        });
    }, {once: true});
    return source;
};

export const forgetEditorSource = (url: string): void => {
    if (url.startsWith('blob:')) URL.revokeObjectURL(url.replace(/#.*$/, ''));
};
