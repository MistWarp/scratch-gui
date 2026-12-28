import {messages, blockMessages, loaders, loadEnglishInCode} from '../generated/editor-locales/index.js';
import {detectLocale} from './utils/detect-locale';
import {loadIntlLocaleData} from './intl-locale-data';
import {loadPackagerLocale} from '../packager/locales';
import {laterImport} from './lazy-with-retry.js';

const startupIds = Object.keys(messages.en);
const blockIds = Object.keys(blockMessages.en);

const completeEnglish = laterImport(() => loadEnglishInCode().then(({default: english}) => {
    messages.en = Object.assign(messages.en, {...english.messages, ...messages.en});
    return [...startupIds, ...Object.keys(english.messages), ...english.otherIds];
}));

const unpackTranslations = (ids, texts, english) => {
    const dictionary = {...english};
    texts.forEach((text, index) => {
        if (text !== 0) dictionary[ids[index]] = text;
    });
    return dictionary;
};

const loaded = new Set(['en']);
const pending = new Map();

const isLocaleLoaded = locale => loaded.has(locale) || !loaders[locale];
const loadLocale = locale => {
    if (isLocaleLoaded(locale)) return Promise.resolve();
    if (!pending.has(locale)) {
        const request = Promise.all([
            loaders[locale](),
            loadIntlLocaleData(locale),
            loadPackagerLocale(locale),
            completeEnglish()
        ]).then(([{default: [texts, blocks]}, , , ids]) => {
            messages[locale] = unpackTranslations(ids, texts, messages.en);
            Object.assign(blockMessages[locale], unpackTranslations(blockIds, blocks, blockMessages.en));
            loaded.add(locale);
            pending.delete(locale);
        })
            .catch(error => {
                pending.delete(locale);
                throw error;
            });
        pending.set(locale, request);
    }
    return pending.get(locale);
};

const prepareLocale = () => {
    const locale = detectLocale(Object.keys(messages));
    return loadLocale(locale).catch(error => {
        // A failed translation download must not prevent opening a project.
        messages[locale] = messages.en;
        console.warn('Could not load editor translations', error);
    });
};

export {messages, loadLocale, isLocaleLoaded, prepareLocale};
