import {whenOpened} from '../after-opening.js';
import {laterPart} from '../lazy-with-retry.js';

const compiler = laterPart(
    () => import('scratch-vm/src/compiler/parts'),
    ({default: parts}) => ({compile: parts.compile(), internals: parts.internals()})
);

const share = pick => {
    let source = null;
    let picked = null;
    return () => {
        const loaded = compiler();
        if (source !== loaded) {
            source = loaded;
            picked = loaded instanceof Promise ? loaded.then(pick) : pick(loaded);
        }
        return picked;
    };
};

const compile = share(parts => parts.compile);
const internals = share(parts => parts.internals);

whenOpened()
    .then(compile)
    .catch(() => null);

export {compile, internals};
