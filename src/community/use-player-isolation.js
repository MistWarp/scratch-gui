import {useEffect, useState} from 'react';
import {ACCOUNT_ORIGIN, PLAYER_ORIGIN, currentOrigin} from '../lib/account/origins.js';
import {isIsolationRequest} from '../modules/player-frame';

let reachable = null;

const playerReachable = () => {
    if (PLAYER_ORIGIN === ACCOUNT_ORIGIN || currentOrigin() !== ACCOUNT_ORIGIN) return Promise.resolve(true);
    reachable ??= fetch(`${PLAYER_ORIGIN}/version.json`, {cache: 'no-store'})
        .then(response => response.ok, () => false);
    return reachable;
};

const usePlayerIsolation = (project, stageFrame) => {
    const source = project ? project.projectJsonUrl : null;
    const [requestedFor, setRequestedFor] = useState(null);
    const [unreachable, setUnreachable] = useState(false);
    const known = Boolean(source && project.usesExtensions);
    useEffect(() => {
        const onMessage = event => {
            if (isIsolationRequest(event, stageFrame.current)) setRequestedFor(source);
        };
        window.addEventListener('message', onMessage);
        return () => window.removeEventListener('message', onMessage);
    }, [source]);
    useEffect(() => {
        if (!source || known) return;
        let active = true;
        playerReachable().then(ok => {
            if (active && !ok) setUnreachable(true);
        });
        return () => {
            active = false;
        };
    }, [source, known]);
    return Boolean(source && (known || unreachable || requestedFor === source));
};

export default usePlayerIsolation;
