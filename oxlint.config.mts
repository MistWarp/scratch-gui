import {defineConfig} from 'oxlint';
import {baseRules, communityRules, sourceRules, testRules, typescriptRules} from './scripts/oxlint/rules.mjs';

const WEB_STORAGE_MESSAGE = 'Use local or session from src/modules/storage instead of touching web storage directly.';
const BLOCKS_GLOBAL_MESSAGE = 'Read ScratchBlocks and the workspace from src/modules/blocks-registry. ' +
    'Only containers/blocks.jsx sets these globals, for addons and userscripts.';
const VM_FIELD_MESSAGE = 'Keep editor state off the VM and its runtime. Use src/modules/project-session, ' +
    'or a WeakMap or WeakSet in the file that owns the state.';

const onGlobalObject = (properties, message) => (
    ['window', 'globalThis', 'self'].flatMap(object => properties.map(property => ({object, property, message})))
);
const webStorageProperties = onGlobalObject(['localStorage', 'sessionStorage'], WEB_STORAGE_MESSAGE);
const blocksGlobalProperties = [
    ...onGlobalObject(['ScratchBlocks', 'Blockly'], BLOCKS_GLOBAL_MESSAGE),
    ...['blockly', 'blocklyWorkspace', 'blocklyCallbacks'].map(property => (
        {object: 'AddonHooks', property, message: BLOCKS_GLOBAL_MESSAGE}
    ))
];

const guiFieldName = '/^__?mw(?!(InstallToken|InstallingWholeProject)$)/';
const vmObject = ':matches([name=/^(vm|runtime)$/], [property.name=/^(vm|runtime)$/])';
const vmFieldSelectors = [
    `MemberExpression:matches([property.name=${guiFieldName}], [property.value=${guiFieldName}])` +
        `:has(> .object${vmObject})`,
    `VariableDeclarator:has(> .init${vmObject}) > ObjectPattern > Property[key.name=${guiFieldName}]`,
    `AssignmentExpression:has(> .right${vmObject}) > ObjectPattern > Property[key.name=${guiFieldName}]`
].map(selector => ({selector, message: VM_FIELD_MESSAGE}));

const localeDataImport = {
    name: '@turbowarp/scratch-l10n',
    message: 'The package index bundles formatting data for every language. Import the locale list from ' +
        '@turbowarp/scratch-l10n/src/supported-locales.js and load locale data through src/lib/intl-locale-data.'
};
const moduleDeepImport = {
    group: ['**/modules/*/*', '!**/modules/*/index', '!**/modules/*/index.ts'],
    message: 'Import a module through its index, as in ../modules/storage.'
};
const siblingModuleDeepImport = {
    group: ['../*/*', '!../*/index', '!../*/index.ts', '!../../**'],
    message: 'Import another module through its index only.'
};
const uiLayerImport = {
    group: ['components', 'containers', 'community', 'playground', 'reducers', 'addons'].flatMap(layer => (
        ['../..', '../../..', '../../../..'].flatMap(parent => [`${parent}/${layer}`, `${parent}/${layer}/**`])
    )),
    message: 'Modules sit below the UI. Pass what you need in instead of importing app code.'
};

export default defineConfig({
    categories: {correctness: 'off'},
    plugins: ['typescript', 'react', 'import', 'jest'],
    jsPlugins: [
        './scripts/oxlint/eslint-core.mjs',
        './scripts/oxlint/eslint-react.mjs',
        './scripts/oxlint/eslint-import.mjs'
    ],
    options: {typeAware: true},
    settings: {
        'react': {version: '16.2'},
        'import/resolver': {'./scripts/oxlint/import-resolver.cjs': {}}
    },
    ignorePatterns: [
        'build',
        'dist',
        'test/fixtures',
        'src/examples',
        'src/addons/addons',
        'src/addons/libraries',
        'src/addons/api-libraries',
        'src/addons/generated',
        'src/addons/ScratchAddons',
        'src/generated',
        'src/packager'
    ],
    env: {es2024: true, node: true, commonjs: true},
    rules: baseRules,
    overrides: [
        {
            files: ['src/**'],
            env: {node: false, browser: true, commonjs: true},
            globals: {process: 'readonly'},
            rules: {
                ...sourceRules,
                'no-restricted-globals': ['error',
                    {name: 'localStorage', message: WEB_STORAGE_MESSAGE},
                    {name: 'sessionStorage', message: WEB_STORAGE_MESSAGE}
                ],
                'no-restricted-properties': ['error', ...webStorageProperties, ...blocksGlobalProperties],
                'eslint-core/no-restricted-imports': ['error', {
                    paths: [localeDataImport],
                    patterns: [moduleDeepImport]
                }],
                'eslint-core/no-restricted-syntax': ['error', ...vmFieldSelectors]
            }
        },
        {
            files: ['src/addons/pull.js'],
            globals: {__dirname: 'readonly'}
        },
        {
            files: ['functions/**'],
            globals: {HTMLRewriter: 'readonly'}
        },
        {
            files: ['workers/**'],
            globals: {WebSocketPair: 'readonly'}
        },
        {
            files: ['src/community/**/*.{js,jsx}', 'src/components/mw-share-modal/**/*.jsx'],
            rules: communityRules
        },
        {
            files: ['src/lib/libraries/**'],
            rules: {'no-duplicate-imports': 'off'}
        },
        {
            files: ['test/**'],
            env: {browser: true, jest: true},
            globals: {WebAudioTestAPI: 'readonly'},
            rules: {
                ...testRules,
                'eslint-core/no-restricted-imports': ['error', {
                    name: 'jest',
                    message: 'The jest object is a global in tests.'
                }]
            }
        },
        {
            files: ['**/*.{ts,tsx}'],
            rules: typescriptRules
        },
        {
            files: ['src/modules/**'],
            rules: {
                'eslint-core/no-restricted-imports': ['error', {
                    paths: [localeDataImport],
                    patterns: [uiLayerImport, siblingModuleDeepImport, moduleDeepImport]
                }]
            }
        },
        {
            files: ['src/modules/storage/**'],
            rules: {
                'no-restricted-globals': 'off',
                'no-restricted-properties': ['error', ...blocksGlobalProperties]
            }
        },
        {
            files: ['src/containers/blocks.jsx'],
            rules: {'no-restricted-properties': ['error', ...webStorageProperties]}
        }
    ]
});
