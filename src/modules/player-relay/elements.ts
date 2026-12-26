import {type RelayContext, rewriteNow, route} from './network';
import {relayUrl} from './protocol';
import {rewriteStyleUrls} from './styles';

const SOURCE_ATTRIBUTES: Record<string, string[]> = {
    audio: ['src'],
    iframe: ['src'],
    image: ['href', 'xlink:href'],
    img: ['src', 'srcset'],
    input: ['src'],
    link: ['href'],
    script: ['src'],
    source: ['src', 'srcset'],
    track: ['src'],
    video: ['src', 'poster']
};

const SOURCE_PROPERTIES: [string, string][] = [
    ['HTMLMediaElement', 'src'],
    ['HTMLVideoElement', 'poster'],
    ['HTMLIFrameElement', 'src'],
    ['HTMLImageElement', 'src'],
    ['HTMLImageElement', 'srcset'],
    ['HTMLInputElement', 'src'],
    ['HTMLLinkElement', 'href'],
    ['HTMLScriptElement', 'src'],
    ['HTMLSourceElement', 'src'],
    ['HTMLSourceElement', 'srcset'],
    ['HTMLTrackElement', 'src']
];

const EARLY_CONNECTIONS = /\b(?:dns-prefetch|preconnect|prerender)\b/gi;
const OUTSIDE_URL = /^\s*(?:https?:)?[\\/]{2}/i;

interface Rewritten {
    original: string;
    value: string | null;
}

const installElements = (context: RelayContext): void => {
    const {page, config, pass} = context;
    const {document} = page;
    const prototype = page.Element.prototype;
    /* eslint-disable @typescript-eslint/unbound-method */
    const {getAttribute, setAttribute, setAttributeNS} = prototype;
    /* eslint-enable @typescript-eslint/unbound-method */
    const rewritten = new WeakMap<Element, Map<string, Rewritten>>();

    const remember = (element: Element, name: string, entry: Rewritten): void => {
        const entries = rewritten.get(element) ?? new Map<string, Rewritten>();
        entries.set(name, entry);
        rewritten.set(element, entries);
    };

    const rewriteCandidates = (value: string): string => value.split(/,\s+/).map(candidate => {
        const [url = '', ...size] = candidate.trim().split(/\s+/);
        const chosen = route(context, url, true);
        return [chosen.kind === 'direct' ? url : rewriteNow(context, chosen.target), ...size].join(' ');
    })
        .join(', ');

    const applySource = (element: Element, name: string, value: string, apply: (value: string) => void): void => {
        if (!value.trim()) {
            rewritten.get(element)?.delete(name);
            apply(value);
            return;
        }
        if (name === 'srcset') {
            const candidates = rewriteCandidates(value);
            remember(element, name, {original: value, value: candidates});
            apply(candidates);
            return;
        }
        const chosen = route(context, value, true);
        if (chosen.kind === 'direct') {
            rewritten.get(element)?.delete(name);
            apply(value);
            return;
        }
        if (element.localName === 'iframe') {
            const framed = `${config.embedPage}#${encodeURIComponent(chosen.target.href)}`;
            remember(element, name, {original: chosen.target.href, value: framed});
            apply(framed);
            return;
        }
        const {target} = chosen;
        const original = target.href;
        const held = pass.current();
        if (held) {
            const relayed = relayUrl(config.url, held, target);
            remember(element, name, {original, value: relayed});
            apply(relayed);
            return;
        }
        const entry: Rewritten = {original, value: null};
        remember(element, name, entry);
        pass.ready().then(ready => {
            if (rewritten.get(element)?.get(name) !== entry) return;
            entry.value = relayUrl(config.url, ready, target);
            apply(entry.value);
        }, () => element.dispatchEvent(new page.Event('error')));
    };

    const takesSource = (element: Element, name: string): boolean => (
        SOURCE_ATTRIBUTES[element.localName]?.includes(name) ?? false
    );

    const originalOf = (element: Element, name: string): string | null => {
        const entry = rewritten.get(element)?.get(name);
        return entry && getAttribute.call(element, name) === entry.value ? entry.original : null;
    };

    prototype.setAttribute = function (this: Element, name: unknown, value: unknown) {
        const attribute = String(name).toLowerCase();
        const text = String(value);
        if (attribute === 'rel' && this.localName === 'link') {
            setAttribute.call(this, attribute, text.replace(EARLY_CONNECTIONS, ''));
            return;
        }
        if (!takesSource(this, attribute)) {
            setAttribute.call(this, String(name), text);
            return;
        }
        applySource(this, attribute, text, next => {
            setAttribute.call(this, attribute, next);
        });
    };

    prototype.setAttributeNS = function (this: Element, space: string | null, name: unknown, value: unknown) {
        if (!takesSource(this, String(name).toLowerCase())) {
            setAttributeNS.call(this, space, String(name), String(value));
            return;
        }
        applySource(this, String(name).toLowerCase(), String(value), next => {
            setAttributeNS.call(this, space, String(name), next);
        });
    };

    const wrapSetter = (
        owner: object | undefined,
        name: string,
        write: (element: Element, value: string, set: (value: string) => void) => void
    ): void => {
        const native = owner && Object.getOwnPropertyDescriptor(owner, name);
        if (!owner || !native?.set || !native.get) return;
        /* eslint-disable-next-line @typescript-eslint/unbound-method */
        const {get, set} = native;
        Object.defineProperty(owner, name, {
            ...native,
            get (this: Element) {
                return originalOf(this, name) ?? (get.call(this) as string);
            },
            set (this: Element, value: unknown) {
                write(this, String(value), next => {
                    set.call(this, next);
                });
            }
        });
    };

    const prototypeOf = (name: string): object | undefined => (
        (page as unknown as Record<string, {prototype: object} | undefined>)[name]?.prototype
    );

    for (const [owner, name] of SOURCE_PROPERTIES) {
        wrapSetter(prototypeOf(owner), name, (element, value, set) => {
            applySource(element, name, value, set);
        });
    }
    wrapSetter(prototypeOf('HTMLLinkElement'), 'rel', (element, value, set) => {
        set(value.replace(EARLY_CONNECTIONS, ''));
    });

    const rewriteStyles = (source: unknown): string => {
        const text = String(source);
        if (!text.includes('//')) return text;
        return rewriteStyleUrls(text, url => {
            if (!OUTSIDE_URL.test(url)) return null;
            const chosen = route(context, url, true);
            return chosen.kind === 'direct' ? null : `${rewriteNow(context, chosen.target)}${chosen.target.hash}`;
        });
    };

    /* eslint-disable @typescript-eslint/unbound-method */
    for (const owner of [page.CSSStyleSheet, page.CSSGroupingRule]) {
        if (typeof owner !== 'function') continue;
        const {insertRule} = owner.prototype;
        owner.prototype.insertRule = function (this: CSSStyleSheet & CSSGroupingRule, rule: string, index?: number) {
            return insertRule.call(this, rewriteStyles(rule), index);
        };
    }
    const sheets = page.CSSStyleSheet.prototype;
    const {replace, replaceSync} = sheets;
    const {attachShadow} = prototype;
    /* eslint-enable @typescript-eslint/unbound-method */
    if (typeof replace === 'function') {
        sheets.replace = function (text) {
            return replace.call(this, rewriteStyles(text));
        };
        sheets.replaceSync = function (text) {
            replaceSync.call(this, rewriteStyles(text));
        };
    }
    if (typeof page.FontFace === 'function') {
        page.FontFace = new Proxy(page.FontFace, {
            construct: (target, [family, source, ...rest]: [string, unknown, ...unknown[]], newTarget) => (
                Reflect.construct(
                    target, [family, typeof source === 'string' ? rewriteStyles(source) : source, ...rest], newTarget
                ) as FontFace
            )
        });
    }

    page.Audio = new Proxy(page.Audio, {
        construct: (target, [source]: [(string | URL)?], newTarget) => {
            const audio = Reflect.construct(target, [], newTarget) as HTMLAudioElement;
            audio.preload = 'auto';
            if (source) audio.src = String(source);
            return audio;
        }
    });

    const selector = Object.entries(SOURCE_ATTRIBUTES)
        .flatMap(([tag, names]) => names.map(name => `${tag}[${name.replace(':', '\\:')}]`))
        .concat('style', '[style*="//"]')
        .join(',');

    const adoptInlineStyle = (element: Element): void => {
        const text = getAttribute.call(element, 'style');
        if (!text?.includes('//')) return;
        const styles = rewriteStyles(text);
        if (styles !== text) setAttribute.call(element, 'style', styles);
    };

    const adopt = (element: Element): void => {
        adoptInlineStyle(element);
        if (element.localName === 'style') {
            const text = element.textContent;
            const styles = rewriteStyles(text);
            if (styles !== text) element.textContent = styles;
            return;
        }
        for (const name of SOURCE_ATTRIBUTES[element.localName] ?? []) {
            const value = getAttribute.call(element, name);
            if (value === null || rewritten.get(element)?.has(name)) continue;
            if (name !== 'srcset' && route(context, value, true).kind === 'direct') continue;
            element.setAttribute(name, value);
        }
    };

    const observer = new page.MutationObserver(changes => {
        for (const change of changes) {
            if (change.type === 'attributes') adoptInlineStyle(change.target as Element);
            if (change.target instanceof page.HTMLStyleElement) adopt(change.target);
            for (const node of change.addedNodes) {
                if (!(node instanceof page.Element)) continue;
                if (node.matches(selector)) adopt(node);
                node.querySelectorAll(selector).forEach(adopt);
            }
        }
    });
    const observe = (root: Node): void => {
        observer.observe(root, {attributeFilter: ['style'], childList: true, subtree: true});
    };
    observe(document);
    if (typeof attachShadow === 'function') {
        prototype.attachShadow = function (options) {
            const root = attachShadow.call(this, options);
            observe(root);
            return root;
        };
    }

    page.addEventListener('error', event => {
        if (event.target instanceof page.Element && rewritten.has(event.target)) pass.check();
    }, true);
};

export {installElements};
