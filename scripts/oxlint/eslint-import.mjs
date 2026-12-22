import importPlugin from 'eslint-plugin-import';
import {adaptRules} from './adapt-rules.mjs';

export default adaptRules('eslint-import', importPlugin.rules, {prefix: 'import/'});
