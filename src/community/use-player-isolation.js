import {useEffect, useState} from 'react';
import {isIsolationRequest} from '../modules/player-frame';

const usePlayerIsolation = (project, stageFrame) => {
    const source = project ? project.projectJsonUrl : null;
    const [requestedFor, setRequestedFor] = useState(null);
    useEffect(() => {
        const onMessage = event => {
            if (isIsolationRequest(event, stageFrame.current)) setRequestedFor(source);
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [source]);
    return Boolean(source && (project.usesExtensions || requestedFor === source));
};

export default usePlayerIsolation;
