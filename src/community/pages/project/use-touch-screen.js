import {useEffect, useState} from 'react';

const TOUCH_QUERY = '(any-pointer: coarse)';

const hasTouchScreen = () => {
    if (typeof window === 'undefined') return false;
    if (window.matchMedia && window.matchMedia(TOUCH_QUERY).matches) return true;
    return typeof navigator !== 'undefined' && navigator.maxTouchPoints > 0;
};

const useTouchScreen = () => {
    const [touchScreen, setTouchScreen] = useState(hasTouchScreen);
    useEffect(() => {
        if (!window.matchMedia) return;
        const query = window.matchMedia(TOUCH_QUERY);
        const update = () => setTouchScreen(hasTouchScreen());
        if (query.addEventListener) query.addEventListener('change', update);
        return () => {
            if (query.removeEventListener) query.removeEventListener('change', update);
        };
    }, []);
    return touchScreen;
};

export default useTouchScreen;
