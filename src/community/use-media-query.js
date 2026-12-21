import {useEffect, useState} from 'react';

export const PHONE_QUERY = '(max-width: 620px)';

const supported = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function';

const useMediaQuery = query => {
    const [matches, setMatches] = useState(() => supported() && window.matchMedia(query).matches);
    useEffect(() => {
        if (!supported()) return () => {};
        const list = window.matchMedia(query);
        const update = () => setMatches(list.matches);
        update();
        if (!list.addEventListener) {
            list.addListener(update);
            return () => list.removeListener(update);
        }
        list.addEventListener('change', update);
        return () => list.removeEventListener('change', update);
    }, [query]);
    return matches;
};

export default useMediaQuery;
