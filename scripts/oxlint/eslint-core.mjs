import {createRequire} from 'node:module';
import {adaptRules} from './adapt-rules.mjs';

const {builtinRules} = createRequire(import.meta.url)('eslint/use-at-your-own-risk');

export default adaptRules('eslint-core', Object.fromEntries(builtinRules), {ignoreJsxNames: true});
