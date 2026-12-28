import {whenOpened} from '../after-opening.js';
import loadOnce from './load-once.js';

const compiler = loadOnce(
    () => import('scratch-vm/src/compiler/parts'),
    ({default: parts}) => ({compile: parts.compile(), internals: parts.internals()})
);

const read = name => () => {
    const loaded = compiler();
    return loaded instanceof Promise ? loaded.then(parts => parts[name]) : loaded[name];
};

const compile = read('compile');
const internals = read('internals');

whenOpened().then(() => Promise.resolve(compile()).catch(() => null));

export {compile, internals};
