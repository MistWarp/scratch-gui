import {laterImport} from '../lazy-with-retry.js';

const loadOnce = (load, pick = module => module.default) => {
    let value;
    const read = laterImport(() => load().then(module => {
        value = pick(module);
        return value;
    }));
    return () => value || read();
};

export default loadOnce;
