import {useLayoutEffect, useState} from 'react';

const useElementBox = (element, anchor) => {
    const [box, setBox] = useState(null);
    useLayoutEffect(() => {
        if (!element) return;
        const measure = () => {
            const {left, top, width, height} = element.getBoundingClientRect();
            const from = anchor.current ? anchor.current.getBoundingClientRect() : {left: 0, top: 0};
            setBox({left: left - from.left, top: top - from.top, width, height});
        };
        measure();
        const observer = window.ResizeObserver ? new ResizeObserver(measure) : null;
        if (observer) observer.observe(element);
        window.addEventListener('resize', measure);
        return () => {
            if (observer) observer.disconnect();
            window.removeEventListener('resize', measure);
        };
    }, [anchor, element]);
    return box;
};

export default useElementBox;
