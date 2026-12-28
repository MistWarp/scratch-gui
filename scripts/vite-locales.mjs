import fs from 'node:fs';
import path from 'node:path';
import {createRequire} from 'node:module';
import {parse} from '@babel/parser';
import traverseModule from '@babel/traverse';
import {readBlockMessages} from './vite-blocks.mjs';

const require = createRequire(import.meta.url);
const traverse = traverseModule.default || traverseModule;

const NOT_CODE = new Set(['node_modules', 'generated', 'addons-l10n', 'tw-translations']);
const TRANSLATED_PACKAGES = ['scratch-paint/src', 'scratch-vm/src'];

const literalString = node => {
    if (node.type === 'StringLiteral') return node.value;
    if (node.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
    if (node.type !== 'BinaryExpression' || node.operator !== '+') return null;
    const left = literalString(node.left);
    const right = literalString(node.right);
    return left === null || right === null ? null : left + right;
};

const stringProperty = (node, name) => {
    const property = node.properties.find(item => (
        item.type === 'ObjectProperty' &&
        (item.key.name === name || item.key.value === name)
    ));
    return property ? literalString(property.value) : null;
};

export const readEditorDefaultMessages = (directory, conflicts = new Set()) => {
    const messages = {};
    const add = (id, text) => {
        if (Object.hasOwn(messages, id) && messages[id] !== text) conflicts.add(id);
        messages[id] = text;
    };
    const visit = sourceDirectory => {
        for (const entry of fs.readdirSync(sourceDirectory, {withFileTypes: true})) {
            const filename = path.join(sourceDirectory, entry.name);
            if (entry.isDirectory()) {
                if (!['generated', 'ScratchAddons'].includes(entry.name)) visit(filename);
                continue;
            }
            if (entry.name.startsWith('_') || !/\.jsx?$/.test(entry.name)) continue;
            const code = fs.readFileSync(filename, 'utf8');
            // Every extractable message names its defaultMessage, so skip parsing files without one.
            if (!code.includes('defaultMessage')) continue;
            let ast;
            try {
                ast = parse(code, {
                    sourceType: 'module',
                    allowAwaitOutsideFunction: true,
                    plugins: ['jsx', 'dynamicImport']
                });
            } catch (error) {
                error.message = `${path.relative(directory, filename)}: ${error.message}`;
                throw error;
            }
            traverse(ast, {
                ObjectExpression ({node}) {
                    const id = stringProperty(node, 'id');
                    const fallback = stringProperty(node, 'defaultMessage');
                    if (id && fallback) add(id, fallback);
                },
                JSXOpeningElement ({node}) {
                    if (!['FormattedMessage', 'FormattedHTMLMessage'].includes(node.name.name)) return;
                    const attribute = name => node.attributes.find(item => item.name?.name === name)?.value;
                    const id = attribute('id');
                    const fallback = attribute('defaultMessage');
                    if (id?.type === 'StringLiteral' && fallback?.type === 'StringLiteral') {
                        add(id.value, fallback.value);
                    }
                }
            });
        }
    };
    visit(path.join(directory, 'src'));
    return messages;
};

const readSources = directory => {
    const sources = fs.readdirSync(directory, {withFileTypes: true}).map(entry => {
        const filename = path.join(directory, entry.name);
        if (entry.isDirectory()) return entry.name === 'addons-l10n' ? '' : readSources(filename);
        return /\.[jt]sx?$/.test(entry.name) ? fs.readFileSync(filename, 'utf8') : '';
    });
    return sources.join('\n');
};

export const splitEnglish = (dictionary, defaults, lookupSource) => {
    const startup = {};
    const inCode = {};
    for (const [id, text] of Object.entries(dictionary)) {
        const isRepeated = Object.hasOwn(defaults, id) && defaults[id] === text && !lookupSource.includes(id);
        (isRepeated ? inCode : startup)[id] = text;
    }
    return {startup, inCode};
};

const readWords = (root, words = new Set()) => {
    for (const entry of fs.readdirSync(root, {withFileTypes: true})) {
        const filename = path.join(root, entry.name);
        if (entry.isDirectory()) {
            if (!NOT_CODE.has(entry.name)) readWords(filename, words);
        } else if (/\.(?:[jt]sx?|json|html)$/.test(entry.name)) {
            for (const [word] of fs.readFileSync(filename, 'utf8').matchAll(/[\w.-]*\w\.[\w.-]*\w/g)) words.add(word);
        }
    }
    return words;
};

export const packTranslations = (ids, dictionary, english) => {
    const texts = ids.map(id => {
        const text = dictionary[id];
        return typeof text === 'string' && text !== english[id] ? text : 0;
    });
    while (texts.at(-1) === 0) texts.pop();
    return texts;
};

// Split the upstream generated dictionary without executing third-party code.
export const writeEditorLocales = directory => {
    const source = fs.readFileSync(require.resolve('@turbowarp/scratch-l10n/locales/editor-msgs.js'), 'utf8');
    const messages = JSON.parse(source.slice(source.indexOf('{')).replace(/;?\s*$/, ''));
    const additionsPath = path.join(directory, 'src/lib/tw-translations/generated-translations.json');
    const additions = JSON.parse(fs.readFileSync(additionsPath));
    const defaultsPath = path.join(directory, 'src/lib/tw-translations/default-messages.json');
    const defaults = JSON.parse(fs.readFileSync(defaultsPath));
    const output = path.join(directory, 'src/generated/editor-locales');
    fs.mkdirSync(output, {recursive: true});
    const write = (filename, content) => {
        const target = path.join(output, filename);
        if (!fs.existsSync(target) || fs.readFileSync(target, 'utf8') !== content) fs.writeFileSync(target, content);
    };
    for (const [locale, dictionary] of Object.entries(messages)) {
        if (!/^[a-zA-Z0-9-]+$/.test(locale)) throw new Error(`Invalid locale: ${locale}`);
        if (locale === 'en') Object.assign(dictionary, defaults);
        const addonPath = path.join(directory, `src/addons/addons-l10n/${locale.toLowerCase()}.json`);
        if (fs.existsSync(addonPath)) Object.assign(dictionary, JSON.parse(fs.readFileSync(addonPath)));
        Object.assign(dictionary, additions[locale.toLowerCase()] || {});
        if (locale === 'es-419') Object.assign(dictionary, additions.es || {});
    }
    const words = readWords(path.join(directory, 'src'));
    for (const name of TRANSLATED_PACKAGES) readWords(path.join(directory, 'node_modules', name), words);
    const isUsed = id => id.includes('/') || words.has(id);
    const english = Object.fromEntries(Object.entries(messages.en).filter(([id]) => isUsed(id)));
    const {startup, inCode} = splitEnglish(english, defaults, readSources(path.join(directory, 'src/addons')));
    const blocks = readBlockMessages('en');
    const otherIds = [...new Set(Object.values(messages).flatMap(Object.keys))]
        .filter(id => !Object.hasOwn(english, id) && isUsed(id));
    write('en.json', JSON.stringify({messages: startup, blocks}));
    write('en-in-code.json', JSON.stringify({messages: inCode, otherIds}));
    const ids = [...Object.keys(startup), ...Object.keys(inCode), ...otherIds];
    const loaders = [];
    for (const [locale, dictionary] of Object.entries(messages)) {
        if (locale === 'en') continue;
        write(`${locale}.json`, JSON.stringify([
            packTranslations(ids, dictionary, english),
            packTranslations(Object.keys(blocks), readBlockMessages(locale), blocks)
        ]));
        loaders.push(`${JSON.stringify(locale)}: () => import('./${locale}.json')`);
    }
    const placeholders = Object.fromEntries(Object.keys(messages).map(locale => [locale, {}]));
    write('index.js', `import english from './en.json';\n` +
        `export const messages = ${JSON.stringify(placeholders)};\n` +
        `messages.en = english.messages;\n` +
        `export const blockMessages = ${JSON.stringify(placeholders)};\n` +
        `blockMessages.en = english.blocks;\n` +
        `export const loadEnglishInCode = () => import('./en-in-code.json');\n` +
        `export const loaders = {${loaders.join(',\n')}};\n`);
};
