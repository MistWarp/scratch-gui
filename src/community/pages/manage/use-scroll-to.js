import {useEffect, useRef} from 'react';

const useScrollTo = (wanted, settled) => {
    const ref = useRef(null);
    useEffect(() => {
        if (wanted && ref.current && ref.current.scrollIntoView) ref.current.scrollIntoView({block: 'start'});
    }, [wanted, settled]);
    return ref;
};

export default useScrollTo;
