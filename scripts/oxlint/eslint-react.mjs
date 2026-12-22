import react from 'eslint-plugin-react';
import {adaptRules} from './adapt-rules.mjs';

export default adaptRules('eslint-react', react.rules, {prefix: 'react/'});
